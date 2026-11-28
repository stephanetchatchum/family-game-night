/**
 * The Check Game table: opponents at the top, the bank and discard pile in the middle,
 * your hand and the big CHECK / GAME buttons at the bottom.
 * Everything shown comes from the server's private view; this screen decides nothing.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  SUITS,
  TABLE_REACTIONS,
  type Card,
  type CheckEvent,
  type PublicUser,
  type Suit,
} from '@fgn/shared';
import { Celebration } from '../components/Celebration';
import { Character } from '../components/Character';
import { CardBack, CardFace, SUIT_NAME, SUIT_SYMBOL, cardShort } from './CardFace';
import { useCheckTable } from './useCheckTable';
import './table.css';

interface Props {
  roomId: string;
  user: PublicUser;
  /** Back to the fire circle (you keep your seat). */
  onLeave: () => void;
  /** Voice controls from the lobby, shown in the table header. */
  voiceControls?: ReactNode;
}

const RANK_ORDER = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'JOKER'];
const sortHand = (hand: Card[]) =>
  [...hand].sort(
    (a, b) =>
      (a.suit ? SUITS.indexOf(a.suit) : 9) - (b.suit ? SUITS.indexOf(b.suit) : 9) ||
      RANK_ORDER.indexOf(a.rank) - RANK_ORDER.indexOf(b.rank),
  );

export function CheckTable({ roomId, user, onLeave, voiceControls }: Props) {
  const table = useCheckTable(roomId);
  const { view, info } = table;
  const [jackToPlay, setJackToPlay] = useState<Card | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // A clock for the "Caught you!" countdown.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  const nameOf = useMemo(() => {
    const names = new Map(info?.seats.map((s) => [s.userId, s.nickname]) ?? []);
    return (id: number | null | undefined) =>
      id === user.id ? 'You' : (names.get(id ?? -1) ?? 'Someone');
  }, [info, user.id]);

  // A little buzz when it becomes your turn (Android; iPhones ignore it).
  const myTurnNow = !!view && view.phase === 'playing' && view.turnPlayerId === user.id;
  useEffect(() => {
    if (myTurnNow) navigator.vibrate?.(60);
  }, [myTurnNow]);

  // The last few cards played, to draw a messy discard pile under the top card.
  const playedEvents = table.events.filter(
    (e): e is { key: number; event: Extract<CheckEvent, { type: 'played' }> } =>
      e.event.type === 'played',
  );
  const lastPlayedBy = playedEvents.at(-1)?.event.playerId;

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
      <TableMessage title="Dealing the cards…" onLeave={onLeave}>
        Joining the table.
      </TableMessage>
    );
  }

  const me = view.players.find((p) => p.id === user.id);
  const myTurn = view.turnPlayerId === user.id;
  const iAmHost = info.hostId === user.id || user.isAdmin;
  const hand = sortHand(view.hand);
  const frozen = view.callouts.some((c) => c.kind === 'game');
  const myCallout = view.callouts.find((c) => c.playerId === user.id && c.stage === 'grace');
  const seatOrder = (() => {
    const ids = info.seats.map((s) => s.userId);
    const mine = ids.indexOf(user.id);
    return mine === -1 ? ids : [...ids.slice(mine + 1), ...ids.slice(0, mine)];
  })();

  const canSayCheck =
    myCallout?.kind === 'check' ||
    (myTurn && hand.length === 2 && !view.youSaidCheck && view.settings.checkPenalty > 0);
  const canSayGame =
    myCallout?.kind === 'game' ||
    (hand.length === 1 && !view.youArmedGame && view.settings.gamePenalty > 0);

  const tapCard = (card: Card) => {
    if (!view.playable.includes(card.id)) return;
    if (card.rank === 'J' && view.pendingDraw === 0) setJackToPlay(card);
    else table.play(card.id);
  };

  const statusText = (() => {
    if (view.phase === 'match-over') return 'Game over!';
    if (view.phase === 'round-over') return 'Round over';
    if (view.phase === 'first-suit') {
      return myTurn
        ? 'The first card is a Jack: choose the suit!'
        : `${nameOf(view.turnPlayerId)} is choosing the suit…`;
    }
    if (frozen) {
      const c = view.callouts.find((x) => x.kind === 'game')!;
      return c.playerId === user.id
        ? 'Say GAME!'
        : `Waiting for ${nameOf(c.playerId)} to say GAME…`;
    }
    if (myTurn) {
      if (view.pendingDraw > 0) {
        return view.playable.length
          ? `+${view.pendingDraw} coming your way: answer it or take the cards`
          : `Take ${view.pendingDraw} cards`;
      }
      return view.playable.length
        ? 'Your turn: play a highlighted card'
        : 'Your turn: no match, draw a card';
    }
    return `${nameOf(view.turnPlayerId)}'s turn`;
  })();

  return (
    <div className="check-table">
      <header className="table-bar">
        <button
          className="btn btn-ghost btn-small"
          onClick={onLeave}
          title="Back to the fire (you keep your seat)"
        >
          ← Fire
        </button>
        <b className="table-title">
          Check Game
          {view.settings.format === 'elimination' && <small> · round {view.round}</small>}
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

      <RulesLine settings={view.settings} />

      <section className="opponents" aria-label="Other players">
        {seatOrder.map((id) => {
          const seat = info.seats.find((s) => s.userId === id)!;
          const p = view.players.find((x) => x.id === id)!;
          const callout = view.callouts.find((c) => c.playerId === id);
          const catchable = callout?.stage === 'catchable';
          const secondsLeft =
            catchable && callout.catchUntil
              ? Math.max(0, Math.ceil((callout.catchUntil - now) / 1000))
              : 0;
          return (
            <div
              key={id}
              className={`opponent${p.isTurn ? ' is-turn' : ''}${seat.connected ? '' : ' is-away'}`}
            >
              <Character appearance={seat.appearance} height={44} />
              <Reaction reactions={table.reactions} userId={id} now={now} />
              <span className="opponent-name">
                {seat.nickname}
                {seat.bot && <span title="A bot is playing while they're away"> 🤖</span>}
              </span>
              {p.status === 'finished' && <span className="badge badge-ready">✓ Out of cards</span>}
              {p.status === 'eliminated' && <span className="badge">Eliminated</span>}
              {p.status === 'playing' && (
                <span className="opponent-cards" aria-label={`${p.cardCount} cards`}>
                  {Array.from({ length: Math.min(p.cardCount, 7) }, (_, i) => (
                    <CardBack key={i} />
                  ))}
                  <b>{p.cardCount}</b>
                </span>
              )}
              {callout && (
                <span className={`callout-tag${catchable ? ' is-catchable' : ''}`}>
                  {callout.kind === 'check' ? 'CHECK?' : 'GAME?'}
                </span>
              )}
              {catchable && (
                <button
                  className="btn btn-primary btn-small catch-btn"
                  onClick={() => table.catchPlayer(id)}
                >
                  Caught you! {secondsLeft}s
                </button>
              )}
            </div>
          );
        })}
      </section>

      <section className="table-centre">
        <button
          className={`bank${myTurn && view.phase === 'playing' && !frozen ? ' is-active' : ''}`}
          onClick={() => myTurn && view.phase === 'playing' && !frozen && table.draw()}
          disabled={!myTurn || view.phase !== 'playing' || frozen}
          aria-label={view.pendingDraw > 0 ? `Take ${view.pendingDraw} cards` : 'Draw a card'}
        >
          <span className="bank-stack">
            <CardBack size="big" />
            <CardBack size="big" />
          </span>
          <span className="bank-label">
            {myTurn && view.pendingDraw > 0
              ? `Take ${view.pendingDraw}`
              : myTurn
                ? 'Draw'
                : `${view.bankCount} left`}
          </span>
        </button>
        <div className="discard">
          <div className="discard-pile">
            {playedEvents
              .slice(-4, -1)
              .filter((e) => e.event.card.id !== view.top?.id)
              .map((e) => (
                <span key={e.key} className="pile-under" style={tilt(e.event.card.id)}>
                  <CardFace card={e.event.card} size="big" />
                </span>
              ))}
            {view.top && (
              <span
                key={view.discardCount}
                className={`pile-top ${lastPlayedBy === user.id ? 'from-me' : 'from-them'}`}
                style={tilt(view.top.id)}
              >
                <CardFace card={view.top} size="big" />
              </span>
            )}
          </div>
          {view.commandedSuit && (
            <span key={view.commandedSuit} className={`rule-chip pop suit-${view.commandedSuit}`}>
              {SUIT_SYMBOL[view.commandedSuit]} {SUIT_NAME[view.commandedSuit]} rule
            </span>
          )}
          {view.pendingDraw > 0 && (
            <span key={view.pendingDraw} className="rule-chip pop penalty-chip">
              +{view.pendingDraw}
            </span>
          )}
        </div>
      </section>

      <p className={`table-status${myTurn ? ' is-mine' : ''}`} role="status">
        {statusText}
      </p>

      <EventFeed events={table.events} nameOf={nameOf} />
      <div className="reaction-bar" aria-label="Quick reactions">
        <Reaction reactions={table.reactions} userId={user.id} now={now} />
        {TABLE_REACTIONS.map((emoji) => (
          <button key={emoji} className="reaction-btn" onClick={() => table.react(emoji)}>
            {emoji}
          </button>
        ))}
      </div>
      {table.refused && (
        <p key={table.refused.key} className="refused-toast" role="alert">
          {table.refused.reason}
        </p>
      )}

      {me?.status === 'playing' && (
        <section className="my-area">
          <div className="call-buttons">
            <button
              className={`btn call-btn${myCallout?.kind === 'check' ? ' is-urgent' : ''}${view.youSaidCheck ? ' is-said' : ''}`}
              onClick={table.sayCheck}
              disabled={!canSayCheck}
            >
              {view.youSaidCheck ? 'CHECK ✓' : 'CHECK'}
            </button>
            <button
              className={`btn call-btn call-game${myCallout?.kind === 'game' ? ' is-urgent' : ''}${view.youArmedGame ? ' is-said' : ''}`}
              onClick={table.sayGame}
              disabled={!canSayGame}
            >
              {view.youArmedGame ? 'GAME ✓' : 'GAME'}
            </button>
          </div>
          <div className="my-hand" aria-label="Your cards">
            {hand.map((card, i) => (
              <span
                key={card.id}
                className="hand-slot"
                style={{ '--i': i, '--n': hand.length } as CSSProperties}
              >
                <CardFace
                  card={card}
                  playable={view.playable.includes(card.id)}
                  dimmed={myTurn && !view.playable.includes(card.id)}
                  onClick={() => tapCard(card)}
                />
              </span>
            ))}
          </div>
        </section>
      )}
      {me && me.status !== 'playing' && view.phase !== 'match-over' && (
        <p className="table-status">
          {me.status === 'finished'
            ? "You're out of cards! Watch the others finish."
            : "You're out of this tournament. Cheer the others on!"}
        </p>
      )}

      {(jackToPlay || (view.phase === 'first-suit' && myTurn)) && (
        <SuitPicker
          title={
            jackToPlay ? 'Your Jack commands…' : 'The first card is a Jack: you choose the suit'
          }
          onPick={(suit) => {
            if (jackToPlay) table.play(jackToPlay.id, suit);
            else table.chooseSuit(suit);
            setJackToPlay(null);
          }}
          onCancel={jackToPlay ? () => setJackToPlay(null) : undefined}
        />
      )}

      {view.phase === 'round-over' && (
        <div className="table-overlay">
          <div className="overlay-card">
            <h2>
              {nameOf(view.eliminatedOrder.at(-1))}{' '}
              {view.eliminatedOrder.at(-1) === user.id ? 'are' : 'is'} out!
            </h2>
            <p>Next round starting…</p>
          </div>
        </div>
      )}

      {view.phase === 'match-over' && (
        <MatchOver
          winnerId={view.winnerId}
          userId={user.id}
          nameOf={nameOf}
          format={view.settings.format}
          eliminated={view.eliminatedOrder}
          canRematch={iAmHost}
          onRematch={table.rematch}
          onLeave={onLeave}
        />
      )}
    </div>
  );
}

function RulesLine({ settings }: { settings: import('@fgn/shared').CheckSettings }) {
  const parts = [
    settings.stacking
      ? `Stacking: ${settings.stackingStyle === 'colour' ? 'same colour' : 'any colour'}`
      : 'No stacking',
    settings.jackCancels ? 'Jack cancels penalties' : null,
    settings.checkPenalty ? `Forget CHECK: +${settings.checkPenalty}` : 'No CHECK rule',
    settings.gamePenalty ? `Forget GAME: +${settings.gamePenalty}` : 'No GAME rule',
  ].filter(Boolean);
  return <p className="rules-line">{parts.join(' · ')}</p>;
}

/** Turns game events into short sentences. */
function describe(event: CheckEvent, nameOf: (id: number | null) => string): string | null {
  switch (event.type) {
    case 'played':
      return `${nameOf(event.playerId)} played ${cardShort(event.card)}`;
    case 'drew':
      return event.penalty
        ? `${nameOf(event.playerId)} took ${event.count} cards`
        : `${nameOf(event.playerId)} drew a card`;
    case 'skipped':
      return `${nameOf(event.playerId)} misses a turn (Ace!)`;
    case 'commanded':
      return `${SUIT_NAME[event.suit]} rule now`;
    case 'stacked':
      return `Stacked! +${event.total}`;
    case 'cancelled':
      return `${nameOf(event.playerId)} cancelled the penalty with a Jack`;
    case 'reshuffled':
      return 'The bank was empty: reshuffled';
    case 'saidCheck':
      return `${nameOf(event.playerId)}: CHECK!`;
    case 'saidGame':
      return `${nameOf(event.playerId)}: GAME!`;
    case 'missed':
      return `${nameOf(event.playerId)} forgot to say ${event.kind.toUpperCase()}!`;
    case 'caught':
      return event.by === null
        ? `${nameOf(event.playerId)} forgot ${event.kind.toUpperCase()}: +${event.cards}`
        : `${nameOf(event.by)} caught ${nameOf(event.playerId)}! +${event.cards}`;
    case 'finished':
      return `${nameOf(event.playerId)} finished!`;
    case 'aceLast':
      return `${nameOf(event.playerId)} can't finish on an Ace with 2 players: draw one!`;
    case 'eliminated':
      return `${nameOf(event.playerId)} is eliminated`;
    default:
      return null;
  }
}

function EventFeed({
  events,
  nameOf,
}: {
  events: { key: number; event: CheckEvent }[];
  nameOf: (id: number | null) => string;
}) {
  const recent = events
    .map((e) => ({ key: e.key, text: describe(e.event, nameOf) }))
    .filter((e): e is { key: number; text: string } => e.text !== null)
    .slice(-3);
  return (
    <ul className="event-feed" aria-live="polite">
      {recent.map((e) => (
        <li key={e.key}>{e.text}</li>
      ))}
    </ul>
  );
}

function SuitPicker({
  title,
  onPick,
  onCancel,
}: {
  title: string;
  onPick: (suit: Suit) => void;
  onCancel?: () => void;
}) {
  return (
    <div className="table-overlay" role="dialog" aria-label={title}>
      <div className="overlay-card">
        <h2>{title}</h2>
        <div className="suit-grid">
          {SUITS.map((suit) => (
            <button key={suit} className={`btn suit-btn suit-${suit}`} onClick={() => onPick(suit)}>
              <span aria-hidden="true">{SUIT_SYMBOL[suit]}</span> {SUIT_NAME[suit]}
            </button>
          ))}
        </div>
        {onCancel && (
          <button className="btn btn-ghost btn-small" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function MatchOver(props: {
  winnerId: number | null;
  userId: number;
  nameOf: (id: number | null) => string;
  format: 'single' | 'elimination';
  eliminated: number[];
  canRematch: boolean;
  onRematch: () => void;
  onLeave: () => void;
}) {
  const youWon = props.winnerId === props.userId;
  return (
    <div className="table-overlay">
      <Celebration burstKey={props.winnerId ?? 0} />
      <div className="overlay-card">
        <h2>🏆 {youWon ? 'You win!' : `${props.nameOf(props.winnerId)} wins!`}</h2>
        {props.format === 'elimination' && props.eliminated.length > 0 && (
          <p>Out in this order: {props.eliminated.map((id) => props.nameOf(id)).join(', ')}</p>
        )}
        <p className="field-hint">Everyone who played gets points on the leaderboard.</p>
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
        {!props.canRematch && <p className="field-hint">The host can start another game.</p>}
      </div>
    </div>
  );
}

function TableMessage({
  title,
  children,
  onLeave,
}: {
  title: string;
  children: ReactNode;
  onLeave: () => void;
}) {
  return (
    <div className="check-table table-message">
      <h1>{title}</h1>
      <p>{children}</p>
      <button className="btn btn-primary" onClick={onLeave}>
        Back to the fire
      </button>
    </div>
  );
}

/** A small, repeatable tilt per card, so the discard pile looks hand-thrown. */
function tilt(cardId: string): CSSProperties {
  let h = 0;
  for (const ch of cardId) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return { '--tilt': `${(h % 21) - 10}deg`, '--shift': `${(h % 9) - 4}px` } as CSSProperties;
}

/** The latest reaction from one player, floating up for a couple of seconds. */
function Reaction({
  reactions,
  userId,
  now,
}: {
  reactions: { key: number; userId: number; emoji: string }[];
  userId: number;
  now: number;
}) {
  const latest = [...reactions].reverse().find((r) => r.userId === userId);
  if (!latest || now - latest.key > 2500) return null;
  return (
    <span key={latest.key} className="reaction-float" aria-hidden="true">
      {latest.emoji}
    </span>
  );
}
