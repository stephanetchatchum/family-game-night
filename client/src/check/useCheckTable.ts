/**
 * Connects to one Check Game table and keeps the latest private view.
 * The server decides everything; this hook only sends requests and shows results.
 */
import { Client, type Room } from '@colyseus/sdk';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  TABLE_CLOSE,
  TABLE_RECEIVE,
  TABLE_SEND,
  type CheckEvent,
  type CheckView,
  type Suit,
  type TableInfo,
  type PointsEarned,
  type TableReaction,
} from '@fgn/shared';
import { getToken } from '../api';
import { serverUrl } from '../config';

export type TableStatus = 'connecting' | 'playing' | 'reconnecting' | 'ended' | 'error';

export function useCheckTable(roomId: string) {
  const [view, setView] = useState<CheckView | null>(null);
  const [info, setInfo] = useState<TableInfo | null>(null);
  const [status, setStatus] = useState<TableStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [endedBy, setEndedBy] = useState<string | null>(null);
  /** Recent game events (for toasts and little animations). */
  const [events, setEvents] = useState<{ key: number; event: CheckEvent }[]>([]);
  const [refused, setRefused] = useState<{ key: number; reason: string } | null>(null);
  /** Points just earned, per player, for the game and (Cochon Tapé) the chase. */
  const [earned, setEarned] = useState<{
    game?: Record<number, number>;
    chase?: Record<number, number>;
  }>({});
  const [reactions, setReactions] = useState<
    { key: number; userId: number; emoji: TableReaction }[]
  >([]);
  const roomRef = useRef<Room | null>(null);

  useEffect(() => {
    let cancelled = false;
    let room: Room | null = null;
    const client = new Client(serverUrl());
    client.auth.token = getToken() ?? '';

    // Join a moment later: in development React mounts twice, and a throwaway join
    // that reached the server last would bump the real one off ("newest tab wins").
    const startTimer = setTimeout(async () => {
      try {
        room = await client.joinById(roomId);
      } catch (err) {
        if (cancelled) return;
        setError((err as Error).message || "Couldn't join the table.");
        setStatus('error');
        return;
      }
      if (cancelled) {
        void room.leave();
        return;
      }
      roomRef.current = room;
      setStatus('playing');
      room.onMessage(TABLE_RECEIVE.view, (v: CheckView) => setView(v));
      let matchNumber = 0;
      room.onMessage(TABLE_RECEIVE.info, (i: TableInfo) => {
        // A rematch started: clear the previous game's move feed.
        if (matchNumber && i.matchNumber !== matchNumber) {
          setEvents([]);
          setEarned({});
        }
        matchNumber = i.matchNumber;
        setInfo(i);
      });
      room.onMessage(TABLE_RECEIVE.events, (list: CheckEvent[]) =>
        setEvents((old) => [
          ...old.slice(-30),
          ...list.map((event, i) => ({ key: Date.now() + i + Math.random(), event })),
        ]),
      );
      room.onMessage(TABLE_RECEIVE.refused, (r: { reason: string }) =>
        setRefused({ key: Date.now(), reason: r.reason }),
      );
      room.onMessage(TABLE_RECEIVE.ended, (m: { by: string | null }) => setEndedBy(m.by));
      room.onMessage(TABLE_RECEIVE.pointsEarned, (m: PointsEarned) =>
        setEarned((old) => ({ ...old, [m.kind]: m.totals })),
      );
      room.onMessage(TABLE_RECEIVE.reaction, (r: { userId: number; emoji: TableReaction }) =>
        setReactions((old) => [...old.slice(-10), { ...r, key: Date.now() + Math.random() }]),
      );
      room.send(TABLE_SEND.hello); // now listening: ask for the table and our cards
      room.onDrop(() => setStatus('reconnecting'));
      room.onReconnect(() => {
        setStatus('playing');
        room?.send(TABLE_SEND.hello);
      });
      room.onLeave((code: number) => {
        if (cancelled) return;
        roomRef.current = null;
        setStatus(code === TABLE_CLOSE.ended ? 'ended' : 'error');
        if (code !== TABLE_CLOSE.ended) setError('Lost the connection to the table.');
      });
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      roomRef.current = null;
      void room?.leave(); // you keep your seat and can come back from the lobby
    };
  }, [roomId]);

  const send = useCallback((type: string, payload?: unknown) => {
    roomRef.current?.send(type, payload);
  }, []);

  return {
    view,
    info,
    status,
    error,
    endedBy,
    events,
    refused,
    reactions,
    earned,
    react: (emoji: TableReaction) => send(TABLE_SEND.react, { emoji }),
    play: (cardId: string, suit?: Suit) =>
      send(TABLE_SEND.play, suit ? { cardId, suit } : { cardId }),
    draw: () => send(TABLE_SEND.draw),
    chooseSuit: (suit: Suit) => send(TABLE_SEND.chooseSuit, { suit }),
    sayCheck: () => send(TABLE_SEND.sayCheck),
    sayGame: () => send(TABLE_SEND.sayGame),
    catchPlayer: (targetId: number) => send(TABLE_SEND.catch, { targetId }),
    rematch: () => send(TABLE_SEND.rematch),
    endGame: () => send(TABLE_SEND.endGame),
  };
}
