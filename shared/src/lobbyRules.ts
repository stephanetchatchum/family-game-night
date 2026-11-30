/**
 * Who may do what in the lobby. Pure functions (no network, no database), so the
 * rules are easy to read and to unit-test.
 *
 *  - The HOST picks the game and can kick, mute or hand over the host role.
 *  - ADMINS (Stephane, Precious, Andin) can always do everything the host can.
 *  - Nobody can kick or mute an admin except another admin.
 *  - Nobody can kick or mute themselves.
 */

export interface RulePlayer {
  userId: number;
  isAdmin: boolean;
  connected: boolean;
  joinedAt: number;
  /** Test bots can't host. */
  isBot?: boolean;
}

export function canManageLobby(actor: RulePlayer, hostUserId: number | null): boolean {
  return actor.isAdmin || actor.userId === hostUserId;
}

export function canModerate(
  actor: RulePlayer,
  target: RulePlayer,
  hostUserId: number | null,
): boolean {
  if (actor.userId === target.userId) return false;
  if (!canManageLobby(actor, hostUserId)) return false;
  if (target.isAdmin && !actor.isAdmin) return false;
  return true;
}

/**
 * Who becomes host when the host leaves: a connected admin first, otherwise the
 * cousin who has been at the fire the longest. Null if nobody is connected.
 */
export function pickNextHost(players: RulePlayer[], leavingUserId: number): number | null {
  const candidates = players
    .filter((p) => p.userId !== leavingUserId && p.connected && !p.isBot)
    .sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || a.joinedAt - b.joinedAt);
  return candidates[0]?.userId ?? null;
}
