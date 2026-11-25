/** Name shown in the browser tab, header and guide. */
export const SITE_NAME = "Big Mammy's Family Game Night";

/** We design for 15 players in a lobby and allow up to 20 as a safety margin. */
export const LOBBY_TARGET_PLAYERS = 15;
export const LOBBY_MAX_PLAYERS = 20;

/**
 * How long (seconds) we keep a player's seat after their connection drops
 * (bad network, phone call, tab put to sleep) before treating them as gone.
 */
export const RECONNECT_GRACE_SECONDS = 60;

/** Colyseus room names. Defined once so client and server can't mistype them. */
export const ROOM_NAMES = {
  lobby: 'lobby',
} as const;
export type RoomName = (typeof ROOM_NAMES)[keyof typeof ROOM_NAMES];
