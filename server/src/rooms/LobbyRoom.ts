/**
 * The family lobby: a live room where everyone online shows up.
 *
 * MILESTONE 1 STUB. It only proves the realtime connection works end to end:
 * players appear and disappear, and a dropped phone gets its seat back.
 * Milestone 2 adds the family code + login check (onAuth), milestone 3 adds
 * host controls, ready toggles and the game picker.
 *
 * How Colyseus works, in one paragraph: the server owns `this.state`. Whenever we
 * change it, Colyseus sends only the CHANGES to every connected browser, which
 * keeps data use low. Browsers can never write to the state directly; they can
 * only send messages that the server checks first. That is what
 * "server-authoritative" means.
 */
import { Room, type Client } from '@colyseus/core';
import { schema, t, type SchemaType } from '@colyseus/schema';
import {
  LOBBY_MAX_PLAYERS,
  RECONNECT_GRACE_SECONDS,
  cleanNickname,
  validateNickname,
} from '@fgn/shared';

export const LobbyPlayer = schema(
  {
    nickname: t.string(),
    /** False while the player's connection is dropped and we are holding their seat. */
    connected: t.boolean().default(true),
  },
  'LobbyPlayer',
);
export type LobbyPlayer = SchemaType<typeof LobbyPlayer>;

export const LobbyState = schema(
  {
    /** Keyed by Colyseus sessionId (stable across reconnects). */
    players: t.map(LobbyPlayer),
  },
  'LobbyState',
);
export type LobbyState = SchemaType<typeof LobbyState>;

interface JoinOptions {
  nickname?: unknown;
}

export class LobbyRoom extends Room<{ state: LobbyState }> {
  override maxClients = LOBBY_MAX_PLAYERS;
  override state = new LobbyState();

  override onJoin(client: Client, options?: JoinOptions): void {
    // Temporary: nickname comes from the join options. In milestone 2 it comes from
    // the verified login token instead, so nobody can pretend to be someone else.
    const raw = typeof options?.nickname === 'string' ? options.nickname : '';
    const nickname = validateNickname(raw).ok ? cleanNickname(raw) : 'Cousin';
    this.state.players.set(client.sessionId, new LobbyPlayer({ nickname, connected: true }));
  }

  /** Connection lost (bad network, tab asleep, phone call): hold the seat for a while. */
  override async onDrop(client: Client): Promise<void> {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = false;
    await this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
  }

  override onReconnect(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = true;
  }

  /** Called when the player really left (or didn't come back in time). */
  override onLeave(client: Client): void {
    this.state.players.delete(client.sessionId);
  }
}
