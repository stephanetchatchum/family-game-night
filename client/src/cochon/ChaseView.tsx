/**
 * The chase, drawn in 2D (placeholder village). It only DRAWS: positions, bonks and the
 * end all come from the server (shared/src/cochon/chase.ts), so the 3D village can
 * replace this file later without touching the game logic.
 *
 * Movement is smoothed: we draw between the last two server frames, so it stays fluid
 * on weak connections (and in low data mode, which gets half the frames).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BONK_ITEMS, CHASE_MAP, type CochonTableInfo, type PublicUser } from '@fgn/shared';
import { Character } from '../components/Character';
import { Celebration } from '../components/Celebration';
import type { useCochonTable } from './useCochonTable';
import './chase.css';

type Table = ReturnType<typeof useCochonTable>;

interface Props {
  table: Table;
  user: PublicUser;
  info: CochonTableInfo;
  nameOf: (id: number | null | undefined) => string;
  iAmHost: boolean;
  onLeave: () => void;
  voiceControls?: ReactNode;
}

const W = CHASE_MAP.width;
const H = CHASE_MAP.height;

export function ChaseView({ table, user, info, nameOf, iAmHost, onLeave, voiceControls }: Props) {
  const runnerId = info.chase?.runnerId ?? -1;
  const iAmRunner = runnerId === user.id;
  const figureRefs = useRef(new Map<number, HTMLDivElement>());
  const [hud, setHud] = useState({
    secondsLeft: 0,
    chasersMove: false,
    slowed: false,
    targetHut: 0,
  });

  // Draw loop: place everyone between the last two server frames.
  useEffect(() => {
    let frame = 0;
    let lastHud = '';
    const draw = () => {
      const frames = table.chaseFrames.current;
      const latest = frames.at(-1);
      if (latest) {
        const prev = frames.length > 1 ? frames[0]! : latest;
        const span = Math.max(1, latest.at - prev.at);
        const t = Math.min(1, (performance.now() - latest.at) / span);
        const before = new Map(prev.snap.pos.map(([id, x, y]) => [id, { x, y }]));
        for (const [id, x, y] of latest.snap.pos) {
          const el = figureRefs.current.get(id);
          if (!el) continue;
          const from = before.get(id) ?? { x, y };
          // Draw one step behind the server, sliding towards the newest position.
          const px = from.x + (x - from.x) * t;
          const py = from.y + (y - from.y) * t;
          el.style.left = `${(px / W) * 100}%`;
          el.style.top = `${(py / H) * 100}%`;
          el.style.zIndex = String(Math.round(py * 10));
          el.dataset.facing =
            x < from.x - 0.05
              ? 'left'
              : x > from.x + 0.05
                ? 'right'
                : (el.dataset.facing ?? 'right');
        }
        const s = latest.snap;
        const next = {
          secondsLeft: Math.max(0, Math.ceil((s.endsAt - s.t) / 1000)),
          chasersMove: s.chasersMove,
          slowed: s.slowed,
          targetHut: s.targetHut,
        };
        const key = JSON.stringify(next);
        if (key !== lastHud) {
          lastHud = key;
          setHud(next);
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [table.chaseFrames]);

  // Controls: keyboard (WASD / arrows) and the on-screen joystick both set one direction.
  const sendMove = useRef(table.move);
  useEffect(() => {
    sendMove.current = table.move;
  }, [table.move]);
  const dir = useRef({ x: 0, y: 0 });
  const lastSent = useRef({ x: 0, y: 0, at: 0 });
  const push = (x: number, y: number) => {
    dir.current = { x, y };
    const now = performance.now();
    const changed =
      Math.abs(x - lastSent.current.x) > 0.05 || Math.abs(y - lastSent.current.y) > 0.05;
    const stopping = x === 0 && y === 0 && (lastSent.current.x !== 0 || lastSent.current.y !== 0);
    if ((changed && now - lastSent.current.at > 60) || stopping) {
      lastSent.current = { x, y, at: now };
      sendMove.current(Math.round(x * 100) / 100, Math.round(y * 100) / 100);
    }
  };
  const pushRef = useRef(push);
  useEffect(() => {
    pushRef.current = push;
  });

  useEffect(() => {
    const keys = new Set<string>();
    const update = () => {
      const x = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
      const y = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
      const len = Math.hypot(x, y) || 1;
      pushRef.current(x / len, y / len);
    };
    const map: Record<string, string> = {
      ArrowUp: 'up',
      KeyW: 'up',
      ArrowDown: 'down',
      KeyS: 'down',
      ArrowLeft: 'left',
      KeyA: 'left',
      ArrowRight: 'right',
      KeyD: 'right',
    };
    const down = (e: KeyboardEvent) => {
      const k = map[e.code];
      if (!k) return;
      e.preventDefault();
      keys.add(k);
      update();
    };
    const up = (e: KeyboardEvent) => {
      const k = map[e.code];
      if (!k) return;
      keys.delete(k);
      update();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Bonk pop-ups above the runner.
  const lastBonk = [...table.chaseEvents].reverse().find((e) => e.event.type === 'bonk');
  const bonkKey = lastBonk?.key;
  /** The bonk whose pop-up has finished. */
  const [expiredBonk, setExpiredBonk] = useState<number | null>(null);
  useEffect(() => {
    if (bonkKey === undefined) return;
    navigator.vibrate?.(iAmRunner ? 60 : 20);
    const t = setTimeout(() => setExpiredBonk(bonkKey), 900);
    return () => clearTimeout(t);
  }, [bonkKey, iAmRunner]);
  const bonkFresh = lastBonk !== undefined && lastBonk.key !== expiredBonk;

  const outcome = table.chaseOutcome;
  const hut = CHASE_MAP.huts[hud.targetHut]!;

  return (
    <div className="chase-screen">
      <header className="table-bar">
        <button className="btn btn-ghost btn-small" onClick={onLeave}>
          ← Fire
        </button>
        <b className="table-title">🏃 The chase</b>
        <span className="chase-timer" aria-label={`${hud.secondsLeft} seconds left`}>
          ⏱ {hud.secondsLeft}s
        </span>
        <span className="table-voice">{voiceControls}</span>
        {iAmHost && !outcome && (
          <button className="btn btn-ghost btn-small" onClick={table.skipChase}>
            Skip
          </button>
        )}
      </header>

      <p className="chase-goal">
        {iAmRunner
          ? '🐷 Run to the glowing hut! Bonks slow you down for a moment.'
          : `Chase ${nameOf(runnerId)} and bonk them with something soft before they reach the glowing hut!`}
        {!hud.chasersMove && !outcome && <b> Head start: chasers wait…</b>}
      </p>

      <div className="chase-field" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="chase-map" aria-hidden="true">
          <rect width={W} height={H} fill="#7a5a36" />
          <path
            d={`M0 ${H / 2} Q ${W / 2} ${H / 2 - 8} ${W} ${H / 2}`}
            stroke="#a07c4f"
            strokeWidth="7"
            fill="none"
          />
          <path
            d={`M${W / 2} 0 Q ${W / 2 + 6} ${H / 2} ${W / 2} ${H}`}
            stroke="#a07c4f"
            strokeWidth="5"
            fill="none"
          />
          {CHASE_MAP.trees.map((t, i) => (
            <g key={i}>
              <circle cx={t.x} cy={t.y} r={t.r} fill="#2f5d34" />
              <circle cx={t.x - t.r * 0.3} cy={t.y - t.r * 0.3} r={t.r * 0.55} fill="#3f7a45" />
            </g>
          ))}
          {CHASE_MAP.huts.map((h, i) => {
            const safe = i === hud.targetHut;
            return (
              <g key={i} className={safe ? 'hut is-safe' : 'hut'}>
                {safe && <circle cx={h.x} cy={h.y} r={6.5} className="hut-glow" />}
                <circle
                  cx={h.x}
                  cy={h.y + 1}
                  r={4}
                  fill="#c9a36b"
                  stroke="#5b3d1e"
                  strokeWidth="0.6"
                />
                <path
                  d={`M${h.x - 5} ${h.y} L${h.x} ${h.y - 5} L${h.x + 5} ${h.y} Z`}
                  fill="#8a5a2b"
                  stroke="#5b3d1e"
                  strokeWidth="0.6"
                />
                {safe && (
                  <text
                    x={h.x}
                    y={h.y - 6.5}
                    textAnchor="middle"
                    fontSize="3"
                    fill="#fff3b0"
                    fontWeight="900"
                  >
                    SAFE
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {info.seats.map((seat) => {
          const isRunner = seat.userId === runnerId;
          return (
            <div
              key={seat.userId}
              ref={(el) => {
                if (el) figureRefs.current.set(seat.userId, el);
                else figureRefs.current.delete(seat.userId);
              }}
              className={`chase-figure${isRunner ? ' is-runner' : ''}${isRunner && hud.slowed ? ' is-slowed' : ''}${seat.userId === user.id ? ' is-me' : ''}`}
              style={{ left: '-20%', top: '50%' }}
            >
              <Character appearance={seat.appearance} height={34} animation="walk" />
              <span className="chase-name">
                {isRunner ? '🐷 ' : ''}
                {seat.userId === user.id ? 'You' : seat.nickname}
              </span>
              {isRunner && bonkFresh && lastBonk?.event.type === 'bonk' && (
                <span key={lastBonk.key} className="bonk-pop">
                  {BONK_ITEMS[lastBonk.event.item]?.split(' ')[0]} BONK!
                </span>
              )}
            </div>
          );
        })}
        <span
          className="hut-arrow"
          style={{ left: `${(hut.x / W) * 100}%`, top: `${(hut.y / H) * 100}%` }}
          aria-hidden="true"
        />
      </div>

      {!outcome && <Joystick onMove={(x, y) => pushRef.current(x, y)} />}

      {outcome && (
        <div className="table-overlay">
          <Celebration burstKey={1} />
          <div className="overlay-card">
            <h2>{outcome === 'safe' ? '🛖 Safe at the hut!' : '⏱ Time! Safe anyway!'}</h2>
            <p>
              {iAmRunner ? 'You made it, brave cochon!' : `${nameOf(runnerId)} made it!`} Everyone
              cheers 🎉
            </p>
            <div className="overlay-actions">
              {iAmHost && (
                <button className="btn btn-primary" onClick={table.rematch}>
                  Play again
                </button>
              )}
              <button className="btn btn-ghost" onClick={onLeave}>
                Back to the fire
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** On-screen joystick for phones (mouse works too). */
function Joystick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef<number | null>(null);

  const moveTo = (clientX: number, clientY: number) => {
    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    const r = rect.width / 2;
    let x = (clientX - (rect.left + r)) / r;
    let y = (clientY - (rect.top + r)) / r;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    if (len < 0.15) {
      x = 0;
      y = 0;
    }
    setKnob({ x, y });
    onMove(x, y);
  };
  const release = () => {
    active.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div
      ref={baseRef}
      className="joystick"
      onPointerDown={(e) => {
        active.current = e.pointerId;
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        moveTo(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => active.current === e.pointerId && moveTo(e.clientX, e.clientY)}
      onPointerUp={release}
      onPointerCancel={release}
      aria-label="Move"
      role="application"
    >
      <span
        className="joystick-knob"
        style={{ transform: `translate(${knob.x * 34}px, ${knob.y * 34}px)` }}
      />
    </div>
  );
}
