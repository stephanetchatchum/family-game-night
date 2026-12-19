/**
 * Connects to the live family lobby and keeps a plain copy of its state for React.
 *
 * Handles the messy real world:
 *  - short network drops: the SDK reconnects by itself (status "reconnecting");
 *  - longer drops, or a phone that put the tab to sleep: when the page becomes
 *    visible or the phone is back online, we rejoin. The server gives us our seat back;
 *  - being kicked, or opening the lobby in another tab: we stop and explain.
 */
import { Client, type Room } from '@colyseus/sdk';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LOBBY_CLOSE,
  LOBBY_RECEIVE,
  LOBBY_SEND,
  ROOM_NAMES,
  sanitizeAppearance,
  type ChatMessage,
  type CheckSettings,
  type CochonSettings,
  type DropPolicy,
  type Emote,
  type LobbyPlayerView,
  type LobbyView,
} from '@fgn/shared';
import { getToken } from '../api';
import { SERVER_URL } from '../config';

export type LobbyStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected' // gave up for now; we retry when the page is visible / online again
  | 'kicked'
  | 'replaced' // opened in another tab or phone
  | 'error';

export interface LobbyEvent {
  key: number;
  type: 'emote' | 'notice';
  userId?: number;
  kind?: Emote;
  text?: string;
}

interface RawPlayer {
  userId: number;
  nickname: string;
  appearance: string;
  isAdmin: boolean;
  ready: boolean;
  connected: boolean;
  mutedByHost: boolean;
  joinedAt: number;
  tableId?: string;
  tableGame?: string;
  isBot?: boolean;
  isTester?: boolean;
}
interface RawState {
  players: Record<string, RawPlayer>;
  hostUserId: number;
  selectedGame: string;
}

function parseAppearance(json: string) {
  try {
    return sanitizeAppearance(JSON.parse(json));
  } catch {
    return sanitizeAppearance(null);
  }
}

/** Turn the live (Colyseus) state into plain data, in arrival order. */
function toView(state: { toJSON(): unknown }): LobbyView {
  const raw = state.toJSON() as RawState;
  const players: LobbyPlayerView[] = Object.values(raw.players ?? {})
    .map((p) => ({
      userId: p.userId,
      nickname: p.nickname,
      appearance: parseAppearance(p.appearance),
      isAdmin: p.isAdmin,
      isHost: p.userId === raw.hostUserId,
      ready: p.ready,
      connected: p.connected,
      mutedByHost: p.mutedByHost,
      joinedAt: p.joinedAt,
      tableId: p.tableId ?? '',
      tableGame: p.tableGame ?? '',
      isBot: p.isBot ?? false,
      isTester: p.isTester ?? false,
    }))
    .sort((a, b) => a.joinedAt - b.joinedAt);
  return { players, hostUserId: raw.hostUserId || null, selectedGame: raw.selectedGame };
}

export function useLobby() {
  const [view, setView] = useState<LobbyView | null>(null);
  const [status, setStatus] = useState<LobbyStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  /** True when the server said no (signed out, removed, full), as opposed to a network problem. */
  const [refused, setRefused] = useState(false);
  const [kickedBy, setKickedBy] = useState<string | null>(null);
  const [events, setEvents] = useState<LobbyEvent[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  /** Bump to (re)join from scratch. */
  const [attempt, setAttempt] = useState(0);
  const roomRef = useRef<Room | null>(null);
  const statusRef = useRef<LobbyStatus>('connecting');

  const updateStatus = useCallback((next: LobbyStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const pushEvent = useCallback((event: Omit<LobbyEvent, 'key'>) => {
    // Keep only recent events: they are one-off animations and toasts.
    setEvents((list) => [...list.slice(-20), { ...event, key: Date.now() + Math.random() }]);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let room: Room | null = null;
    const client = new Client(SERVER_URL);
    client.auth.token = getToken() ?? '';

    // Join a moment later: in development React mounts twice, and a throwaway join
    // that reached the server last would bump the real one off ("newest tab wins").
    const startTimer = setTimeout(async () => {
      try {
        room = await client.joinOrCreate(ROOM_NAMES.lobby);
      } catch (err) {
        if (cancelled) return;
        const code = (err as { code?: number }).code ?? 0;
        if (code >= 400 && code < 500) {
          // The server refused us: show why, and don't keep retrying.
          setRefused(true);
          setError((err as Error).message || "Couldn't join the lobby.");
          updateStatus('error');
        } else {
          // Network trouble or the server is restarting: keep the old view and retry soon.
          updateStatus('disconnected');
        }
        return;
      }
      if (cancelled) {
        void room.leave();
        return;
      }
      roomRef.current = room;
      updateStatus('connected');
      setError(null);
      setRefused(false);

      // Announce arrivals and departures (not on the first update: those were already here).
      let known: Map<number, string> | null = null;
      room.onStateChange((state: { toJSON(): unknown }) => {
        const next = toView(state);
        const now = new Map(next.players.map((p) => [p.userId, p.nickname]));
        if (known) {
          for (const [id, name] of now) {
            if (!known.has(id)) pushEvent({ type: 'notice', text: `${name} arrived at the fire` });
          }
          for (const [id, name] of known) {
            if (!now.has(id)) pushEvent({ type: 'notice', text: `${name} left the fire` });
          }
        }
        known = now;
        setView(next);
      });
      room.onDrop(() => updateStatus('reconnecting'));
      room.onReconnect(() => updateStatus('connected'));
      room.onMessage(LOBBY_RECEIVE.kicked, (msg: { by: string }) => setKickedBy(msg.by));
      room.onMessage(LOBBY_RECEIVE.emote, (msg: { userId: number; kind: Emote }) =>
        pushEvent({ type: 'emote', userId: msg.userId, kind: msg.kind }),
      );
      room.onMessage(LOBBY_RECEIVE.chatHistory, (list: ChatMessage[]) => setChat(list));
      room.onMessage(LOBBY_RECEIVE.chatMessage, (m: ChatMessage) =>
        setChat((old) => [...old.filter((x) => x.id !== m.id), m].slice(-50)),
      );
      room.onMessage(LOBBY_RECEIVE.chatDeleted, (d: { id: number }) =>
        setChat((old) => old.filter((x) => x.id !== d.id)),
      );
      room.send(LOBBY_SEND.chatSync); // now listening: ask for recent chat
      room.onMessage(LOBBY_RECEIVE.notice, (msg: { text: string }) =>
        pushEvent({ type: 'notice', text: msg.text }),
      );
      room.onLeave((code: number) => {
        if (cancelled) return;
        roomRef.current = null;
        if (code === LOBBY_CLOSE.kicked) updateStatus('kicked');
        else if (code === LOBBY_CLOSE.replaced) updateStatus('replaced');
        else updateStatus('disconnected');
      });
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      roomRef.current = null;
      void room?.leave(); // consented leave: frees the seat right away
    };
  }, [attempt, pushEvent, updateStatus]);

  // Phone woke up / back online: if we lost the lobby, join again (same seat if still held).
  useEffect(() => {
    const retryIfLost = () => {
      if (document.visibilityState !== 'visible') return;
      if (statusRef.current === 'disconnected' || statusRef.current === 'error') {
        updateStatus('connecting');
        setAttempt((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', retryIfLost);
    window.addEventListener('online', retryIfLost);
    return () => {
      document.removeEventListener('visibilitychange', retryIfLost);
      window.removeEventListener('online', retryIfLost);
    };
  }, [updateStatus]);

  // While disconnected and on screen, try to rejoin every few seconds (e.g. after the
  // server restarted for an update, or the free server woke up).
  useEffect(() => {
    if (status !== 'disconnected') return;
    const timer = setTimeout(() => {
      if (document.visibilityState === 'visible' && statusRef.current === 'disconnected') {
        setAttempt((n) => n + 1);
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [status, attempt]);

  const send = useCallback((type: string, payload: unknown) => {
    roomRef.current?.send(type, payload);
  }, []);

  return {
    view,
    status,
    error,
    refused,
    kickedBy,
    events,
    chat,
    rejoin: () => {
      updateStatus('connecting');
      setAttempt((n) => n + 1);
    },
    setReady: (ready: boolean) => send(LOBBY_SEND.ready, { ready }),
    selectGame: (gameId: string) => send(LOBBY_SEND.selectGame, { gameId }),
    kick: (userId: number) => send(LOBBY_SEND.kick, { userId }),
    mute: (userId: number, muted: boolean) => send(LOBBY_SEND.mute, { userId, muted }),
    makeHost: (userId: number) => send(LOBBY_SEND.makeHost, { userId }),
    emote: (kind: Emote) => send(LOBBY_SEND.emote, { kind }),
    sendChat: (text: string) => send(LOBBY_SEND.chat, { text }),
    deleteChat: (id: number) => send(LOBBY_SEND.chatDelete, { id }),
    reportChat: (id: number) => send(LOBBY_SEND.chatReport, { id }),
    startCheck: (settings: CheckSettings, dropPolicy: DropPolicy) =>
      send(LOBBY_SEND.startCheck, { settings, dropPolicy }),
    startCochon: (settings: CochonSettings) => send(LOBBY_SEND.startCochon, { settings }),
    addBots: (count: number) => send(LOBBY_SEND.addBots, { count }),
    removeBots: () => send(LOBBY_SEND.removeBots, {}),
    leaveTable: () => send(LOBBY_SEND.leaveTable, {}),
    startPractice: (role: 'runner' | 'chaser', bots: number, autoFlap: boolean) =>
      send(LOBBY_SEND.startPractice, { role, bots, autoFlap }),
  };
}
