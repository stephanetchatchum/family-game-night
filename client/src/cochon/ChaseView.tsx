/**
 * The chase screen: header, timer, joystick, BOOST and FLAP buttons, the end screen.
 * The village is drawn by Chase3D (or a flat map in low data mode / without WebGL).
 * Positions, flaps and the end all come from the server (shared/src/cochon/chase.ts).
 *
 * Controls: phone sideways, joystick on the left, buttons on the right.
 * Laptops: WASD / arrows to run, SPACE to boost, F (or Enter) to flap.
 * "Up" always means "toward the big tree".
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CHASE,
  CHASE_MAP,
  WALK_PIECES,
  nextWaypoint,
  type CochonTableInfo,
  type PublicUser,
} from '@fgn/shared';
import { Character } from '../components/Character';
import { Celebration } from '../components/Celebration';
import { useSettings } from '../settings';
import { EarnedPoints } from '../check/TableBits';
import { ChaseSmoother, renderDelay, sampleChase } from './chaseSample';
import type { useCochonTable } from './useCochonTable';
import './chase.css';

const Chase3D = lazy(() => import('./Chase3D').then((m) => ({ default: m.Chase3D })));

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

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

interface Hud {
  /** Screen angle (radians, 0 = straight ahead) of the way to go. */
  arrow: number | null;
  secondsLeft: number;
  chasersMove: boolean;
  bonks: number;
  boostIn: number; // ms until my boost is ready
  flapIn: number;
  /** Distance from the runner to the nearest chaser (for the runner's warning). */
  nearest: number;
  /** Distance from me to the runner (for chasers: "close enough to flap"). */
  toRunner: number;
  toTree: number;
  /** Seconds until the chasers are let go (0 = they're running). */
  releaseIn: number;
}

export function ChaseView({ table, user, info, nameOf, iAmHost, onLeave, voiceControls }: Props) {
  const settings = useSettings();
  const use3D = useMemo(() => !settings.lowData && hasWebGL(), [settings.lowData]);
  const runnerId = info.chase?.runnerId ?? -1;
  const iAmRunner = runnerId === user.id;
  const iPlay = info.seats.some((s) => s.userId === user.id);
  const [hud, setHud] = useState<Hud>({
    arrow: null,
    secondsLeft: 0,
    chasersMove: false,
    bonks: 0,
    boostIn: 0,
    flapIn: 0,
    nearest: 99,
    toRunner: 99,
    toTree: 99,
    releaseIn: 0,
  });

  // A small loop that keeps the buttons and warnings up to date (5 times a second).
  useEffect(() => {
    const timer = setInterval(() => {
      const s = sampleChase(table.chaseFrames.current);
      if (!s) return;
      const latest = table.chaseFrames.current.at(-1)!;
      const serverNow = s.snap.t + (performance.now() - latest.at);
      const ready = s.snap.ready.find((r) => r[0] === user.id);
      const runner = s.poses.get(runnerId);
      const me = s.poses.get(user.id);
      const dist = (a?: { x: number; y: number }, b?: { x: number; y: number }) =>
        a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 99;
      const nearest = Math.min(
        99,
        ...[...s.poses].filter(([id]) => id !== runnerId).map(([, p]) => dist(p, runner)),
      );
      const target = iAmRunner ? CHASE_MAP.goal : runner;
      let arrow: number | null = null;
      if (me && target) {
        const next = nextWaypoint(me, target, CHASE.bodyRadius);
        arrow = Math.atan2(next.y - me.y, next.x - me.x) - (yawRef.current ?? -Math.PI / 2);
      }
      setHud({
        arrow,
        secondsLeft: Math.max(0, Math.ceil((s.snap.endsAt - serverNow) / 1000)),
        chasersMove: s.snap.chasersMove,
        bonks: s.snap.bonks,
        boostIn: Math.max(0, (ready?.[1] ?? 0) - serverNow),
        flapIn: Math.max(0, (ready?.[2] ?? 0) - serverNow),
        nearest,
        toRunner: dist(me, runner),
        toTree: dist(runner, CHASE_MAP.goal),
        releaseIn: Math.max(0, Math.ceil((s.snap.releaseAt - serverNow) / 1000)),
      });
    }, 200);
    return () => clearInterval(timer);
  }, [table.chaseFrames, user.id, runnerId, iAmRunner]);

  // Controls: the joystick (or keys) say "forward / left / right" relative to the
  // camera; 20 times a second that becomes a map direction, using where the camera
  // faces right now (it turns as you turn). The flat map has a fixed "north up" view.
  const sendMove = useRef(table.move);
  const actions = useRef({ boost: table.boost, flap: table.flap });
  const setInputRef = useRef(table.setChaseInput);
  useEffect(() => {
    sendMove.current = table.move;
    actions.current = { boost: table.boost, flap: table.flap };
    setInputRef.current = table.setChaseInput;
  });
  const stick = useRef({ x: 0, y: 0 });
  const yawRef = useRef<number | null>(null);
  const pushRef = useRef((jx: number, jy: number) => {
    stick.current = { x: jx, y: jy };
  });
  const steerRef = useRef(use3D);
  useEffect(() => {
    steerRef.current = use3D;
  }, [use3D]);
  useEffect(() => {
    let last = { x: 0, y: 0, at: 0 };
    let heading: number | null = null;
    let lastTick = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;
      const { x: jx, y: jy } = stick.current;
      const mag = Math.min(1, Math.hypot(jx, jy));
      let x = 0;
      let y = 0;
      if (!steerRef.current) {
        // Flat map, north up: the stick points where you go.
        x = jx;
        y = jy;
      } else if (mag > 0.15) {
        // 3D: steer like a racing game. Up = run where you face; left/right = curve
        // that way (harder = tighter); pulling back = turn round.
        if (heading === null) {
          const frames = table.chaseFrames.current;
          const mine = frames.at(-1)?.snap.pos.find((p) => p[0] === user.id);
          heading = mine ? mine[3] : -Math.PI / 2;
        }
        const rel = Math.atan2(jx, -jy); // 0 = up, + = right
        heading += Math.max(-1.3, Math.min(1.3, rel)) * 3.2 * dt;
        const speed = Math.abs(rel) > 2.3 ? mag * 0.35 : mag; // slow down to turn round
        x = Math.cos(heading) * speed;
        y = Math.sin(heading) * speed;
      }
      x = Math.round(x * 100) / 100;
      y = Math.round(y * 100) / 100;
      setInputRef.current(x, y); // my character moves at once (no waiting for the server)
      const changed = Math.abs(x - last.x) > 0.03 || Math.abs(y - last.y) > 0.03;
      if (changed || (now - last.at > 1000 && (x || y))) {
        last = { x, y, at: now };
        sendMove.current(x, y);
      }
    }, 33);
    return () => clearInterval(timer);
  }, [table.chaseFrames, user.id]);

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
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) actions.current.boost();
        return;
      }
      if (e.code === 'KeyF' || e.code === 'Enter') {
        if (!e.repeat) actions.current.flap();
        return;
      }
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

  // Pop-ups for flaps, misses, boosts and stumbles; a buzz when you get flapped.
  const lastEvent = table.chaseEvents.at(-1);
  const [expired, setExpired] = useState<number | null>(null);
  useEffect(() => {
    if (!lastEvent) return;
    const e = lastEvent.event;
    if (e.type === 'bonk' && iAmRunner) navigator.vibrate?.(80);
    if (e.type === 'stumble' && e.playerId === user.id) navigator.vibrate?.(40);
    const t = setTimeout(() => setExpired(lastEvent.key), 1100);
    return () => clearTimeout(t);
  }, [lastEvent, iAmRunner, user.id]);
  const popup = (() => {
    if (!lastEvent || lastEvent.key === expired) return null;
    const e = lastEvent.event;
    switch (e.type) {
      case 'bonk':
        return {
          text: `🍃 FLAP! ${nameOf(e.by)} got ${iAmRunner ? 'you' : nameOf(runnerId)}`,
          tone: 'hit',
        };
      case 'whiff':
        return e.by === user.id ? { text: '💨 Missed! Get closer', tone: 'miss' } : null;
      case 'boost':
        return e.playerId === user.id ? { text: '⚡ BOOST!', tone: 'boost' } : null;
      case 'stumble':
        return e.playerId === user.id
          ? { text: e.animal === 'goat' ? '🐐 Oops, a goat!' : '🐔 Oops, a chicken!', tone: 'miss' }
          : null;
      default:
        return null;
    }
  })();

  const outcome = table.chaseOutcome;

  // Weak connection: say so, and ask the server for fewer updates so they don't pile up.
  const [weak, setWeak] = useState(false);
  const fewerRef = useRef(table.setFewerUpdates);
  useEffect(() => {
    fewerRef.current = table.setFewerUpdates;
  });
  useEffect(() => {
    let bad = 0;
    let good = 0;
    let asked = false;
    const timer = setInterval(() => {
      const frames = table.chaseFrames.current;
      if (frames.length < 5) return;
      const delay = renderDelay(frames);
      if (delay > 300) {
        bad += 1;
        good = 0;
      } else {
        good += 1;
        bad = 0;
      }
      if (bad >= 3) setWeak(true);
      if (good >= 10) setWeak(false);
      if (bad >= 3 && !asked) {
        asked = true;
        fewerRef.current(true);
      } else if (good >= 20 && asked) {
        asked = false;
        fewerRef.current(false);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [table.chaseFrames]);
  const danger = iAmRunner && hud.chasersMove && hud.nearest < 8;
  const canFlapNow = !iAmRunner && hud.chasersMove && hud.toRunner < 4.2;

  return (
    <div className={`chase-screen${danger ? ' is-danger' : ''}`}>
      <header className="chase-bar">
        <button className="btn btn-ghost btn-small" onClick={onLeave}>
          ← Fire
        </button>
        <span className="chase-timer" aria-label={`${hud.secondsLeft} seconds left`}>
          ⏱ {hud.secondsLeft}s
        </span>
        <span className="chase-flaps">🍃 {hud.bonks}</span>
        {weak && (
          <span
            className="chase-weak"
            title="Your internet is slow right now: others may jump a little"
          >
            📶 Weak connection
          </span>
        )}
        <span className="table-voice">{voiceControls}</span>
        {iAmHost && !outcome && (
          <button className="btn btn-ghost btn-small" onClick={table.skipChase}>
            Skip
          </button>
        )}
      </header>

      <p className="chase-goal">
        {!hud.chasersMove && !outcome
          ? iAmRunner
            ? '🐷 RUN to the big tree! Head start…'
            : `Wait for it… ${nameOf(runnerId)} is getting a head start!`
          : iAmRunner
            ? danger
              ? '😱 They’re right behind you! BOOST!'
              : '🌳 Follow the arrow to the big tree (watch out for dead ends!)'
            : canFlapNow
              ? '🍃 Close enough: FLAP!'
              : `Catch ${nameOf(runnerId)} before the big tree!`}
      </p>

      <div className="chase-world">
        {use3D ? (
          <Suspense fallback={<p className="chase-loading">Building the village…</p>}>
            <Chase3D
              frames={table.chaseFrames}
              input={table.chaseInput}
              yawRef={yawRef}
              seats={info.seats}
              runnerId={runnerId}
              myId={user.id}
              events={table.chaseEvents}
            />
          </Suspense>
        ) : (
          <FlatMap table={table} info={info} runnerId={runnerId} myId={user.id} />
        )}
        {!outcome && hud.arrow !== null && iPlay && (
          <div
            className="way-arrow"
            style={{ transform: `translateX(-50%) rotate(${hud.arrow}rad)` }}
            aria-hidden="true"
          >
            ⬆
          </div>
        )}
        {!outcome && hud.releaseIn > 0 && (
          <div key={hud.releaseIn} className="release-count" role="status">
            <small>{iAmRunner ? 'RUN! Chasers start in' : 'Head start… you go in'}</small>
            <b>{hud.releaseIn}</b>
          </div>
        )}
        {!outcome && hud.releaseIn === 0 && hud.chasersMove && <GoFlash />}
        {popup && (
          <span key={lastEvent!.key} className={`chase-pop tone-${popup.tone}`}>
            {popup.text}
          </span>
        )}
      </div>

      <p className="rotate-hint">↻ Turn your phone sideways for the best view</p>

      {!outcome && iPlay && (
        <>
          <Joystick onMove={(x, y) => pushRef.current(x, y)} />
          <div className="chase-actions">
            {!iAmRunner && !info.settings.autoFlap && (
              <ActionButton
                label="FLAP"
                icon="🍃"
                readyIn={hud.flapIn}
                total={1200}
                hot={canFlapNow}
                onPress={table.flap}
              />
            )}
            <ActionButton
              label="BOOST"
              icon="⚡"
              readyIn={hud.boostIn}
              total={iAmRunner ? 5000 : 8000}
              hot={danger}
              onPress={table.boost}
            />
          </div>
        </>
      )}

      {outcome && (
        <div className="table-overlay">
          <Celebration burstKey={1} />
          <div className="overlay-card chase-end">
            <h2>
              {outcome === 'safe' ? '🌳 SAFE! Touched the big tree!' : '⏱ Time! Safe anyway!'}
            </h2>
            <p className="chase-score">
              {iAmRunner ? 'You' : nameOf(runnerId)} survived <b>{hud.bonks}</b> flap
              {hud.bonks === 1 ? '' : 's'}! 🐷💪
            </p>
            <p>Everyone cheers for the bravest cochon 🎉</p>
            {!info.practice && (
              <EarnedPoints
                points={table.earned.chase ? (table.earned.chase[user.id] ?? 0) : undefined}
                label="from the chase"
              />
            )}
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

/** "GO!" for a second when the chasers are let go. */
function GoFlash() {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShown(false), 900);
    return () => clearTimeout(t);
  }, []);
  return shown ? <div className="release-go">GO!</div> : null;
}

/** A round action button that shows its recharge as a filling ring. */
function ActionButton(props: {
  label: string;
  icon: string;
  readyIn: number;
  total: number;
  hot: boolean;
  onPress: () => void;
}) {
  const charging = props.readyIn > 0;
  const fill = charging ? 1 - props.readyIn / props.total : 1;
  return (
    <button
      className={`chase-action${charging ? ' is-charging' : ''}${props.hot && !charging ? ' is-hot' : ''}`}
      style={{ '--fill': `${Math.round(fill * 360)}deg` } as React.CSSProperties}
      onPointerDown={(e) => {
        e.preventDefault();
        props.onPress();
      }}
      aria-label={props.label}
    >
      <span aria-hidden="true">{props.icon}</span>
      <small>{charging ? `${Math.ceil(props.readyIn / 1000)}s` : props.label}</small>
    </button>
  );
}

/** Low data mode: a flat top-down map (no 3D download). North is up. */
function FlatMap({
  table,
  info,
  runnerId,
  myId,
}: {
  table: Table;
  info: CochonTableInfo;
  runnerId: number;
  myId: number;
}) {
  const W = CHASE_MAP.width;
  const H = CHASE_MAP.height;
  const refs = useRef(new Map<number, HTMLDivElement>());
  const animalRefs = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    const smoother = new ChaseSmoother(myId, table.chaseInput);
    let frame = 0;
    const draw = () => {
      const s = smoother.sample(table.chaseFrames.current);
      if (s) {
        for (const [id, p] of s.poses) {
          const el = refs.current.get(id);
          if (!el) continue;
          el.style.left = `${(p.x / W) * 100}%`;
          el.style.top = `${(p.y / H) * 100}%`;
          el.dataset.facing = Math.cos(p.heading) < 0 ? 'left' : 'right';
        }
        s.animals.forEach((a, i) => {
          const el = animalRefs.current[i];
          if (!el) return;
          el.style.left = `${(a.x / W) * 100}%`;
          el.style.top = `${(a.y / H) * 100}%`;
        });
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [table.chaseFrames, table.chaseInput, myId, W, H]);

  return (
    <div className="chase-field" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chase-map" aria-hidden="true">
        <rect width={W} height={H} fill="#6f7a3c" />
        <rect
          x={CHASE_MAP.stream.x0}
          width={CHASE_MAP.stream.x1 - CHASE_MAP.stream.x0}
          height={H}
          fill="#3f86b5"
        />
        {WALK_PIECES.map((pc, i) => (
          <line
            key={i}
            x1={pc.a.x}
            y1={pc.a.y}
            x2={pc.b.x + 0.001}
            y2={pc.b.y}
            stroke="#c99a62"
            strokeWidth={pc.r * 2}
            strokeLinecap="round"
          />
        ))}
        {CHASE_MAP.obstacles.map((o, i) => (
          <circle
            key={i}
            cx={o.x}
            cy={o.y}
            r={o.r}
            fill={o.kind === 'stall' ? '#e94f37' : o.kind === 'well' ? '#8c8c94' : '#8b5a2b'}
          />
        ))}
        <circle
          cx={CHASE_MAP.goal.x}
          cy={CHASE_MAP.goal.y}
          r={CHASE_MAP.goal.r + 2}
          className="hut-glow"
        />
        <circle cx={CHASE_MAP.goal.x} cy={CHASE_MAP.goal.y} r={CHASE_MAP.goal.r} fill="#2f6b3a" />
        <text
          x={CHASE_MAP.goal.x}
          y={CHASE_MAP.goal.y - 6}
          textAnchor="middle"
          fontSize="3.5"
          fill="#fff3b0"
          fontWeight="900"
        >
          SAFE
        </text>
      </svg>
      {CHASE_MAP.animals.map((a, i) => (
        <span
          key={i}
          ref={(el) => {
            animalRefs.current[i] = el;
          }}
          className="flat-animal"
        >
          {a.kind === 'goat' ? '🐐' : '🐔'}
        </span>
      ))}
      {info.seats.map((seat) => (
        <div
          key={seat.userId}
          ref={(el) => {
            if (el) refs.current.set(seat.userId, el);
            else refs.current.delete(seat.userId);
          }}
          className={`chase-figure${seat.userId === runnerId ? ' is-runner' : ''}${seat.userId === myId ? ' is-me' : ''}`}
          style={{ left: '-20%', top: '50%' }}
        >
          <Character appearance={seat.appearance} height={22} animation="walk" />
          <span className="chase-name">
            {seat.userId === runnerId ? '🐷 ' : ''}
            {seat.userId === myId ? 'You' : seat.nickname}
          </span>
        </div>
      ))}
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
