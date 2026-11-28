/**
 * CHECK GAME RULES ENGINE.
 *
 * Pure game logic: no network, no timers of its own. The server keeps one `CheckState`
 * per table, passes every player request to `act()`, and calls `tick()` regularly so
 * time-based rules (the CHECK/GAME grace windows) move on. Because it is pure, every
 * rule is covered by unit tests (engine.test.ts).
 *
 * Rules (from the family brief):
 *  - Play a card matching the top card by suit or rank, or a special card; otherwise draw.
 *  - Ace: next player misses a turn. 7: next draws 2. Joker: next draws 4.
 *  - Jack: you name the suit that rules the table. Jacks and Jokers go on anything.
 *  - Stacking (host option, on by default): answer a 7/Joker with a 7/Joker and the
 *    draw adds up. Style "any" (default) or "colour" (red answers red, black answers black).
 *  - Jack cancels a penalty (host option, off by default): the Jack then names no suit.
 *  - Say CHECK with one card left, GAME when playing your last card. Forgetting costs
 *    cards (host option). There's a short grace window for slow phones; after it, any
 *    player can tap "Caught you!", and if nobody does, the penalty applies anyway.
 *  - Bank runs out: shuffle the discard pile back in (keeping the top card).
 *  - First card special: no effect, except a Jack: the first player names the suit.
 *  - Single round, or elimination (last player holding cards is out each round).
 *
 * Defaults chosen where the brief was open (easy to change here):
 *  - After a Joker, the next card must match the Joker's colour.
 *  - Drawing ends your turn (you can't play the card you just drew).
 *  - Family rule: with only 2 players holding cards, an Ace can't be your winning card.
 *    It skips the other player, so it's your turn again with no cards: you draw one.
 *  - A penalty draw also ends your turn.
 */
import {
  SUITS,
  fullDeck,
  isPenaltyCard,
  seededRandom,
  shuffle,
  type Card,
  type Colour,
  type Suit,
} from './cards.js';

// ---------------------------------------------------------------- settings

export interface CheckSettings {
  stacking: boolean;
  stackingStyle: 'any' | 'colour';
  jackCancels: boolean;
  handSize: number;
  format: 'single' | 'elimination';
  /** Cards for forgetting CHECK (0 = rule off). */
  checkPenalty: number;
  /** Cards for forgetting GAME (0 = rule off). */
  gamePenalty: number;
}

export const DEFAULT_CHECK_SETTINGS: CheckSettings = {
  stacking: true,
  stackingStyle: 'any',
  jackCancels: false,
  handSize: 5,
  format: 'single',
  checkPenalty: 2,
  gamePenalty: 2,
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Time to say CHECK/GAME after playing, so a slow phone isn't punished. */
export const GRACE_MS = 4000;
/** After the grace window, how long others can tap "Caught you!" before the automatic penalty. */
export const CATCH_MS = 6000;

const clampInt = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** Turn anything (e.g. a host's request) into valid settings. */
export function sanitizeCheckSettings(input: unknown): CheckSettings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const d = DEFAULT_CHECK_SETTINGS;
  return {
    stacking: typeof raw.stacking === 'boolean' ? raw.stacking : d.stacking,
    stackingStyle: raw.stackingStyle === 'colour' ? 'colour' : 'any',
    jackCancels: typeof raw.jackCancels === 'boolean' ? raw.jackCancels : d.jackCancels,
    handSize: clampInt(raw.handSize, 3, 8, d.handSize),
    format: raw.format === 'elimination' ? 'elimination' : 'single',
    checkPenalty: clampInt(raw.checkPenalty, 0, 4, d.checkPenalty),
    gamePenalty: clampInt(raw.gamePenalty, 0, 4, d.gamePenalty),
  };
}

// ---------------------------------------------------------------- state

export interface CheckPlayer {
  id: number;
  hand: Card[];
  /** playing = still holding cards this round; finished = emptied hand; eliminated = out of the match. */
  status: 'playing' | 'finished' | 'eliminated';
  /** Said CHECK in advance (while holding 2 cards on their turn). */
  saidCheck: boolean;
  /** Said GAME in advance (while holding 1 card). */
  armedGame: boolean;
}

export interface Callout {
  kind: 'check' | 'game';
  playerId: number;
  madeAt: number;
  /** grace: the player can still say it. catchable: too late; others can catch them. */
  stage: 'grace' | 'catchable';
  catchUntil: number | null;
  /** GAME only: the last card was an Ace, so the next player is skipped once play resumes. */
  skipAfter: boolean;
}

export type CheckPhase = 'first-suit' | 'playing' | 'round-over' | 'match-over';

export interface CheckState {
  settings: CheckSettings;
  players: CheckPlayer[];
  /** Index into players of whose turn it is. */
  turn: number;
  /** Index of who started this round (rotates each round). */
  starter: number;
  bank: Card[];
  discard: Card[];
  commandedSuit: Suit | null;
  pendingDraw: number;
  /** Colour of the last penalty card (for colour-matched stacking). */
  pendingColour: Colour | null;
  phase: CheckPhase;
  round: number;
  /** User ids in the order they emptied their hands this round. */
  roundFinishers: number[];
  /** User ids in the order they were eliminated (elimination format). */
  eliminatedOrder: number[];
  callouts: Callout[];
  /** Single: the winner. Elimination: the champion. */
  winnerId: number | null;
  rngSeed: number;
}

export type CheckAction =
  | { type: 'play'; playerId: number; cardId: string; suit?: Suit }
  | { type: 'draw'; playerId: number }
  | { type: 'chooseSuit'; playerId: number; suit: Suit }
  | { type: 'sayCheck'; playerId: number }
  | { type: 'sayGame'; playerId: number }
  | { type: 'catch'; playerId: number; targetId: number };

export type CheckEvent =
  | { type: 'played'; playerId: number; card: Card }
  | { type: 'drew'; playerId: number; count: number; penalty: boolean }
  | { type: 'skipped'; playerId: number }
  | { type: 'commanded'; playerId: number; suit: Suit }
  | { type: 'stacked'; total: number }
  | { type: 'cancelled'; playerId: number }
  | { type: 'reshuffled' }
  | { type: 'saidCheck'; playerId: number }
  | { type: 'saidGame'; playerId: number }
  | { type: 'missed'; playerId: number; kind: 'check' | 'game' }
  | { type: 'caught'; by: number | null; playerId: number; kind: 'check' | 'game'; cards: number }
  | { type: 'finished'; playerId: number; place: number }
  | { type: 'eliminated'; playerId: number }
  | { type: 'roundOver'; round: number }
  | { type: 'matchOver'; winnerId: number }
  /** A last-card Ace with 2 players: the turn came back, so they drew instead of winning. */
  | { type: 'aceLast'; playerId: number };

export type ActResult = { ok: true; events: CheckEvent[] } | { ok: false; reason: string };

// ---------------------------------------------------------------- setup

function nextSeed(state: CheckState): () => number {
  const random = seededRandom(state.rngSeed);
  state.rngSeed = Math.floor(random() * 2 ** 32);
  return random;
}

export function createCheckGame(
  playerIds: number[],
  settings: CheckSettings = DEFAULT_CHECK_SETTINGS,
  seed = Math.floor(Math.random() * 2 ** 32),
): CheckState {
  if (playerIds.length < MIN_PLAYERS || playerIds.length > MAX_PLAYERS) {
    throw new Error(`Check Game needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  }
  const state: CheckState = {
    settings,
    players: playerIds.map((id) => ({
      id,
      hand: [],
      status: 'playing',
      saidCheck: false,
      armedGame: false,
    })),
    turn: 0,
    starter: 0,
    bank: [],
    discard: [],
    commandedSuit: null,
    pendingDraw: 0,
    pendingColour: null,
    phase: 'playing',
    round: 0,
    roundFinishers: [],
    eliminatedOrder: [],
    callouts: [],
    winnerId: null,
    rngSeed: seed >>> 0,
  };
  dealRound(state, 0);
  return state;
}

/** Shuffle, deal and flip the first card. `starter` = index of the first player. */
function dealRound(state: CheckState, starter: number): void {
  state.round += 1;
  state.bank = shuffle(fullDeck(), nextSeed(state));
  state.discard = [];
  state.callouts = [];
  state.roundFinishers = [];
  state.commandedSuit = null;
  state.pendingDraw = 0;
  state.pendingColour = null;
  for (const p of state.players) {
    if (p.status === 'eliminated') {
      p.hand = []; // their cards from the last round go back into the new deck
      continue;
    }
    p.status = 'playing';
    p.hand = state.bank.splice(0, state.settings.handSize);
    p.saidCheck = false;
    p.armedGame = false;
  }
  // First card: specials have no effect, except a Jack lets the first player name the suit.
  state.discard.push(state.bank.shift()!);
  state.starter = starter;
  state.turn = starter;
  state.phase = topCard(state)?.rank === 'J' ? 'first-suit' : 'playing';
}

/** Elimination format: start the next round (called after "round-over"). */
export function startNextRound(state: CheckState): boolean {
  if (state.phase !== 'round-over') return false;
  dealRound(state, nextActiveIndex(state, state.starter, { includeFinished: true }));
  return true;
}

// ---------------------------------------------------------------- helpers

export const topCard = (state: CheckState): Card | undefined => state.discard.at(-1);

const playerById = (state: CheckState, id: number) => state.players.find((p) => p.id === id);

/** Next player (after index `from`) still holding cards this round. */
function nextActiveIndex(
  state: CheckState,
  from: number,
  options: { includeFinished?: boolean } = {},
): number {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const i = (from + step) % n;
    const p = state.players[i]!;
    if (p.status === 'playing' || (options.includeFinished && p.status === 'finished')) return i;
  }
  return from;
}

/** Could this card be played right now? (Doesn't check whose turn it is.) */
export function canPlayCard(state: CheckState, c: Card): boolean {
  const { settings } = state;
  if (state.pendingDraw > 0) {
    // A penalty is waiting: only an answer is allowed (or a Jack, if that variant is on).
    if (c.rank === 'J') return settings.jackCancels;
    if (!settings.stacking || !isPenaltyCard(c)) return false;
    return settings.stackingStyle === 'any' || c.colour === state.pendingColour;
  }
  if (c.rank === 'J' || c.rank === 'JOKER') return true;
  if (state.commandedSuit) return c.suit === state.commandedSuit;
  const top = topCard(state);
  if (!top) return true;
  if (top.rank === 'JOKER') return c.colour === top.colour;
  return c.suit === top.suit || c.rank === top.rank;
}

/** Take n cards from the bank, reshuffling the discard pile in when it runs out. */
function drawCards(
  state: CheckState,
  player: CheckPlayer,
  n: number,
  events: CheckEvent[],
): number {
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    if (state.bank.length === 0) {
      const top = state.discard.pop();
      if (state.discard.length === 0) {
        if (top) state.discard.push(top);
        break; // nothing left anywhere: draw what we could
      }
      state.bank = shuffle(state.discard, nextSeed(state));
      state.discard = top ? [top] : [];
      events.push({ type: 'reshuffled' });
    }
    player.hand.push(state.bank.shift()!);
    drawn += 1;
  }
  return drawn;
}

/** A GAME callout freezes the table until it's resolved. */
const tableFrozen = (state: CheckState) => state.callouts.some((c) => c.kind === 'game');

function advanceTurn(state: CheckState, fromIndex: number, skip: boolean, events: CheckEvent[]) {
  let next = nextActiveIndex(state, fromIndex);
  if (skip) {
    events.push({ type: 'skipped', playerId: state.players[next]!.id });
    next = nextActiveIndex(state, next);
  }
  state.turn = next;
}

/** Someone emptied their hand (and said GAME). */
function finishPlayer(state: CheckState, player: CheckPlayer, skip: boolean, events: CheckEvent[]) {
  player.status = 'finished';
  player.saidCheck = false;
  player.armedGame = false;
  state.callouts = state.callouts.filter((c) => c.playerId !== player.id);
  state.roundFinishers.push(player.id);
  events.push({ type: 'finished', playerId: player.id, place: state.roundFinishers.length });

  if (state.settings.format === 'single') {
    state.phase = 'match-over';
    state.winnerId = player.id;
    events.push({ type: 'matchOver', winnerId: player.id });
    return;
  }

  const stillHolding = state.players.filter((p) => p.status === 'playing');
  if (stillHolding.length === 1) {
    const loser = stillHolding[0]!;
    loser.status = 'eliminated';
    state.eliminatedOrder.push(loser.id);
    state.callouts = [];
    events.push({ type: 'eliminated', playerId: loser.id });
    const left = state.players.filter((p) => p.status !== 'eliminated');
    if (left.length === 1) {
      state.phase = 'match-over';
      state.winnerId = left[0]!.id;
      events.push({ type: 'matchOver', winnerId: left[0]!.id });
    } else {
      state.phase = 'round-over';
      events.push({ type: 'roundOver', round: state.round });
    }
    return;
  }
  // Round continues; a special last card still hits the next player.
  advanceTurn(state, state.players.indexOf(player), skip, events);
}

function applyPenalty(
  state: CheckState,
  callout: Callout,
  by: number | null,
  events: CheckEvent[],
) {
  const player = playerById(state, callout.playerId);
  state.callouts = state.callouts.filter((c) => c !== callout);
  if (!player) return;
  const count = callout.kind === 'check' ? state.settings.checkPenalty : state.settings.gamePenalty;
  const drawn = drawCards(state, player, count, events);
  player.saidCheck = false;
  player.armedGame = false;
  events.push({ type: 'caught', by, playerId: player.id, kind: callout.kind, cards: drawn });
  if (callout.kind === 'game') {
    // The finish doesn't count. Play resumes after the player's (already played) card.
    advanceTurn(state, state.players.indexOf(player), callout.skipAfter, events);
  }
}

// ---------------------------------------------------------------- actions

const fail = (reason: string): ActResult => ({ ok: false, reason });

export function act(state: CheckState, action: CheckAction, now: number): ActResult {
  const events: CheckEvent[] = [];
  const player = playerById(state, action.playerId);
  if (!player) return fail("You're not at this table.");

  switch (action.type) {
    case 'chooseSuit': {
      if (state.phase !== 'first-suit') return fail('No suit to choose right now.');
      if (state.players[state.turn]!.id !== player.id) return fail('The first player chooses.');
      if (!SUITS.includes(action.suit)) return fail('Pick a suit.');
      state.commandedSuit = action.suit;
      state.phase = 'playing';
      events.push({ type: 'commanded', playerId: player.id, suit: action.suit });
      return { ok: true, events };
    }

    case 'play': {
      if (state.phase !== 'playing') return fail('Wait for the game to continue.');
      if (tableFrozen(state)) return fail('Waiting for GAME…');
      if (state.players[state.turn]!.id !== player.id) return fail("It's not your turn.");
      const index = player.hand.findIndex((c) => c.id === action.cardId);
      if (index === -1) return fail("You don't have that card.");
      const c = player.hand[index]!;
      if (!canPlayCard(state, c)) return fail("That card can't be played now.");
      const cancelling = state.pendingDraw > 0 && c.rank === 'J';
      if (c.rank === 'J' && !cancelling && (!action.suit || !SUITS.includes(action.suit))) {
        return fail('Choose a suit for your Jack.');
      }

      player.hand.splice(index, 1);
      state.discard.push(c);
      events.push({ type: 'played', playerId: player.id, card: c });

      let skip = false;
      if (state.pendingDraw > 0) {
        if (cancelling) {
          state.pendingDraw = 0;
          state.pendingColour = null;
          state.commandedSuit = null; // a cancelling Jack names no suit
          events.push({ type: 'cancelled', playerId: player.id });
        } else {
          state.pendingDraw += c.rank === 'JOKER' ? 4 : 2;
          state.pendingColour = c.colour;
          events.push({ type: 'stacked', total: state.pendingDraw });
        }
      } else if (c.rank === 'A') {
        skip = true;
        state.commandedSuit = null;
      } else if (c.rank === '7' || c.rank === 'JOKER') {
        state.pendingDraw = c.rank === 'JOKER' ? 4 : 2;
        state.pendingColour = c.colour;
        state.commandedSuit = null;
      } else if (c.rank === 'J') {
        state.commandedSuit = action.suit!;
        events.push({ type: 'commanded', playerId: player.id, suit: action.suit! });
      } else {
        state.commandedSuit = null;
      }

      // Family rule: with only 2 players holding cards, a last-card Ace can't win. The Ace
      // skips the other player, so it's your turn again with nothing to play: you draw one.
      const holding = state.players.filter((p) => p.status === 'playing').length;
      if (player.hand.length === 0 && c.rank === 'A' && holding === 2) {
        const other = state.players.find((p) => p.status === 'playing' && p !== player)!;
        events.push({ type: 'skipped', playerId: other.id });
        const count = drawCards(state, player, 1, events);
        events.push({ type: 'drew', playerId: player.id, count, penalty: false });
        events.push({ type: 'aceLast', playerId: player.id });
        player.saidCheck = false;
        player.armedGame = false;
        state.turn = state.players.indexOf(other);
        return { ok: true, events };
      }

      if (player.hand.length === 0) {
        if (state.settings.gamePenalty === 0 || player.armedGame) {
          if (player.armedGame) events.push({ type: 'saidGame', playerId: player.id });
          finishPlayer(state, player, skip, events);
        } else {
          // Last card without GAME: freeze the table for the grace window.
          state.callouts.push({
            kind: 'game',
            playerId: player.id,
            madeAt: now,
            stage: 'grace',
            catchUntil: null,
            skipAfter: skip,
          });
        }
        return { ok: true, events };
      }

      if (player.hand.length === 1 && state.settings.checkPenalty > 0 && !player.saidCheck) {
        state.callouts.push({
          kind: 'check',
          playerId: player.id,
          madeAt: now,
          stage: 'grace',
          catchUntil: null,
          skipAfter: false,
        });
      }
      if (player.hand.length !== 1) player.saidCheck = false;
      player.armedGame = false;
      advanceTurn(state, state.turn, skip, events);
      return { ok: true, events };
    }

    case 'draw': {
      if (state.phase !== 'playing') return fail('Wait for the game to continue.');
      if (tableFrozen(state)) return fail('Waiting for GAME…');
      if (state.players[state.turn]!.id !== player.id) return fail("It's not your turn.");
      const penalty = state.pendingDraw > 0;
      const count = drawCards(state, player, penalty ? state.pendingDraw : 1, events);
      state.pendingDraw = 0;
      state.pendingColour = null;
      player.saidCheck = false;
      player.armedGame = false;
      // More cards now: a CHECK they forgot no longer matters.
      state.callouts = state.callouts.filter((c) => c.playerId !== player.id);
      events.push({ type: 'drew', playerId: player.id, count, penalty });
      advanceTurn(state, state.turn, false, events);
      return { ok: true, events };
    }

    case 'sayCheck': {
      const callout = state.callouts.find((c) => c.playerId === player.id && c.kind === 'check');
      if (callout) {
        if (callout.stage !== 'grace') return fail('Too late!');
        state.callouts = state.callouts.filter((c) => c !== callout);
        events.push({ type: 'saidCheck', playerId: player.id });
        return { ok: true, events };
      }
      const myTurn = state.players[state.turn]?.id === player.id;
      if (player.hand.length === 2 && myTurn && player.status === 'playing') {
        player.saidCheck = true; // said in advance, before playing the second-to-last card
        events.push({ type: 'saidCheck', playerId: player.id });
        return { ok: true, events };
      }
      if (player.hand.length === 1) return { ok: true, events }; // already fine
      return fail('Say CHECK when you have one card left.');
    }

    case 'sayGame': {
      const callout = state.callouts.find((c) => c.playerId === player.id && c.kind === 'game');
      if (callout) {
        if (callout.stage !== 'grace') return fail('Too late!');
        events.push({ type: 'saidGame', playerId: player.id });
        finishPlayer(state, player, callout.skipAfter, events);
        return { ok: true, events };
      }
      if (player.hand.length === 1 && player.status === 'playing') {
        player.armedGame = true; // said in advance, before playing the last card
        return { ok: true, events };
      }
      return fail('Say GAME when you play your last card.');
    }

    case 'catch': {
      if (action.targetId === player.id) return fail("You can't catch yourself!");
      const callout = state.callouts.find((c) => c.playerId === action.targetId);
      if (!callout) return fail('Nobody to catch.');
      if (callout.stage === 'grace') return fail('Give them a second…');
      applyPenalty(state, callout, player.id, events);
      return { ok: true, events };
    }
  }
}

/** Move time-based rules on: grace windows ending, automatic penalties. */
export function tick(state: CheckState, now: number): CheckEvent[] {
  const events: CheckEvent[] = [];
  for (const callout of [...state.callouts]) {
    if (callout.stage === 'grace' && now >= callout.madeAt + GRACE_MS) {
      callout.stage = 'catchable';
      callout.catchUntil = now + CATCH_MS;
      events.push({ type: 'missed', playerId: callout.playerId, kind: callout.kind });
    } else if (
      callout.stage === 'catchable' &&
      callout.catchUntil !== null &&
      now >= callout.catchUntil
    ) {
      applyPenalty(state, callout, null, events);
    }
  }
  return events;
}

// ---------------------------------------------------------------- results

/**
 * Finishing order for the leaderboard (winner first).
 * Single round: winner, then everyone else by fewest cards left.
 * Elimination: champion, then the most recently eliminated first.
 */
export function finishOrder(state: CheckState): number[] {
  if (state.winnerId === null) return [];
  if (state.settings.format === 'elimination') {
    return [state.winnerId, ...[...state.eliminatedOrder].reverse()];
  }
  const others = state.players
    .filter((p) => p.id !== state.winnerId)
    .sort((a, b) => a.hand.length - b.hand.length)
    .map((p) => p.id);
  return [state.winnerId, ...others];
}
