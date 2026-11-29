import { describe, expect, it } from 'vitest';
import { card, seededRandom } from '../check/cards.js';
import {
  DEFAULT_COCHON_SETTINGS,
  MAX_LATENCY_ADJUST_MS,
  RACE_MAX_MS,
  SETTLE_MS,
  cochonAct,
  adjustedHideTime,
  cochonDeck,
  cochonStandings,
  createCochonGame,
  familyIn,
  orderHides,
  passableCards,
  sanitizeCochonSettings,
  cochonNextRound,
  syllableWord,
  cochonTick,
  type CochonSettings,
  type CochonState,
} from './engine.js';

const [A, B, C, D] = [1, 2, 3, 4];
const rnd = () => seededRandom(42);

/** A table with chosen hands. Turn = index of the player who passes (holds 5). */
function table(
  hands: Record<number, string[]>,
  opts: { turn?: number; settings?: Partial<CochonSettings>; now?: number } = {},
): CochonState {
  const ids = Object.keys(hands).map(Number);
  const s = createCochonGame(
    ids,
    { ...DEFAULT_COCHON_SETTINGS, ...opts.settings },
    rnd(),
    opts.now ?? 0,
  );
  s.players.forEach((p) => {
    p.hand = hands[p.id]!.map(card);
    p.justReceived = null;
  });
  s.turn = opts.turn ?? 0;
  s.turnStartedAt = opts.now ?? 0;
  s.deadline = s.settings.passSeconds ? (opts.now ?? 0) + s.settings.passSeconds * 1000 : null;
  return s;
}
const handOf = (s: CochonState, id: number) =>
  s.players.find((p) => p.id === id)!.hand.map((c) => c.id);
const pass = (s: CochonState, id: number, cardId: string, now = 0) =>
  cochonAct(s, { type: 'pass', playerId: id, cardId }, rnd(), now);
const hide = (s: CochonState, id: number, at: number, rtt = 50) =>
  cochonAct(s, { type: 'hide', playerId: id, at, rtt }, rnd(), at);

describe('the deck', () => {
  it.each([3, 4, 5, 6, 7, 8])('%i players: %i families of 4, plus one Joker', (n) => {
    const deck = cochonDeck(n);
    expect(deck).toHaveLength(4 * n + 1);
    expect(new Set(deck.map((c) => c.id)).size).toBe(deck.length);
    const ranks = new Set(deck.filter((c) => c.rank !== 'JOKER').map((c) => c.rank));
    expect(ranks.size).toBe(n);
    expect(deck.filter((c) => c.rank === 'JOKER')).toHaveLength(1);
  });

  it('starts with A, K, Q for 3 players', () => {
    const ranks = new Set(cochonDeck(3).map((c) => c.rank));
    expect([...ranks].sort()).toEqual(['A', 'JOKER', 'K', 'Q']);
  });
});

describe('the deal', () => {
  it('4 cards each, 5 for the starter, every card dealt', () => {
    const s = createCochonGame([A, B, C, D], DEFAULT_COCHON_SETTINGS, rnd(), 0);
    const sizes = s.players.map((p) => p.hand.length).sort();
    expect(sizes).toEqual([4, 4, 4, 5]);
    expect(s.players[s.turn]!.hand).toHaveLength(5);
    expect(s.players.flatMap((p) => p.hand)).toHaveLength(17);
  });

  it('never gives anyone a complete family to start (many deals)', () => {
    for (let seed = 0; seed < 500; seed++) {
      const n = 3 + (seed % 6);
      const ids = Array.from({ length: n }, (_, i) => i + 1);
      const s = createCochonGame(ids, DEFAULT_COCHON_SETTINGS, seededRandom(seed), 0);
      expect(s.players.some((p) => familyIn(p.hand))).toBe(false);
    }
  });

  it('refuses fewer than 3 or more than 8 players', () => {
    expect(() => createCochonGame([A, B], DEFAULT_COCHON_SETTINGS, rnd())).toThrow();
    const nine = Array.from({ length: 9 }, (_, i) => i + 1);
    expect(() => createCochonGame(nine, DEFAULT_COCHON_SETTINGS, rnd())).toThrow();
  });
});

describe('families', () => {
  it('four of a rank is a family', () => {
    expect(familyIn(['AH', 'AD', 'AC', 'AS', 'KH'].map(card))).toBe('A');
  });
  it('three plus the Joker is not', () => {
    expect(familyIn(['AH', 'AD', 'AC', 'JKR', 'KH'].map(card))).toBeNull();
  });
  it('mixed hands are not', () => {
    expect(familyIn(['AH', 'KD', 'AC', 'KS'].map(card))).toBeNull();
  });
});

describe('passing', () => {
  const hands = () => ({
    [A]: ['AH', 'KH', 'QH', 'AD', 'JKR'],
    [B]: ['KD', 'QD', 'AC', 'KC'],
    [C]: ['QC', 'AS', 'KS', 'QS'],
  });

  it('passes one card clockwise, and the turn moves on', () => {
    const s = table(hands());
    expect(pass(s, A, 'AH').ok).toBe(true);
    expect(handOf(s, A)).toHaveLength(4);
    expect(handOf(s, B)).toContain('AH');
    expect(s.players[s.turn]!.id).toBe(B);
  });

  it("can't pass back the card you just received", () => {
    const s = table(hands());
    pass(s, A, 'AH');
    const res = pass(s, B, 'AH');
    expect(res.ok).toBe(false);
    expect(passableCards(s.players[1]!).map((c) => c.id)).not.toContain('AH');
    expect(pass(s, B, 'KD').ok).toBe(true);
  });

  it('the last player passes round to the first', () => {
    const s = table(hands());
    pass(s, A, 'AH');
    pass(s, B, 'KD');
    expect(pass(s, C, 'KD').ok).toBe(false); // C just got KD: it can't go straight on
    pass(s, C, 'QC');
    expect(handOf(s, A)).toContain('QC');
    expect(s.players[s.turn]!.id).toBe(A);
  });

  it('only the player whose turn it is may pass', () => {
    const s = table(hands());
    expect(pass(s, B, 'KD').ok).toBe(false);
    expect(pass(s, A, 'ZZ').ok).toBe(false);
  });

  it('the timer passes a random allowed card when time runs out', () => {
    const s = table(hands(), { settings: { passSeconds: 15 } });
    pass(s, A, 'AH', 0);
    expect(cochonTick(s, rnd(), 14_000)).toEqual([]);
    const events = cochonTick(s, rnd(), 15_000);
    expect(events).toContainEqual({ type: 'passed', from: B, to: C, auto: true });
    expect(handOf(s, B)).toContain('AH'); // never the card just received
  });

  it('with no timer, an away player is passed for after a moment', () => {
    const s = table(hands(), { settings: { passSeconds: 0 } });
    s.away = [A];
    expect(cochonTick(s, rnd(), 1000)).toEqual([]);
    expect(cochonTick(s, rnd(), 5000)).toHaveLength(1);
    expect(s.players[s.turn]!.id).toBe(B);
  });
});

describe('fair hide order', () => {
  it('takes half the round trip off, capped', () => {
    expect(adjustedHideTime(1000, 100)).toBe(950);
    expect(adjustedHideTime(1000, 10_000)).toBe(1000 - MAX_LATENCY_ADJUST_MS);
  });

  it('a slow connection is not unfairly last', () => {
    // B tapped first but their message arrived later (300 ms round trip).
    const arrivalB = 1100;
    const arrivalC = 1060;
    const order = orderHides(
      [
        { playerId: A, at: 1000, rtt: 40 },
        { playerId: B, at: adjustedHideTime(arrivalB, 300), rtt: 300 },
        { playerId: C, at: adjustedHideTime(arrivalC, 20), rtt: 20 },
      ],
      rnd(),
    );
    expect(order).toEqual([A, B, C]);
  });

  it('near-ties go to the lower latency', () => {
    const order = orderHides(
      [
        { playerId: A, at: 0, rtt: 50 },
        { playerId: B, at: 500, rtt: 120 },
        { playerId: C, at: 520, rtt: 30 },
      ],
      rnd(),
    );
    expect(order).toEqual([A, C, B]);
  });

  it('exact ties with equal latency are a coin toss (both outcomes happen)', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const order = orderHides(
        [
          { playerId: A, at: 0, rtt: 50 },
          { playerId: B, at: 500, rtt: 50 },
          { playerId: C, at: 500, rtt: 50 },
        ],
        seededRandom(seed),
      );
      seen.add(order.join(','));
    }
    expect(seen).toEqual(new Set([`${A},${B},${C}`, `${A},${C},${B}`]));
  });

  it('the first hider always leads', () => {
    const order = orderHides(
      [
        { playerId: C, at: 1000, rtt: 50 },
        { playerId: A, at: 900, rtt: 50 }, // can't be "before" the one who started it
      ],
      rnd(),
    );
    expect(order[0]).toBe(C);
  });
});

describe('the HIDE race', () => {
  const familyHands = () => ({
    [A]: ['AH', 'AD', 'AC', 'AS', 'JKR'],
    [B]: ['KD', 'QD', 'KH', 'KC'],
    [C]: ['QC', 'QH', 'KS', 'QS'],
    [D]: ['10H', '10D', '10C', 'JH'],
  });

  it('starts when someone with a family hides', () => {
    const s = table(familyHands());
    const res = hide(s, A, 1000);
    expect(res.ok && res.events).toContainEqual({ type: 'raceStarted' });
    expect(s.phase).toBe('race');
    expect(pass(s, A, 'JKR', 1000).ok).toBe(false); // no more passing
  });

  it('the last to hide is the cochon and takes CO', () => {
    const s = table(familyHands());
    hide(s, A, 1000);
    hide(s, C, 1200);
    hide(s, B, 1500);
    expect(cochonTick(s, rnd(), 1500 + SETTLE_MS - 1)).toEqual([]); // settle window
    const events = cochonTick(s, rnd(), 1500 + SETTLE_MS);
    const over = events.find((e) => e.type === 'roundOver');
    expect(over).toMatchObject({ result: { cochonId: D, order: [A, C, B, D], syllables: 1 } });
    expect(s.players.find((p) => p.id === D)!.syllables).toBe(1);
    expect(s.phase).toBe('round-over');
  });

  it('a late tap inside the settle window is still ordered fairly', () => {
    const s = table(familyHands());
    hide(s, A, 1000);
    hide(s, B, 1200);
    cochonAct(s, { type: 'hide', playerId: C, at: 1250, rtt: 40 }, rnd(), 1300);
    // Now D arrives too, but their adjusted time puts them before C.
    cochonAct(s, { type: 'hide', playerId: D, at: 1240, rtt: 30 }, rnd(), 1350);
    const over = cochonTick(s, rnd(), 2000).find((e) => e.type === 'roundOver');
    expect(over).toMatchObject({ result: { cochonId: C } });
  });

  it('players away when the race starts are not the cochon', () => {
    const s = table(familyHands());
    s.away = [D];
    hide(s, A, 1000);
    hide(s, B, 1100);
    const over = cochonTick(s, rnd(), 2000).find((e) => e.type === 'roundOver');
    expect(over).toMatchObject({ result: { cochonId: C } });
  });

  it('host option: away players can lose too', () => {
    const s = table(familyHands(), { settings: { excludeAway: false } });
    s.away = [D];
    hide(s, A, 1000);
    hide(s, B, 1100);
    hide(s, C, 1200);
    const over = cochonTick(s, rnd(), 2000).find((e) => e.type === 'roundOver');
    expect(over).toMatchObject({ result: { cochonId: D } });
  });

  it('closes anyway if several players never press', () => {
    const s = table(familyHands());
    hide(s, A, 0);
    expect(cochonTick(s, rnd(), 5000)).toEqual([]);
    const over = cochonTick(s, rnd(), RACE_MAX_MS).find((e) => e.type === 'roundOver');
    expect(over && over.type === 'roundOver' && [B, C, D]).toContain(
      over && over.type === 'roundOver' ? over.result.cochonId : 0,
    );
  });

  it('HIDE without a family costs a syllable (house rule) and re-deals', () => {
    const s = table(familyHands());
    const res = hide(s, B, 1000);
    expect(res.ok && res.events).toContainEqual({
      type: 'roundOver',
      result: { round: 1, order: [], cochonId: B, syllables: 1, reason: 'false' },
    });
    expect(s.phase).toBe('round-over');
  });

  it('with the house rule off, HIDE without a family is just refused', () => {
    const s = table(familyHands(), { settings: { falseHidePenalty: false } });
    expect(hide(s, B, 1000).ok).toBe(false);
    expect(s.phase).toBe('passing');
  });
});

describe('rounds and syllables', () => {
  it('builds CO-CHON-TA-PÉ in order', () => {
    expect(syllableWord(0)).toBe('__-__-__-__');
    expect(syllableWord(1)).toBe('CO-__-__-__');
    expect(syllableWord(2)).toBe('CO-CHON-__-__');
    expect(syllableWord(3)).toBe('CO-CHON-TA-__');
    expect(syllableWord(4)).toBe('CO-CHON-TA-PÉ');
  });

  it('the cochon starts the next round with 5 cards', () => {
    const s = table({
      [A]: ['AH', 'AD', 'AC', 'AS', 'JKR'],
      [B]: ['KD', 'QD', 'KH', 'KC'],
      [C]: ['QC', 'QH', 'KS', 'QS'],
    });
    hide(s, A, 0);
    hide(s, B, 100);
    cochonTick(s, rnd(), 1000);
    const events = cochonNextRound(s, rnd(), 2000);
    expect(events).toEqual([{ type: 'dealt', round: 2, starterId: C }]);
    expect(s.players.find((p) => p.id === C)!.hand).toHaveLength(5);
    expect(s.phase).toBe('passing');
  });

  it('syllables add up across non-consecutive losses; 4 = Cochon Tapé, game over', () => {
    const s = createCochonGame([A, B, C], DEFAULT_COCHON_SETTINGS, rnd(), 0);
    const loseRound = (loser: number) => {
      // Simplest way to lose a round: HIDE without a family (house rule).
      s.players.forEach((p) => (p.hand = p.hand.filter((c) => c.rank === 'JOKER')));
      return cochonAct(s, { type: 'hide', playerId: loser, at: 0, rtt: 0 }, rnd(), 0);
    };
    for (const loser of [B, A, B, C, B]) {
      loseRound(loser);
      if (s.phase === 'round-over') cochonNextRound(s, rnd(), 0);
    }
    expect(s.players.find((p) => p.id === B)!.syllables).toBe(3);
    const last = loseRound(B);
    expect(last.ok && last.events).toContainEqual({ type: 'cochonTape', playerId: B });
    expect(s.phase).toBe('game-over');
    expect(s.cochonTapeId).toBe(B);
    expect(cochonStandings(s)).toEqual([
      { playerId: A, syllables: 1, place: 1 },
      { playerId: C, syllables: 1, place: 1 },
      { playerId: B, syllables: 4, place: 3 },
    ]);
  });
});

describe('settings', () => {
  it('cleans up anything odd', () => {
    expect(sanitizeCochonSettings({ passSeconds: 999, chase: 'yes' })).toEqual({
      ...DEFAULT_COCHON_SETTINGS,
      passSeconds: 60,
    });
    expect(sanitizeCochonSettings({ passSeconds: 2 }).passSeconds).toBe(5);
    expect(sanitizeCochonSettings({ passSeconds: 0 }).passSeconds).toBe(0);
  });
});
