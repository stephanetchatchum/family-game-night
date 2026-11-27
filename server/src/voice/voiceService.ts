/**
 * Voice chat through LiveKit Cloud.
 *
 * Our server never carries audio itself. It hands each cousin a signed "voice pass"
 * (a LiveKit access token) saying which room they may join and whether they may
 * speak. The browser then talks to LiveKit directly.
 *
 * Enforcement happens on LiveKit's side, not just in our buttons: when the host
 * mutes someone, we tell LiveKit to take away their permission to publish audio,
 * so even a modified browser can't speak. Removing someone from the lobby also
 * removes them from voice.
 */
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { VOICE_LOBBY_ROOM, voiceIdentity, type PublicUser } from '@fgn/shared';
import type { Config } from '../config.js';

export interface VoiceService {
  /** False when LIVEKIT_* settings are missing: voice is switched off. */
  readonly enabled: boolean;
  readonly url: string | null;
  createToken(user: PublicUser, options: { canPublish: boolean }): Promise<string>;
  /** Host mute / unmute, enforced by LiveKit. */
  setCanPublish(userId: number, canPublish: boolean): Promise<void>;
  /** Disconnect someone from voice (e.g. removed from the lobby). */
  remove(userId: number): Promise<void>;
}

/** Voice passes are valid long enough for a long game night. */
const TOKEN_TTL = '6h';

export function createVoiceService(config: Pick<Config, 'livekit'>): VoiceService {
  const livekit = config.livekit;
  if (!livekit) return disabledVoice;

  // The admin API uses https:// where the browser uses wss://.
  const adminHost = livekit.url.replace(/^ws/, 'http');
  let admin: RoomServiceClient | null = null;
  const adminClient = () =>
    (admin ??= new RoomServiceClient(adminHost, livekit.apiKey, livekit.apiSecret));

  /** Admin calls fail harmlessly when the cousin isn't in voice right now. */
  const quietly = async (what: string, call: () => Promise<unknown>) => {
    try {
      await call();
    } catch (error) {
      const message = (error as Error).message ?? '';
      if (!/not found|does not exist/i.test(message)) {
        // "fetch failed" hides the real network reason in `cause`: show it.
        const cause = (error as { cause?: { code?: string; message?: string } }).cause;
        const detail = cause ? ` (${cause.code ?? ''} ${cause.message ?? ''})` : '';
        console.warn(`Voice: ${what} failed: ${message}${detail}`);
      }
    }
  };

  return {
    enabled: true,
    url: livekit.url,

    async createToken(user, { canPublish }) {
      const token = new AccessToken(livekit.apiKey, livekit.apiSecret, {
        identity: voiceIdentity(user.id),
        name: user.nickname,
        ttl: TOKEN_TTL,
      });
      token.addGrant({
        room: VOICE_LOBBY_ROOM,
        roomJoin: true,
        canSubscribe: true,
        canPublish,
        canPublishSources: [TrackSource.MICROPHONE], // voice only: never camera or screen
        canPublishData: false,
      });
      return token.toJwt();
    },

    setCanPublish(userId, canPublish) {
      return quietly(canPublish ? 'unmute' : 'mute', () =>
        adminClient().updateParticipant(VOICE_LOBBY_ROOM, voiceIdentity(userId), {
          // Permissions are replaced as a whole, so list them all.
          permission: {
            canSubscribe: true,
            canPublish,
            canPublishSources: [TrackSource.MICROPHONE],
            canPublishData: false,
          },
        }),
      );
    },

    remove(userId) {
      return quietly('remove', () =>
        adminClient().removeParticipant(VOICE_LOBBY_ROOM, voiceIdentity(userId)),
      );
    },
  };
}

export const disabledVoice: VoiceService = {
  enabled: false,
  url: null,
  createToken: () => Promise.reject(new Error('Voice is not configured')),
  setCanPublish: () => Promise.resolve(),
  remove: () => Promise.resolve(),
};
