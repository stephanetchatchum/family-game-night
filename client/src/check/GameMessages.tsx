/**
 * Game messages at the table:
 *  - Spotlight: a big, coloured banner in the middle for important moments (Ace skip,
 *    penalties, stacking, a Jack's suit, CHECK/GAME, catches, finishes). Messages about
 *    YOU are bigger. Tap to dismiss. "Forgot CHECK" banners have a "Caught you!" button.
 *  - Ticker: one quiet line for ordinary moves.
 *  - History: the list of recent moves, opened from the 📜 button.
 */
import { useState } from 'react';
import type { CheckEvent } from '@fgn/shared';
import { SUIT_NAME, SUIT_SYMBOL, cardShort } from './CardFace';
import './messages.css';

type Tone = 'info' | 'special' | 'warn' | 'good';

export interface MessageInfo {
  text: string;
  icon: string;
  tone: Tone;
  /** Worth a big banner (otherwise just the ticker). */
  big: boolean;
  aboutMe: boolean;
}

type NameOf = (id: number | null | undefined) => string;

export function describeEvent(event: CheckEvent, nameOf: NameOf, myId: number): MessageInfo | null {
  const me = (id: number | null | undefined) => id === myId;
  switch (event.type) {
    case 'played': {
      const c = event.card;
      const who = nameOf(event.playerId);
      if (c.rank === '7')
        return {
          text: `${who} played a 7: +2!`,
          icon: '7️⃣',
          tone: 'special',
          big: true,
          aboutMe: false,
        };
      if (c.rank === 'JOKER')
        return {
          text: `${who} played a Joker: +4!`,
          icon: '🃏',
          tone: 'special',
          big: true,
          aboutMe: false,
        };
      if (c.rank === 'A')
        return {
          text: `${who} played an Ace`,
          icon: '🅰️',
          tone: 'info',
          big: false,
          aboutMe: false,
        };
      return {
        text: `${who} played ${cardShort(c)}`,
        icon: '🂠',
        tone: 'info',
        big: false,
        aboutMe: false,
      };
    }
    case 'drew':
      if (event.penalty) {
        return {
          text: me(event.playerId)
            ? `You take ${event.count} cards!`
            : `${nameOf(event.playerId)} takes ${event.count} cards`,
          icon: '📥',
          tone: 'warn',
          big: true,
          aboutMe: me(event.playerId),
        };
      }
      return {
        text: `${nameOf(event.playerId)} drew a card`,
        icon: '📥',
        tone: 'info',
        big: false,
        aboutMe: false,
      };
    case 'skipped':
      return {
        text: me(event.playerId)
          ? 'Ace! You miss a turn'
          : `Ace! ${nameOf(event.playerId)} misses a turn`,
        icon: '⏭️',
        tone: 'special',
        big: true,
        aboutMe: me(event.playerId),
      };
    case 'commanded':
      return {
        text: `${SUIT_SYMBOL[event.suit]} ${SUIT_NAME[event.suit]} rule now!`,
        icon: '👑',
        tone: 'special',
        big: true,
        aboutMe: false,
      };
    case 'stacked':
      return {
        text: `Stacked! +${event.total}`,
        icon: '🔥',
        tone: 'special',
        big: true,
        aboutMe: false,
      };
    case 'cancelled':
      return {
        text: `${nameOf(event.playerId)} cancelled the penalty with a Jack`,
        icon: '🛡️',
        tone: 'good',
        big: true,
        aboutMe: false,
      };
    case 'reshuffled':
      return {
        text: 'The bank ran out: reshuffled',
        icon: '🔀',
        tone: 'info',
        big: false,
        aboutMe: false,
      };
    case 'saidCheck':
      return {
        text: `${nameOf(event.playerId)}: CHECK!`,
        icon: '☝️',
        tone: 'good',
        big: true,
        aboutMe: me(event.playerId),
      };
    case 'saidGame':
      return {
        text: `${nameOf(event.playerId)}: GAME!`,
        icon: '🏁',
        tone: 'good',
        big: true,
        aboutMe: me(event.playerId),
      };
    case 'missed':
      return {
        text: me(event.playerId)
          ? `You forgot ${event.kind.toUpperCase()}! Hope nobody notices…`
          : `${nameOf(event.playerId)} forgot to say ${event.kind.toUpperCase()}!`,
        icon: '😬',
        tone: 'warn',
        big: true,
        aboutMe: me(event.playerId),
      };
    case 'caught':
      return {
        text:
          event.by === null
            ? `${nameOf(event.playerId)} forgot ${event.kind.toUpperCase()}: +${event.cards}`
            : `${nameOf(event.by)} caught ${me(event.playerId) ? 'you' : nameOf(event.playerId)}! +${event.cards}`,
        icon: '🫵',
        tone: 'warn',
        big: true,
        aboutMe: me(event.playerId),
      };
    case 'finished':
      return {
        text: `${nameOf(event.playerId)} finished!`,
        icon: '🎉',
        tone: 'good',
        big: true,
        aboutMe: me(event.playerId),
      };
    case 'eliminated':
      return {
        text: `${nameOf(event.playerId)} is eliminated`,
        icon: '💨',
        tone: 'warn',
        big: true,
        aboutMe: me(event.playerId),
      };
    case 'aceLast':
      return {
        text: `Can't finish on an Ace with 2 players: ${me(event.playerId) ? 'you draw' : `${nameOf(event.playerId)} draws`} one!`,
        icon: '🔁',
        tone: 'special',
        big: true,
        aboutMe: me(event.playerId),
      };
    default:
      return null;
  }
}

type Entry = { key: number; event: CheckEvent };

/** The big banner in the middle of the table. */
export function Spotlight(props: {
  events: Entry[];
  nameOf: NameOf;
  myId: number;
  now: number;
  /** Players who can be caught right now (forgot CHECK/GAME, grace over). */
  catchable: number[];
  onCatch: (playerId: number) => void;
}) {
  const [dismissed, setDismissed] = useState<number | null>(null);
  const latest = [...props.events]
    .reverse()
    .map((e) => ({ ...e, info: describeEvent(e.event, props.nameOf, props.myId) }))
    .find((e) => e.info?.big);
  if (!latest?.info || latest.key === dismissed) return null;
  const { info } = latest;
  const catchTarget =
    latest.event.type === 'missed' &&
    latest.event.playerId !== props.myId &&
    props.catchable.includes(latest.event.playerId)
      ? latest.event.playerId
      : null;
  // Ordinary banners fade by themselves; a "Caught you!" one stays while it can be used.
  if (catchTarget === null && props.now - latest.key > 3000) return null;
  return (
    <div
      key={latest.key}
      className={`spotlight tone-${info.tone}${info.aboutMe ? ' about-me' : ''}${catchTarget ? ' is-sticky' : ''}`}
      role="status"
      onClick={() => setDismissed(latest.key)}
    >
      <span className="spotlight-icon" aria-hidden="true">
        {info.icon}
      </span>
      <span className="spotlight-text">{info.text}</span>
      {catchTarget !== null && (
        <button
          className="btn btn-primary btn-small spotlight-catch"
          onClick={(e) => {
            e.stopPropagation();
            props.onCatch(catchTarget);
          }}
        >
          Caught you!
        </button>
      )}
    </div>
  );
}

/** One quiet line: the latest move. */
export function Ticker({
  events,
  nameOf,
  myId,
}: {
  events: Entry[];
  nameOf: NameOf;
  myId: number;
}) {
  const last = [...events]
    .reverse()
    .map((e) => ({ key: e.key, info: describeEvent(e.event, nameOf, myId) }))
    .find((e) => e.info);
  return (
    <p className="ticker" aria-live="polite">
      {last?.info && (
        <span key={last.key}>
          {last.info.icon} {last.info.text}
        </span>
      )}
    </p>
  );
}

/** Recent moves, newest first. */
export function MoveHistory(props: {
  events: Entry[];
  nameOf: NameOf;
  myId: number;
  onClose: () => void;
}) {
  const items = [...props.events]
    .reverse()
    .map((e) => ({ key: e.key, info: describeEvent(e.event, props.nameOf, props.myId) }))
    .filter((e): e is { key: number; info: MessageInfo } => e.info !== null);
  return (
    <div className="table-overlay" role="dialog" aria-label="Recent moves" onClick={props.onClose}>
      <div className="overlay-card history-card" onClick={(e) => e.stopPropagation()}>
        <h2>Recent moves</h2>
        {items.length === 0 ? (
          <p className="field-hint">Nothing yet.</p>
        ) : (
          <ol className="history-list">
            {items.map((item) => (
              <li
                key={item.key}
                className={`tone-${item.info.tone}${item.info.aboutMe ? ' about-me' : ''}`}
              >
                <span aria-hidden="true">{item.info.icon}</span> {item.info.text}
              </li>
            ))}
          </ol>
        )}
        <button className="btn btn-ghost" onClick={props.onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
