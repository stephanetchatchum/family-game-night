/**
 * Talking to the game server's HTTP API.
 *
 * The login token is kept in localStorage, so a cousin stays signed in on their
 * phone. (We don't use cookies: iPhone Safari blocks cookies between our two domains.)
 * The family code is remembered too, after it has been checked once.
 */
import type {
  ApiError,
  ApiErrorCode,
  AuthResponse,
  CharacterAppearance,
  LoginRequest,
  PublicUser,
  SignupRequest,
  VoiceTokenResponse,
  LeaderboardResponse,
  LeaderboardScope,
  AdminLogEntry,
  ChatReport,
  AdminUser,
  ResetPasswordResponse,
} from '@fgn/shared';
import { chooseServer, serverUrl } from './config';

const TOKEN_KEY = 'fgn.token';
const FAMILY_CODE_KEY = 'fgn.familyCode';

/** An error with a message that is safe and friendly to show on screen. */
export class ApiRequestError extends Error {
  constructor(
    public readonly code: ApiErrorCode | 'network',
    message: string,
  ) {
    super(message);
  }
}

/** localStorage can throw (private browsing, storage full): never let that crash the app. */
function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* ignore: the cousin will just have to sign in again next time */
  }
}

export const getToken = () => readStorage(TOKEN_KEY);
export const getFamilyCode = () => readStorage(FAMILY_CODE_KEY);
export const rememberFamilyCode = (code: string) => writeStorage(FAMILY_CODE_KEY, code);

/**
 * The free server sleeps when nobody has played for a while. While it wakes up
 * (30–60 seconds), its host answers without the headers browsers need, which looks
 * exactly like "no internet". So keep trying for a while before giving up.
 */
const WAKE_UP_MS = 90_000;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const giveUpAt = Date.now() + WAKE_UP_MS;
  let res: Response | null = null;
  for (let attempt = 0; !res; attempt++) {
    try {
      await chooseServer(); // which route to the game server answers (see config.ts)
      res = await fetch(`${serverUrl()}/api${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      // 502/503/504 = the host is still starting the server: wait and try again.
      if ([502, 503, 504].includes(res.status) && Date.now() < giveUpAt) res = null;
    } catch {
      if (Date.now() >= giveUpAt) {
        throw new ApiRequestError(
          'network',
          "Can't reach the game room. Check your internet and try again.",
        );
      }
    }
    if (!res) await new Promise((r) => setTimeout(r, Math.min(2000 + attempt * 1000, 6000)));
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (data as ApiError | null)?.error;
    if (error?.code === 'not_signed_in') writeStorage(TOKEN_KEY, null);
    throw new ApiRequestError(
      error?.code ?? 'server_error',
      error?.message ?? 'Something went wrong. Try again in a moment.',
    );
  }
  return data as T;
}

export const api = {
  checkFamilyCode: (familyCode: string) =>
    request<{ ok: true }>('POST', '/family-code', { familyCode }),

  async signup(input: SignupRequest): Promise<PublicUser> {
    const result = await request<AuthResponse>('POST', '/auth/signup', input);
    writeStorage(TOKEN_KEY, result.token);
    return result.user;
  },

  async login(input: LoginRequest): Promise<PublicUser> {
    const result = await request<AuthResponse>('POST', '/auth/login', input);
    writeStorage(TOKEN_KEY, result.token);
    return result.user;
  },

  async logout(): Promise<void> {
    try {
      await request('POST', '/auth/logout');
    } finally {
      writeStorage(TOKEN_KEY, null); // signed out on this device even if offline
    }
  },

  /** The signed-in cousin, or null if not signed in (or the session expired). */
  async me(): Promise<PublicUser | null> {
    if (!getToken()) return null;
    try {
      return (await request<{ user: PublicUser }>('GET', '/me')).user;
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'not_signed_in') return null;
      throw error;
    }
  },

  async saveAppearance(appearance: CharacterAppearance): Promise<PublicUser> {
    return (await request<{ user: PublicUser }>('PUT', '/me/appearance', { appearance })).user;
  },

  /** A pass to join the lobby's voice chat (only works while in the lobby). */
  voiceToken: () => request<VoiceTokenResponse>('POST', '/voice/token'),

  leaderboard: (scope: LeaderboardScope, game: string | null = null) =>
    request<LeaderboardResponse>(
      'GET',
      `/leaderboard?scope=${scope}${game ? `&game=${encodeURIComponent(game)}` : ''}`,
    ),

  async changePassword(currentPassword: string, newPassword: string): Promise<PublicUser> {
    const result = await request<AuthResponse>('PUT', '/me/password', {
      currentPassword,
      newPassword,
    });
    writeStorage(TOKEN_KEY, result.token); // other devices were signed out
    return result.user;
  },

  admin: {
    users: async () => (await request<{ users: AdminUser[] }>('GET', '/admin/users')).users,
    resetPassword: (userId: number) =>
      request<ResetPasswordResponse>('POST', `/admin/users/${userId}/reset-password`),
    resetMonth: () => request<{ cleared: number }>('POST', '/admin/leaderboard/reset-month'),
    familyCode: async () =>
      (await request<{ familyCode: string }>('GET', '/admin/family-code')).familyCode,
    changeFamilyCode: async (familyCode: string) =>
      (await request<{ familyCode: string }>('PUT', '/admin/family-code', { familyCode }))
        .familyCode,
    log: async () => (await request<{ entries: AdminLogEntry[] }>('GET', '/admin/log')).entries,
    reports: async () =>
      (await request<{ reports: ChatReport[] }>('GET', '/admin/reports')).reports,
    resolveReport: (id: number) => request<{ ok: true }>('POST', `/admin/reports/${id}/resolve`),
  },

  /** Local development only: add pretend games to the leaderboard. */
  demoGames: () => request<{ ok: true }>('POST', '/dev/demo-games'),
};
