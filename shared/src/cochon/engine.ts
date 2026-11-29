/**
 * Cochon Tapé rules engine: pure functions, no networking.
 *
 * The server keeps one `CochonState` per table, calls `act` for every request and
 * `tick` on a timer (pass timer, closing the HIDE race), then sends each player their
 * own view. Because it is pure, every rule is unit-tested in engine.test.ts.
 *
 * The rules (family version):
 *  - N players (3–8) → N "families" (4 cards of one rank: A, K, Q, J, 10, 9, 8, 7…)
 *    plus one Joker that belongs to no family: 4N + 1 cards.
 *  - Deal 4 each; the extra card goes to the round's starter, who passes first.
 *    Nobody may start with a complete family (re-deal).
 *  - Passing goes clockwise: the player with 5 cards passes one to the next player.
 *    You may not pass back the card you just received. Optional turn timer: when it
 *    runs out, a random allowed card is passed for you.
 *  - Anyone holding a family may press HIDE: the race starts and everyone else must
 *    HIDE as fast as possible. The last to hide is the round's cochon and takes their
 *    next syllable: CO, CHON, TA, PÉ. Four syllables = Cochon Tapé: the game ends.
 *  - Pressing HIDE without a family before the race (house rule, on by default):
 *    you take a syllable and the round is dealt again.
 *  - Fairness: the server passes in each hide's arrival time already adjusted for that
 *    player's measured latency (see `adjustedHideTime`). Hides within TIE_MS of each
 *    other count as a tie: the lower latency wins it, then a coin toss.
 *
 * Choices made where the brief was open (easy to change here):
 *  - The next round's starter is the last round's cochon (they get the 5th card).
 *  - The race closes once everyone but one eligible player has hidden (that one is the
 *    cochon), after a short settle window so near-simultaneous taps are ordered fairly.
 */
import type { Card, Suit } from '../check/cards.js';
import { SUITS, makeCard, shuffle } from '../check/cards.js';

export const MIN_COCHON_PLAYERS = 3;
export const MAX_COCHON_PLAYERS = 8;
/** Family ranks in the order they're added as the table grows. */
export const COCHON_RANKS = ['A', 'K', 'Q', 'J', '10', '9', '8', '7'] as const;
export const SYLLABLES = ['CO', 'CHON', 'TA', 'PÉ'] as const;
export const HAND_SIZE = 4;

/** Latency adjustment is capped, so a very slow link can't jump the queue. */
export const MAX_LATENCY_ADJUST_MS = 150;
/** Hides closer than this (after adjustment) are a tie. */
export const TIE_MS = 40;
/** Wait this long after the race could close, so near-simultaneous taps all count. */
export const SETTLE_MS = 400;
/** If players just never press, the race closes anyway after this. */
export const RACE_MAX_MS = 20_000;
/** A player who is away gets their card passed for them after this long. */
export const AWAY_PASS_MS = 4_000;

export interface CochonSettings {
  /** Seconds to pass a card; 0 = no timer. */
  passSeconds: number;
  /** HIDE without a family (before the race) costs a syllable. Off = it's just refused. */
  falseHidePenalty: boolean;
  /** Players who are disconnected when the race starts can't be the cochon. */
  excludeAway: boolean;
  /** Play the chase after the game (off = straight to the results). */
  chase: boolean;
  /** Runner's head start in the chase, seconds. */
  chaseHeadStart: number;
  /** After this many seconds the runner is safe anyway. */
  chaseSeconds: number;
  /** Which hut is safe (index into the chase map's huts), or -1 = a random one. */
  targetHut: number;
  /** Show the funny cochon stamps. */
  stamps: boolean;
}

export const DEFAULT_COCHON_SETTINGS: CochonSettings = {
  passSeconds: 15,
  falseHidePenalty: true,
  excludeAway: true,
  chase: true,
  chaseHeadStart: 3,
  chaseSeconds: 30,
  targetHut: -1,
  stamps: true,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** Turn anything (e.g. a host's request) into valid settings. */
export function sanitizeCochonSettings(raw: Partial<Record<keyof CochonSettings, unknown>> = {}) {
  const d = DEFAULT_COCHON_SETTINGS;
  const passSeconds = clampInt(raw.passSeconds, 0, 60, d.passSeconds);
  return {
    passSeconds: passSeconds > 0 && passSeconds < 5 ? 5 : passSeconds,
    falseHidePenalty: bool(raw.falseHidePenalty, d.falseHidePenalty),
    excludeAway: bool(raw.excludeAway, d.excludeAway),
    chase: bool(raw.chase, d.chase),
    chaseHeadStart: clampInt(raw.chaseHeadStart, 0, 10, d.chaseHeadStart),
    chaseSeconds: clampInt(raw.chaseSeconds, 10, 90, d.chaseSeconds),
    targetHut: clampInt(raw.targetHut, -1, 4, d.targetHut),
    stamps: bool(raw.stamps, d.stamps),
  } satisfies CochonSettings;
}

export interface CochonPlayer {
  id: number;
  hand: Card[];
  /** 0–4: how much of CO-CHON-TA-PÉ they carry. */
  syllables: number;
  /** The card they were just passed: they can't pass it straight back. */
  justReceived: string | null;
}

export interface Hide {
  playerId: number;
  /** Server arrival time minus the latency adjustment. */
  at: number;
  /** Measured round-trip time, for tie-breaks. */
  rtt: number;
}

export interface Race {
  startedAt: number;
  /** In arrival order; the first is the one who had the family. */
  hides: Hide[];
  /** Who can be the cochon this round (connected when the race started). */
  eligible: number[];
  /** Arrival of the latest hide (for the settle window). */
  lastArrival: number;
}

export interface RoundResult {
  round: number;
  /** Who hid, fastest first (the first hider leads). */
  order: number[];
  cochonId: number;
  /** Their syllable count after this round. */
  syllables: number;
  /** "false": they pressed HIDE without a family. */
  reason: 'last' | 'false';
}

export type CochonPhase = 'passing' | 'race' | 'round-over' | 'game-over';

export interface CochonState {
  settings: CochonSettings;
  players: CochonPlayer[];
  phase: CochonPhase;
  round: number;
  /** Index of the player who must pass now. */
  turn: number;
  turnStartedAt: number;
  /** When the pass timer runs out (null = no timer). */
  deadline: number | null;
  race: Race | null;
  results: RoundResult[];
  /** The player who completed CO-CHON-TA-PÉ. */
  cochonTapeId: number | null;
  /** Players currently disconnected (set by the server). */
  away: number[];
}

export type CochonAction =
  | { type: 'pass'; playerId: number; cardId: string }
  | { type: 'hide'; playerId: number; at: number; rtt: number };

export type CochonEvent =
  | { type: 'dealt'; round: number; starterId: number }
  | { type: 'passed'; from: number; to: number; auto: boolean }
  /** Public: someone hid (who, stays secret until the race ends). */
  | { type: 'raceStarted' }
  | { type: 'hid'; count: number }
  | { type: 'roundOver'; result: RoundResult }
  | { type: 'cochonTape'; playerId: number };

export type CochonResult = { ok: true; events: CochonEvent[] } | { ok: false; reason: string };

const fail = (reason: string): CochonResult => ({ ok: false, reason });

/** The deck for N players: N families of 4, plus the Joker. */
export function cochonDeck(playerCount: number): Card[] {
  const ranks = COCHON_RANKS.slice(0, playerCount);
  const deck: Card[] = [];
  for (const rank of ranks) for (const suit of SUITS) deck.push(makeCard(rank, suit as Suit));
  deck.push(makeCard('JOKER', null, 'red'));
  return deck;
}

/** The rank of a complete family in this hand, or null. Jokers belong to no family. */
export function familyIn(hand: Card[]): string | null {
  const counts = new Map<string, number>();
  for (const c of hand) {
    if (c.rank === 'JOKER') continue;
    const n = (counts.get(c.rank) ?? 0) + 1;
    if (n === 4) return c.rank;
    counts.set(c.rank, n);
  }
  return null;
}

/** Latency-adjusted hide time: half the round trip (capped) is taken off the arrival. */
export function adjustedHideTime(arrival: number, rtt: number): number {
  const oneWay = Math.max(0, rtt) / 2;
  return arrival - Math.min(oneWay, MAX_LATENCY_ADJUST_MS);
}

/**
 * Fastest first. Hides within TIE_MS of the previous one are a tie: the lower
 * latency goes first, then a coin toss. The first hider (who had the family) always leads.
 */
export function orderHides(hides: Hide[], random: () => number): number[] {
  if (hides.length === 0) return [];
  const [first, ...rest] = hides;
  const sorted = [...rest].sort((a, b) => a.at - b.at);
  // Group into tie clusters, then sort each cluster by rtt (coin toss on equal rtt).
  const out: number[] = [first!.playerId];
  let i = 0;
  while (i < sorted.length) {
    const cluster = [sorted[i]!];
    while (i + cluster.length < sorted.length) {
      const next = sorted[i + cluster.length]!;
      if (next.at - cluster[0]!.at >= TIE_MS) break; // ties don't chain on and on
      cluster.push(next);
    }
    const keyed = cluster.map((h) => ({ h, coin: random() }));
    keyed.sort((a, b) => a.h.rtt - b.h.rtt || a.coin - b.coin);
    out.push(...keyed.map((k) => k.h.playerId));
    i += cluster.length;
  }
  return out;
}

export function createCochonGame(
  playerIds: number[],
  settings: CochonSettings,
  random: () => number,
  now = Date.now(),
): CochonState {
  if (playerIds.length < MIN_COCHON_PLAYERS || playerIds.length > MAX_COCHON_PLAYERS) {
    throw new Error(`Cochon Tapé needs ${MIN_COCHON_PLAYERS}–${MAX_COCHON_PLAYERS} players`);
  }
  const state: CochonState = {
    settings,
    players: playerIds.map((id) => ({ id, hand: [], syllables: 0, justReceived: null })),
    phase: 'passing',
    round: 0,
    turn: Math.floor(random() * playerIds.length),
    turnStartedAt: now,
    deadline: null,
    race: null,
    results: [],
    cochonTapeId: null,
    away: [],
  };
  deal(state, state.turn, random, now);
  return state;
}

/** Deal a round: 4 each, the extra card to the starter. No family in anyone's first hand. */
function deal(state: CochonState, starter: number, random: () => number, now: number) {
  for (let attempt = 0; ; attempt++) {
    const deck = shuffle(cochonDeck(state.players.length), random);
    state.players.forEach((p) => {
      p.hand = deck.splice(0, HAND_SIZE);
      p.justReceived = null;
    });
    state.players[starter]!.hand.push(deck.pop()!);
    if (!state.players.some((p) => familyIn(p.hand))) break;
    if (attempt > 200) throw new Error('Could not deal without a family'); // practically impossible
  }
  state.round += 1;
  state.phase = 'passing';
  state.race = null;
  state.turn = starter;
  startTurn(state, now);
}

function startTurn(state: CochonState, now: number) {
  state.turnStartedAt = now;
  state.deadline = state.settings.passSeconds > 0 ? now + state.settings.passSeconds * 1000 : null;
}

const playerById = (state: CochonState, id: number) => state.players.find((p) => p.id === id);

/** The cards this player may pass right now (all but the one just received). */
export function passableCards(player: CochonPlayer): Card[] {
  return player.hand.filter((c) => c.id !== player.justReceived);
}

function doPass(
  state: CochonState,
  player: CochonPlayer,
  cardId: string,
  auto: boolean,
  now: number,
) {
  const idx = player.hand.findIndex((c) => c.id === cardId);
  const [card] = player.hand.splice(idx, 1);
  const nextIndex = (state.turn + 1) % state.players.length;
  const next = state.players[nextIndex]!;
  next.hand.push(card!);
  next.justReceived = card!.id;
  player.justReceived = null;
  state.turn = nextIndex;
  startTurn(state, now);
  return { type: 'passed', from: player.id, to: next.id, auto } as const;
}

export function cochonAct(
  state: CochonState,
  action: CochonAction,
  random: () => number,
  now = Date.now(),
): CochonResult {
  const player = playerById(state, action.playerId);
  if (!player) return fail('You are not at this table.');
  const events: CochonEvent[] = [];

  switch (action.type) {
    case 'pass': {
      if (state.phase !== 'passing') return fail('No passing right now.');
      if (state.players[state.turn]!.id !== player.id) return fail("It's not your turn to pass.");
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card) return fail("You don't have that card.");
      if (card.id === player.justReceived)
        return fail("You can't pass back the card you just got.");
      events.push(doPass(state, player, card.id, false, now));
      return { ok: true, events };
    }

    case 'hide': {
      if (state.phase === 'passing') {
        if (!familyIn(player.hand)) {
          if (!state.settings.falseHidePenalty) return fail('No family yet!');
          // House rule: hiding without a family costs a syllable, and the round is re-dealt.
          endRound(state, { order: [], cochonId: player.id, reason: 'false' }, events, now);
          return { ok: true, events };
        }
        const away = state.settings.excludeAway ? state.away : [];
        state.phase = 'race';
        state.deadline = null;
        state.race = {
          startedAt: now,
          hides: [{ playerId: player.id, at: action.at, rtt: action.rtt }],
          eligible: state.players.map((p) => p.id).filter((id) => !away.includes(id)),
          lastArrival: now,
        };
        events.push({ type: 'raceStarted' }, { type: 'hid', count: 1 });
        return { ok: true, events };
      }
      if (state.phase === 'race') {
        const race = state.race!;
        if (race.hides.some((h) => h.playerId === player.id)) return { ok: true, events };
        race.hides.push({ playerId: player.id, at: action.at, rtt: action.rtt });
        race.lastArrival = now;
        events.push({ type: 'hid', count: race.hides.length });
        return { ok: true, events };
      }
      return fail('Wait for the next round.');
    }
  }
}

/** Has the race got its cochon? (Everyone eligible but one has hidden, or all have.) */
function raceCanClose(state: CochonState, now: number): boolean {
  const race = state.race!;
  const waiting = race.eligible.filter((id) => !race.hides.some((h) => h.playerId === id));
  if (now >= race.startedAt + RACE_MAX_MS) return true;
  return waiting.length <= 1 && now >= race.lastArrival + SETTLE_MS;
}

function closeRace(state: CochonState, random: () => number, events: CochonEvent[], now: number) {
  const race = state.race!;
  const order = orderHides(race.hides, random);
  // Eligible players who never hid come last (random order among them, if several).
  const missing = shuffle(
    race.eligible.filter((id) => !order.includes(id)),
    random,
  );
  const eligibleOrder = [...order.filter((id) => race.eligible.includes(id)), ...missing];
  const cochonId = eligibleOrder.at(-1);
  if (cochonId === undefined || eligibleOrder.length < 2) {
    // Nobody could lose (everyone else away): deal again, no syllable.
    deal(state, state.turn, random, now);
    events.push({ type: 'dealt', round: state.round, starterId: state.players[state.turn]!.id });
    return;
  }
  endRound(state, { order: [...order, ...missing], cochonId, reason: 'last' }, events, now);
}

function endRound(
  state: CochonState,
  result: Omit<RoundResult, 'round' | 'syllables'>,
  events: CochonEvent[],
  now: number,
) {
  const cochon = playerById(state, result.cochonId)!;
  cochon.syllables = Math.min(SYLLABLES.length, cochon.syllables + 1);
  const full: RoundResult = { ...result, round: state.round, syllables: cochon.syllables };
  state.results.push(full);
  state.race = null;
  state.deadline = null;
  state.turnStartedAt = now;
  events.push({ type: 'roundOver', result: full });
  if (cochon.syllables >= SYLLABLES.length) {
    state.phase = 'game-over';
    state.cochonTapeId = cochon.id;
    events.push({ type: 'cochonTape', playerId: cochon.id });
  } else {
    state.phase = 'round-over';
  }
}

/** Next round: the last cochon starts (with 5 cards). */
export function cochonNextRound(state: CochonState, random: () => number, now = Date.now()) {
  if (state.phase !== 'round-over') return [] as CochonEvent[];
  const last = state.results.at(-1);
  const starter = Math.max(
    0,
    state.players.findIndex((p) => p.id === last?.cochonId),
  );
  deal(state, starter, random, now);
  return [
    { type: 'dealt', round: state.round, starterId: state.players[starter]!.id },
  ] as CochonEvent[];
}

/** Time-based rules: the pass timer, away players, and closing the race. */
export function cochonTick(
  state: CochonState,
  random: () => number,
  now = Date.now(),
): CochonEvent[] {
  const events: CochonEvent[] = [];
  if (state.phase === 'passing') {
    const player = state.players[state.turn]!;
    const timedOut = state.deadline !== null && now >= state.deadline;
    const awayTooLong = state.away.includes(player.id) && now >= state.turnStartedAt + AWAY_PASS_MS;
    if (timedOut || awayTooLong) {
      const options = passableCards(player);
      const card = options[Math.floor(random() * options.length)]!;
      events.push(doPass(state, player, card.id, true, now));
    }
  } else if (state.phase === 'race' && raceCanClose(state, now)) {
    closeRace(state, random, events, now);
  }
  return events;
}

/** Final standings: fewest syllables first (ties share a place). */
export function cochonStandings(
  state: CochonState,
): { playerId: number; syllables: number; place: number }[] {
  const sorted = [...state.players].sort((a, b) => a.syllables - b.syllables);
  const out: { playerId: number; syllables: number; place: number }[] = [];
  sorted.forEach((p, i) => {
    const prev = out[i - 1];
    out.push({
      playerId: p.id,
      syllables: p.syllables,
      place: prev && prev.syllables === p.syllables ? prev.place : i + 1,
    });
  });
  return out;
}

/** "CO-CHON-__-__" */
export function syllableWord(count: number): string {
  return SYLLABLES.map((s, i) => (i < count ? s : '__')).join('-');
}
