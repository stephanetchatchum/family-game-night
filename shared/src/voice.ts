/**
 * Voice chat names shared by the server (which issues voice passes) and the website.
 */

/** The LiveKit room everyone in the family lobby talks in. Game tables get their own later. */
export const VOICE_LOBBY_ROOM = 'family-lobby';

/** LiveKit identity for a cousin, so the website can match voices to characters. */
export function voiceIdentity(userId: number): string {
  return `user-${userId}`;
}

/** The reverse of voiceIdentity: null if it isn't one of ours. */
export function userIdFromVoiceIdentity(identity: string): number | null {
  const match = /^user-(\d+)$/.exec(identity);
  return match ? Number(match[1]) : null;
}
