/**
 * The lobby's fire circle: everyone online sits around the fire under the palaver tree.
 *
 * Seats are spread evenly around an oval. When a cousin joins, their character
 * starts at the edge of the scene, walks to their seat, waves, then idles. When
 * the circle gets fuller, everyone shuffles over to make room (they walk too).
 * Cousins at the back of the circle are drawn slightly smaller, for depth.
 */
import { useEffect, useRef, useState } from 'react';
import type { CharacterAnimation, CharacterAppearance } from '@fgn/shared';
import { ART } from '../art/manifest';
import { Illustration } from '../art/Illustration';
import { Character } from './Character';
import { Fire } from './Fire';
import './fireCircle.css';

export interface CirclePlayer {
  id: string;
  nickname: string;
  appearance: CharacterAppearance;
  ready: boolean;
  speaking?: boolean;
  /** False while their connection has dropped (seat held): drawn faded, tagged "away". */
  connected?: boolean;
  isHost?: boolean;
  /** Set a new key to play a one-off emote (wave or celebrate). */
  emote?: { kind: 'wave' | 'celebrate'; key: number };
}

interface Point {
  x: number; // % of scene width
  y: number; // % of scene height
}

const WALK_MS = 1400;
const ARRIVE_MS = 1300;
/** Where newcomers walk in from: just off the bottom-right edge. */
const ENTRY: Point = { x: 108, y: 92 };

/**
 * Evenly spaced seats around an oval centred on the fire. Seat 0 is at the front.
 * Big groups (over 10) sit in two staggered rings so name tags don't overlap.
 */
export function seatPositions(count: number): Point[] {
  const centre = { x: 50, y: 60 };
  const radius = { x: 39, y: 26 };
  const twoRings = count > 10;
  return Array.from({ length: count }, (_, i) => {
    const angle = Math.PI / 2 + (i / Math.max(count, 1)) * Math.PI * 2;
    const ring = twoRings && i % 2 === 1 ? 0.72 : 1;
    return {
      x: centre.x + Math.cos(angle) * radius.x * ring,
      y: centre.y + Math.sin(angle) * radius.y * ring,
    };
  });
}

export function FireCircle({ players }: { players: CirclePlayer[] }) {
  const seats = seatPositions(players.length);
  // Smaller characters when the circle is crowded, so 20 still fit on a phone.
  const baseHeight = players.length > 12 ? 54 : players.length > 8 ? 62 : 72;

  return (
    <div className={`fire-circle${players.length > 10 ? ' is-crowded' : ''}`}>
      <Illustration
        art={ART.lobbyBackdrop}
        slot="lobbyBackdrop"
        className="fire-circle-backdrop"
        placeholder={<BackdropPlaceholder />}
      />
      {/* The real backdrop has its own ground; the plain oval is only for the placeholder. */}
      {!ART.lobbyBackdrop && <div className="fire-circle-ground" />}
      <div className="fire-circle-fire">
        <Fire height={86} />
      </div>
      {players.map((player, index) => (
        <SeatedCharacter
          key={player.id}
          player={player}
          seat={seats[index]!}
          baseHeight={baseHeight}
        />
      ))}
    </div>
  );
}

function SeatedCharacter({
  player,
  seat,
  baseHeight,
}: {
  player: CirclePlayer;
  seat: Point;
  baseHeight: number;
}) {
  const [position, setPosition] = useState<Point>(ENTRY);
  const [animation, setAnimation] = useState<CharacterAnimation>('walk');
  const [facing, setFacing] = useState<'left' | 'right'>('left');
  const current = useRef<Point>(ENTRY);
  const hasArrived = useRef(false);

  // Walk to the seat whenever it changes (on join, and when others join or leave).
  // Depends on the numbers, not the object, so unrelated re-renders don't interrupt a walk.
  const { x: seatX, y: seatY } = seat;
  useEffect(() => {
    const seat = { x: seatX, y: seatY };
    const from = current.current;
    if (Math.abs(from.x - seat.x) < 0.1 && Math.abs(from.y - seat.y) < 0.1) return;
    const firstArrival = !hasArrived.current;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const frame = requestAnimationFrame(() => {
      setFacing(seat.x < from.x ? 'left' : 'right');
      setAnimation('walk');
      setPosition(seat);
      current.current = seat;
      timers.push(
        setTimeout(() => {
          hasArrived.current = true;
          // Face the fire once seated.
          setFacing(seat.x < 50 ? 'right' : 'left');
          if (firstArrival) {
            setAnimation('arrive');
            timers.push(setTimeout(() => setAnimation('wave'), 500));
            timers.push(setTimeout(() => setAnimation('idle'), ARRIVE_MS));
          } else {
            setAnimation('idle');
          }
        }, WALK_MS),
      );
    });
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
    };
  }, [seatX, seatY]);

  // Play an emote (wave / celebrate) briefly when one arrives.
  const emoteKind = player.emote?.kind;
  const emoteKey = player.emote?.key;
  /** The 👋 / 🎉 bubble shown above their head during an emote. */
  const [bubble, setBubble] = useState<{ kind: 'wave' | 'celebrate'; key: number } | null>(null);
  useEffect(() => {
    if (!emoteKind || !emoteKey) return;
    const start = setTimeout(() => {
      setAnimation(emoteKind);
      setBubble({ kind: emoteKind, key: emoteKey });
    }, 0);
    const stop = setTimeout(() => {
      setAnimation('idle');
      setBubble(null);
    }, 1800);
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
    };
  }, [emoteKind, emoteKey]);

  const away = player.connected === false;

  // Depth: further back (smaller y) = smaller and drawn behind.
  const depth = Math.min(Math.max((position.y - 30) / 60, 0), 1);
  const height = Math.round(baseHeight * (0.8 + depth * 0.25));

  return (
    <div
      className="seat"
      style={{
        left: `${position.x}%`,
        top: `${position.y}%`,
        zIndex: Math.round(position.y),
        transitionDuration: `${WALK_MS}ms`,
      }}
    >
      <div
        className={`seat-figure${player.speaking ? ' is-speaking' : ''}${away ? ' is-away' : ''}`}
      >
        <Character
          appearance={player.appearance}
          animation={animation}
          facing={facing}
          height={height}
        />
        {bubble && (
          <span key={bubble.key} className={`emote-bubble emote-${bubble.kind}`} aria-hidden="true">
            {bubble.kind === 'wave' ? '👋' : '🎉'}
          </span>
        )}
      </div>
      <div className={`name-tag${player.ready ? ' is-ready' : ''}${away ? ' is-away' : ''}`}>
        {player.isHost && <span aria-label="host">👑 </span>}
        {player.ready && <span aria-hidden="true">✓ </span>}
        {player.nickname}
        {away && <span className="name-tag-away"> · away</span>}
        <span className="sr-only">{player.ready ? ', ready' : ', not ready yet'}</span>
      </div>
    </div>
  );
}

/** Plain stand-in for the lobby backdrop art: dusk sky and a tree silhouette. */
function BackdropPlaceholder() {
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
      <rect width="400" height="300" fill="#2e2450" />
      <g fill="#1f1833">
        <rect x="192" y="40" width="16" height="140" rx="5" />
        <ellipse cx="200" cy="60" rx="150" ry="36" />
        <ellipse cx="200" cy="38" rx="90" ry="26" />
      </g>
    </svg>
  );
}
