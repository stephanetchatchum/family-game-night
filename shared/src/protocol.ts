/**
 * Shapes of the HTTP requests and responses between the website and the server.
 * Keeping them here means a change on one side shows up as a type error on the other.
 */
import type { CharacterAppearance } from './character.js';

/** GET /api/health — used by the client's "Waking up the game room…" screen. */
export interface HealthResponse {
  ok: true;
  /** Server version from package.json, handy when checking a deploy went out. */
  version: string;
  /** Seconds since the server process started (shows if it just woke from sleep). */
  uptimeSeconds: number;
}

/** What everyone is allowed to know about a cousin. Never includes the password hash. */
export interface PublicUser {
  id: number;
  nickname: string;
  isAdmin: boolean;
  appearance: CharacterAppearance;
}

/** POST /api/family-code */
export interface FamilyCodeRequest {
  familyCode: string;
}

/** POST /api/auth/signup */
export interface SignupRequest {
  familyCode: string;
  nickname: string;
  password: string;
  appearance?: CharacterAppearance;
  /** Only needed to claim one of the admin nicknames. */
  adminCode?: string;
}

/** POST /api/auth/login */
export interface LoginRequest {
  familyCode: string;
  nickname: string;
  password: string;
}

/** Response to signup and login. Send the token as "Authorization: Bearer <token>". */
export interface AuthResponse {
  token: string;
  user: PublicUser;
}

/** PUT /api/me/appearance */
export interface AppearanceRequest {
  appearance: CharacterAppearance;
}

/** Every error response has this shape. `message` is safe to show to the cousin. */
export interface ApiError {
  error: {
    code: ApiErrorCode;
    message: string;
  };
}

export type ApiErrorCode =
  | 'bad_request'
  | 'wrong_family_code'
  | 'nickname_taken'
  | 'nickname_reserved'
  | 'wrong_login'
  | 'not_signed_in'
  | 'too_many_attempts'
  | 'voice_unavailable'
  | 'not_in_lobby'
  | 'server_error';

/** POST /api/voice/token: a short-lived pass to join the voice chat. */
export interface VoiceTokenResponse {
  /** LiveKit server address (wss://…). */
  url: string;
  token: string;
}
