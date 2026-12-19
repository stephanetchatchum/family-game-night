/**
 * The Cochon Tapé table: everyone's syllables at the top, your hand at the bottom,
 * and the big HIDE button. Everything shown comes from the server's private view.
 *
 * Laptops: press SPACE to hide. Phones: tap HIDE, or swipe down on your cards.
 */
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  SYLLABLES,
  TABLE_REACTIONS,
  type Card,
  type CochonEvent,
  type PublicUser,
  type RoundResult,
} from '@fgn/shared';
import { Celebration } from '../components/Celebration';
import { Character } from '../components/Character';
import { CardBack, CardFace } from '../check/CardFace';
import { EarnedPoints, Reaction, TableMessage } from '../check/TableBits';
import { useCochonTable } from './useCochonTable';
import '../check/table.css';
import '../check/messages.css';
import './cochon.css';

const ChaseView = lazy(() => import('./ChaseView').then((m) => ({ default: m.ChaseView })));

interface Props {
  roomId: string;
  user: PublicUser;
  onLeave: () => void;
  voiceControls?: ReactNode;
}

const RANK_ORDER = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', 'JOKER'];
const sortHand = (hand: Card[]) =>
  [...hand].sort((a, b) => RANK_ORDER.indexOf(a.rank) - RANK_ORDER.indexOf(b.rank));

/** A short "whoosh" when the race starts (no sound file to download). */
function playAlarm() {
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
    setTimeout(() => void ctx.close(), 600);
  } catch {
    /* sound is a bonus */
  }
}

export function CochonTable({ roomId, user, onLeave, voiceControls }: Props) {
  const table = useCochonTable(roomId);
  const { view, info } = table;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const nameOf = useMemo(() => {
    const names = new Map(info?.seats.map((s) => [s.userId, s.nickname]) ?? []);
    return (id: number | null | undefined) =>
      id === user.id ? 'You' : (names.get(id ?? -1) ?? 'Someone');
  }, [info, user.id]);

  // The race just started: buzz, beep, and make the HIDE button impossible to miss.
  const racing = view?.phase === 'race';
  useEffect(() => {
    if (!racing) return;
    navigator.vibrate?.([80, 40, 80]);
    playAlarm();
  }, [racing]);

  // Your turn to pass: a little buzz.
  const myTurn = view?.phase === 'passing' && view.turnPlayerId === user.id;
  useEffect(() => {
    if (myTurn) navigator.vibrate?.(40);
  }, [myTurn]);

  const canHide = !!view && (view.phase === 'passing' || (racing && !view.race?.youHid));
  const hideRef = useRef(table.hide);
  const canHideRef = useRef(canHide);
  useEffect(() => {
    hideRef.current = table.hide;
    canHideRef.current = canHide;
  });
  // Laptops: SPACE hides.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)) return;
      e.preventDefault();
      if (canHideRef.current) hideRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (table.status === 'error' && !view) {
    return (
      <TableMessage title="Couldn't join the table" onLeave={onLeave}>
        {table.error}
      </TableMessage>
    );
  }
  if (table.status === 'ended' || table.endedBy) {
    return (
      <TableMessage title="Game over" onLeave={onLeave}>
        {table.endedBy ? `${table.endedBy} ended the game.` : 'This table has closed.'}
      </TableMessage>
    );
  }
  if (!view || !info) {
    return (
      <TableMessage title="Shuffling…" onLeave={onLeave}>
        Joining the table.
      </TableMessage>
    );
  }

  const iAmHost = info.hostId === user.id || user.isAdmin;
  const seatOrder = (() => {
    const ids = info.seats.map((s) => s.userId);
    const mine = ids.indexOf(user.id);
    return mine === -1 ? ids : [...ids.slice(mine + 1), ...ids.slice(0, mine)];
  })();
  const nextId = seatOrder[0];
  const hand = sortHand(view.hand);
  const lastResult = view.results.at(-1) ?? null;
  const serverNow = now + table.clockOffset;
  const secondsLeft =
    view.deadline !== null ? Math.max(0, Math.ceil((view.deadline - serverNow) / 1000)) : null;

  const statusText = (() => {
    if (view.phase === 'race') {
      return view.race?.youHid
        ? `Hidden! ${view.race.hiddenCount} of ${view.players.length} have hidden…`
        : 'Someone hid! HIDE!';
    }
    if (view.phase === 'round-over') return `Round ${view.round} is over`;
    if (view.phase === 'game-over') return 'Game over!';
    if (myTurn)
      return `Your turn: pass a card to ${nameOf(nextId)}${secondsLeft !== null ? ` (${secondsLeft}s)` : ''}`;
    return `${nameOf(view.turnPlayerId)} is passing…`;
  })();

  if (table.chaseOn && info.chase) {
    return (
      <Suspense fallback={null}>
        <ChaseView
          table={table}
          user={user}
          info={info}
          nameOf={nameOf}
          iAmHost={iAmHost}
          onLeave={onLeave}
          voiceControls={voiceControls}
        />
      </Suspense>
    );
  }

  return (
    <div className={`check-table cochon-table${racing ? ' is-racing' : ''}`}>
      <header className="table-bar">
        <button
          className="btn btn-ghost btn-small"
          onClick={onLeave}
          title="Back to the fire (you keep your seat)"
        >
          ← Fire
        </button>
        <b className="table-title">
          🐷 Cochon Tapé <small>· round {view.round}</small>
        </b>
        <span className="table-voice">{voiceControls}</span>
        {iAmHost && (
          <button
            className="btn btn-ghost btn-small"
            onClick={() =>
              window.confirm('End this game for everyone? No points are given.') && table.endGame()
            }
          >
            End
          </button>
        )}
      </header>

      <section className="cochon-seats" aria-label="Players">
        {seatOrder.map((id) => {
          const seat = info.seats.find((s) => s.userId === id)!;
          const p = view.players.find((x) => x.id === id)!;
          return (
            <div
              key={id}
              data-seat={id}
              className={`cochon-seat${p.isTurn ? ' is-turn' : ''}${seat.connected ? '' : ' is-away'}${id === nextId ? ' is-next' : ''}`}
            >
              <Character appearance={seat.appearance} height={40} />
              <Reaction reactions={table.reactions} userId={id} now={now} />
              <span className="opponent-name">{seat.nickname}</span>
              <SyllableWord count={p.syllables} />
              <span className="cochon-count" aria-label={`${p.cardCount} cards`}>
                <CardBack /> {p.cardCount}
              </span>
              {id === nextId && <span className="next-tag">you pass to them</span>}
            </div>
          );
        })}
      </section>

      <p className={`table-status${myTurn || racing ? ' is-mine' : ''}`} role="status">
        {statusText}
      </p>
      {view.phase === 'passing' && secondsLeft !== null && view.deadline !== null && (
        <div
          className="pass-timer"
          aria-label={`${secondsLeft} seconds left`}
          style={
            {
              '--left': `${Math.min(100, (100 * (view.deadline - serverNow)) / (view.settings.passSeconds * 1000))}%`,
            } as CSSProperties
          }
        >
          <span />
        </div>
      )}
      <PassTicker events={table.events} nameOf={nameOf} />

      <section className="my-area cochon-my-area" data-seat={user.id}>
        <MySyllables count={view.players.find((p) => p.id === user.id)?.syllables ?? 0} />
        <Hand
          hand={hand}
          justReceived={view.justReceived}
          canPass={!!myTurn}
          onPass={table.pass}
          onSwipeDown={() => canHide && table.hide()}
        />
        <button
          className={`btn hide-btn${view.youHaveFamily ? ' has-family' : ''}${racing && !view.race?.youHid ? ' is-urgent' : ''}`}
          onClick={table.hide}
          disabled={!canHide}
        >
          {view.race?.youHid ? 'Hidden ✓' : 'HIDE 🙈'}
        </button>
        <p className="hide-hint">
          {view.youHaveFamily
            ? 'You have a family! HIDE now!'
            : racing
              ? ''
              : 'Space bar or swipe down also hides. No family? Don’t press it!'}
        </p>
        <div className="reaction-bar" aria-label="Quick reactions">
          <Reaction reactions={table.reactions} userId={user.id} now={now} />
          {TABLE_REACTIONS.map((emoji) => (
            <button key={emoji} className="reaction-btn" onClick={() => table.react(emoji)}>
              {emoji}
            </button>
          ))}
        </div>
      </section>

      <PassFlight events={table.events} />
      {racing && !view.race?.youHid && (
        <div className="race-banner" role="alert">
          🙈 Someone hid! HIDE!
        </div>
      )}
      {table.refused && (
        <p key={table.refused.key} className="refused-toast" role="alert">
          {table.refused.reason}
        </p>
      )}

      {view.phase === 'round-over' && lastResult && (
        <RoundOver result={lastResult} nameOf={nameOf} stamps={view.settings.stamps} />
      )}
      {view.phase === 'game-over' && (
        <GameOver
          view={view}
          nameOf={nameOf}
          lastResult={lastResult}
          chaseStartsIn={
            info.chase ? Math.max(0, Math.ceil((info.chase.startsAt - serverNow) / 1000)) : null
          }
          canRematch={iAmHost}
          practice={info.practice}
          earned={table.earned.game?.[user.id]}
          onRematch={table.rematch}
          onLeave={onLeave}
        />
      )}
    </div>
  );
}

/** CO CHON __ __ as four little tiles. */
export function SyllableWord({ count, big }: { count: number; big?: boolean }) {
  return (
    <span className={`syllables${big ? ' is-big' : ''}`} aria-label={`${count} of 4 syllables`}>
      {SYLLABLES.map((s, i) => (
        <span key={s} className={`syllable${i < count ? ' is-on' : ''}`}>
          {i < count ? s : '__'}
        </span>
      ))}
    </span>
  );
}

function MySyllables({ count }: { count: number }) {
  // Pop the newest syllable when it's added.
  const [popKey, setPopKey] = useState(0);
  const last = useRef(count);
  useEffect(() => {
    if (count > last.current) setPopKey((k) => k + 1);
    last.current = count;
  }, [count]);
  return (
    <div className="my-syllables" key={popKey}>
      <span className="field-hint">You:</span> <SyllableWord count={count} big />
    </div>
  );
}

function Hand(props: {
  hand: Card[];
  justReceived: string | null;
  canPass: boolean;
  onPass: (cardId: string) => void;
  onSwipeDown: () => void;
}) {
  const startY = useRef<number | null>(null);
  return (
    <div
      className="cochon-hand"
      onTouchStart={(e) => (startY.current = e.touches[0]?.clientY ?? null)}
      onTouchEnd={(e) => {
        const endY = e.changedTouches[0]?.clientY;
        if (startY.current !== null && endY !== undefined && endY - startY.current > 60) {
          props.onSwipeDown();
        }
        startY.current = null;
      }}
    >
      {props.hand.map((card) => {
        const locked = card.id === props.justReceived;
        return (
          <span key={card.id} className={`cochon-card${locked ? ' is-locked' : ''}`}>
            <CardFace
              card={card}
              size="normal"
              playable={props.canPass && !locked}
              dimmed={locked}
              onClick={props.canPass && !locked ? () => props.onPass(card.id) : undefined}
            />
            {locked && <span className="locked-tag">just got it: can&apos;t pass</span>}
          </span>
        );
      })}
    </div>
  );
}

/** One quiet line: who passed to whom. */
function PassTicker({
  events,
  nameOf,
}: {
  events: { key: number; event: CochonEvent }[];
  nameOf: (id: number | null | undefined) => string;
}) {
  const last = [...events].reverse().find((e) => e.event.type === 'passed');
  if (!last || last.event.type !== 'passed') return <p className="ticker" />;
  const e = last.event;
  return (
    <p className="ticker" aria-live="polite">
      <span key={last.key}>
        🂠 {nameOf(e.from)} passed a card to {nameOf(e.to)}
        {e.auto ? ' (time ran out)' : ''}
      </span>
    </p>
  );
}

/** A face-down card flying from one seat to the next. */
function PassFlight({ events }: { events: { key: number; event: CochonEvent }[] }) {
  const last = [...events].reverse().find((e) => e.event.type === 'passed');
  const ref = useRef<HTMLSpanElement>(null);
  // Measure both seats once the card is on screen, then let CSS fly it across.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !last || last.event.type !== 'passed') return;
    const rectOf = (id: number) =>
      document.querySelector(`[data-seat="${id}"]`)?.getBoundingClientRect();
    const a = rectOf(last.event.from);
    const b = rectOf(last.event.to);
    if (!a || !b) {
      el.style.display = 'none';
      return;
    }
    el.style.setProperty('--x0', `${a.left + a.width / 2}px`);
    el.style.setProperty('--y0', `${a.top + a.height / 2}px`);
    el.style.setProperty('--x1', `${b.left + b.width / 2}px`);
    el.style.setProperty('--y1', `${b.top + b.height / 2}px`);
    el.classList.add('is-flying');
  }, [last]);
  if (!last) return null;
  return (
    <span key={last.key} ref={ref} className="pass-flight" aria-hidden="true">
      <CardBack size="normal" />
    </span>
  );
}

function RoundOver({
  result,
  nameOf,
  stamps,
}: {
  result: RoundResult;
  nameOf: (id: number | null | undefined) => string;
  stamps: boolean;
}) {
  return (
    <div className="table-overlay">
      <div className="overlay-card round-card">
        <h2>Round {result.round}</h2>
        {result.reason === 'false' ? (
          <p>😅 {nameOf(result.cochonId)} pressed HIDE without a family! That&apos;s a syllable.</p>
        ) : (
          <ol className="hide-order">
            {result.order.map((id, i) => (
              <li key={id} className={id === result.cochonId ? 'is-cochon' : ''}>
                <b>{i === 0 ? '🙈' : `${i + 1}.`}</b> {nameOf(id)}
                {i === 0 && <small> had the family</small>}
              </li>
            ))}
          </ol>
        )}
        <div className="cochon-reveal">
          {stamps && (
            <span className="cochon-stamp" aria-hidden="true">
              🐷 COCHON!
            </span>
          )}
          <p>
            <b>{nameOf(result.cochonId)}</b> {nameOf(result.cochonId) === 'You' ? 'take' : 'takes'}{' '}
            “{SYLLABLES[result.syllables - 1]}”
          </p>
          <SyllableWord count={result.syllables} big />
        </div>
        <p className="field-hint">Next round in a moment…</p>
      </div>
    </div>
  );
}

function GameOver(props: {
  view: NonNullable<ReturnType<typeof useCochonTable>['view']>;
  nameOf: (id: number | null | undefined) => string;
  lastResult: RoundResult | null;
  chaseStartsIn: number | null;
  canRematch: boolean;
  practice: boolean;
  earned: number | undefined;
  onRematch: () => void;
  onLeave: () => void;
}) {
  const { view, nameOf } = props;
  const cochon = view.cochonTapeId;
  if (props.practice) {
    return (
      <div className="table-overlay">
        <div className="overlay-card round-card">
          <h2>🧪 Practice chase</h2>
          <p>
            {cochon === view.you
              ? '🐷 You are the runner: get to the big tree!'
              : `🍃 You chase ${nameOf(cochon)}: get close and FLAP!`}
          </p>
          <p className="chase-countdown">Starting in {props.chaseStartsIn ?? 0}…</p>
        </div>
      </div>
    );
  }
  return (
    <div className="table-overlay">
      <Celebration burstKey={cochon ?? 0} />
      <div className="overlay-card round-card">
        {view.settings.stamps && (
          <span className="cochon-stamp is-final" aria-hidden="true">
            🐷 COCHON TAPÉ!
          </span>
        )}
        <h2>{cochon === view.you ? 'You are' : `${nameOf(cochon)} is`} the Cochon Tapé!</h2>
        <p>🏅 Bravest Cochon: the cochon gets a bonus for being a good sport.</p>
        <EarnedPoints points={props.earned} />
        <ol className="hide-order">
          {view.standings?.map((s) => (
            <li key={s.playerId} className={s.playerId === cochon ? 'is-cochon' : ''}>
              <b>{s.place}.</b> {nameOf(s.playerId)} <SyllableWord count={s.syllables} />
            </li>
          ))}
        </ol>
        {props.chaseStartsIn !== null ? (
          <p className="chase-countdown">
            🏃 The chase starts in {props.chaseStartsIn}…{' '}
            {cochon === view.you ? 'Run for the safe hut!' : 'Get ready to chase!'}
          </p>
        ) : (
          <div className="overlay-actions">
            {props.canRematch && (
              <button className="btn btn-primary" onClick={props.onRematch}>
                Play again
              </button>
            )}
            <button className="btn btn-ghost" onClick={props.onLeave}>
              Back to the fire
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
