/**
 * Connects to one Cochon Tapé table and keeps the latest private view, plus the chase.
 * The server decides everything; this hook only sends requests and shows results.
 * It also answers the server's pings at once: that's how the server measures our
 * latency so the HIDE race is fair on slow connections.
 */
import { Client, type Room } from '@colyseus/sdk';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  COCHON_RECEIVE,
  COCHON_SEND,
  TABLE_CLOSE,
  type ChaseEvent,
  type ChaseSnapshot,
  type CochonEvent,
  type CochonTableInfo,
  type CochonView,
  type PointsEarned,
  type TableReaction,
} from '@fgn/shared';
import { getToken } from '../api';
import { SERVER_URL } from '../config';
import { getSettings } from '../settings';
import type { TableStatus } from '../check/useCheckTable';

export interface ChaseFrame {
  /** When it arrived here (for smoothing between frames). */
  at: number;
  snap: ChaseSnapshot;
}

export function useCochonTable(roomId: string) {
  const [view, setView] = useState<CochonView | null>(null);
  const [info, setInfo] = useState<CochonTableInfo | null>(null);
  const [status, setStatus] = useState<TableStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [endedBy, setEndedBy] = useState<string | null>(null);
  const [events, setEvents] = useState<{ key: number; event: CochonEvent }[]>([]);
  const [chaseEvents, setChaseEvents] = useState<{ key: number; event: ChaseEvent }[]>([]);
  const [refused, setRefused] = useState<{ key: number; reason: string } | null>(null);
  /** Points just earned, per player, for the game and (Cochon Tapé) the chase. */
  const [earned, setEarned] = useState<{
    game?: Record<number, number>;
    chase?: Record<number, number>;
  }>({});
  const [reactions, setReactions] = useState<
    { key: number; userId: number; emoji: TableReaction }[]
  >([]);
  /** The last two chase frames (drawn smoothly in between); kept in a ref, no re-render. */
  const chaseFrames = useRef<ChaseFrame[]>([]);
  const [chaseOn, setChaseOn] = useState(false);
  /** My joystick direction right now (map space), for moving my character instantly. */
  const chaseInput = useRef({ x: 0, y: 0 });
  const [chaseOutcome, setChaseOutcome] = useState<ChaseSnapshot['outcome']>(null);
  const roomRef = useRef<Room | null>(null);
  /** Server clock minus ours (phones' clocks are often a little off). */
  const [clockOffset, setClockOffset] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let room: Room | null = null;
    const client = new Client(SERVER_URL);
    client.auth.token = getToken() ?? '';
    const hello = () => room?.send(COCHON_SEND.hello, { lowData: getSettings().lowData });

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
      const r = room;
      r.onMessage(COCHON_RECEIVE.ping, (p: { n: number }) => r.send(COCHON_SEND.pong, p));
      r.onMessage(COCHON_RECEIVE.view, (v: CochonView) => {
        setClockOffset(v.serverNow - Date.now());
        setView(v);
      });
      let matchNumber = 0;
      r.onMessage(COCHON_RECEIVE.info, (i: CochonTableInfo) => {
        if (matchNumber && i.matchNumber !== matchNumber) {
          setEvents([]);
          setEarned({});
          setChaseEvents([]);
          chaseFrames.current = [];
          setChaseOn(false);
          setChaseOutcome(null);
        }
        matchNumber = i.matchNumber;
        setInfo(i);
      });
      r.onMessage(COCHON_RECEIVE.events, (list: CochonEvent[]) =>
        setEvents((old) => [
          ...old.slice(-30),
          ...list.map((event, i) => ({ key: Date.now() + i + Math.random(), event })),
        ]),
      );
      r.onMessage(COCHON_RECEIVE.chase, (snap: ChaseSnapshot) => {
        // Keep a short history: screens draw between snapshots, slightly in the past.
        chaseFrames.current = [...chaseFrames.current.slice(-19), { at: performance.now(), snap }];
        setChaseOn(true);
        setChaseOutcome(snap.outcome);
      });
      r.onMessage(COCHON_RECEIVE.chaseEvents, (list: ChaseEvent[]) =>
        setChaseEvents((old) => [
          ...old.slice(-20),
          ...list.map((event, i) => ({ key: Date.now() + i + Math.random(), event })),
        ]),
      );
      r.onMessage(COCHON_RECEIVE.refused, (m: { reason: string }) =>
        setRefused({ key: Date.now(), reason: m.reason }),
      );
      r.onMessage(COCHON_RECEIVE.ended, (m: { by: string | null }) => setEndedBy(m.by));
      r.onMessage(COCHON_RECEIVE.pointsEarned, (m: PointsEarned) =>
        setEarned((old) => ({ ...old, [m.kind]: m.totals })),
      );
      r.onMessage(COCHON_RECEIVE.reaction, (m: { userId: number; emoji: TableReaction }) =>
        setReactions((old) => [...old.slice(-10), { ...m, key: Date.now() + Math.random() }]),
      );
      hello();
      r.onDrop(() => setStatus('reconnecting'));
      r.onReconnect(() => {
        setStatus('playing');
        hello();
      });
      r.onLeave((code: number) => {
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
      void room?.leave();
    };
  }, [roomId]);

  const send = useCallback((type: string, payload?: unknown) => {
    roomRef.current?.send(type, payload);
  }, []);

  return {
    /** Add to a local time to get the server's time. */
    clockOffset,
    view,
    info,
    status,
    error,
    endedBy,
    events,
    chaseEvents,
    refused,
    reactions,
    earned,
    chaseFrames,
    chaseInput,
    setChaseInput: (x: number, y: number) => {
      chaseInput.current = { x, y };
    },
    chaseOn,
    chaseOutcome,
    pass: (cardId: string) => send(COCHON_SEND.pass, { cardId }),
    hide: () => send(COCHON_SEND.hide),
    move: (x: number, y: number) => send(COCHON_SEND.move, { x, y }),
    boost: () => send(COCHON_SEND.boost),
    flap: () => send(COCHON_SEND.flap),
    react: (emoji: TableReaction) => send(COCHON_SEND.react, { emoji }),
    rematch: () => send(COCHON_SEND.rematch),
    endGame: () => send(COCHON_SEND.endGame),
    skipChase: () => send(COCHON_SEND.skipChase),
    /** Ask for fewer chase updates (weak connection), or the normal amount again. */
    setFewerUpdates: (on: boolean) =>
      send(COCHON_SEND.hello, { lowData: on || getSettings().lowData }),
  };
}
