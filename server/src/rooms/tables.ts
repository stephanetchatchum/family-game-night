/**
 * Open game tables, so the lobby can tell a table "this cousin left" (the Leave table
 * button) without importing every game's room. Tables add themselves when they open and
 * remove themselves when they close.
 */
export interface OpenTable {
  /** The cousin chose "Leave table" in the lobby: they won't be back. */
  playerLeft(userId: number): void;
}

export const openTables = new Map<string, OpenTable>();
