import { describe, expect, it } from 'vitest';
import { card, type Card } from './cards.js';
import {
  CATCH_MS,
  DEFAULT_CHECK_SETTINGS,
  GRACE_MS,
  act,
  canPlayCard,
  createCheckGame,
  finishOrder,
  sanitizeCheckSettings,
  startNextRound,
  tick,
  type CheckSettings,
  type CheckState,
} from './engine.js';
import { botAction, viewFor } from './view.js';

const A = 1;
const B = 2;
const C = 3;

/**
 * Build an exact table for a test: given hands, top card and (optionally) bank.
 * Player A starts. Remaining cards are not tracked here (bank is what you pass).
 */
function table(options: {
  hands: Record<number, string[]>;
  top: string;
  bank?: string[];
  settings?: Partial<CheckSettings>;
  turn?: number;
}): CheckState {
  const ids = Object.keys(options.hands).map(Number);
  const state = createCheckGame(ids, { ...DEFAULT_CHECK_SETTINGS, ...options.settings }, 1);
  for (const p of state.players) p.hand = options.hands[p.id]!.map(card);
  state.discard = [card(options.top)];
  state.bank = (options.bank ?? ['2C', '3C', '4C', '5C', '6C', '8C', '9C', '10C']).map(card);
  state.phase = 'playing';
  state.commandedSuit = null;
  state.turn = ids.indexOf(options.turn ?? ids[0]!);
  return state;
}

const play = (s: CheckState, playerId: number, cardId: string, extra: object = {}, now = 0) =>
  act(s, { type: 'play', playerId, cardId, ...extra }, now);
const draw = (s: CheckState, playerId: number) => act(s, { type: 'draw', playerId }, 0);
const turnOf = (s: CheckState) => s.players[s.turn]!.id;
const handOf = (s: CheckState, id: number) => s.players.find((p) => p.id === id)!.hand;
const totalCards = (s: CheckState) =>
  s.bank.length + s.discard.length + s.players.reduce((n, p) => n + p.hand.length, 0);

describe('dealing', () => {
  it('deals the hand size to everyone and keeps all 54 cards', () => {
    const s = createCheckGame([A, B, C], { ...DEFAULT_CHECK_SETTINGS, handSize: 7 }, 42);
    expect(s.players.every((p) => p.hand.length === 7)).toBe(true);
    expect(totalCards(s)).toBe(54);
    expect(
      new Set([...s.bank, ...s.discard, ...s.players.flatMap((p) => p.hand)].map((c) => c.id)).size,
    ).toBe(54);
  });

  it('needs 2 to 6 players', () => {
    expect(() => createCheckGame([A])).toThrow();
    expect(() => createCheckGame([1, 2, 3, 4, 5, 6, 7])).toThrow();
  });

  it('gives a special first card no effect', () => {
    for (let seed = 0; seed < 300; seed++) {
      const s = createCheckGame([A, B], DEFAULT_CHECK_SETTINGS, seed);
      expect(s.pendingDraw).toBe(0);
    }
  });

  it('lets the first player name the suit when a Jack is flipped first', () => {
    const seed = [...Array(500).keys()].find(
      (n) => createCheckGame([A, B], DEFAULT_CHECK_SETTINGS, n).discard[0]!.rank === 'J',
    )!;
    const s = createCheckGame([A, B], DEFAULT_CHECK_SETTINGS, seed);
    expect(s.phase).toBe('first-suit');
    expect(act(s, { type: 'chooseSuit', playerId: B, suit: 'clubs' }, 0).ok).toBe(false);
    expect(act(s, { type: 'chooseSuit', playerId: A, suit: 'clubs' }, 0).ok).toBe(true);
    expect(s.commandedSuit).toBe('clubs');
    expect(s.phase).toBe('playing');
    expect(turnOf(s)).toBe(A);
  });
});

describe('ordinary turns', () => {
  it('accepts a card matching by suit or rank', () => {
    const s = table({ hands: { [A]: ['9H', '5S', 'KD'], [B]: ['5C', '2D', 'QC'] }, top: '5H' });
    expect(play(s, A, '9H').ok).toBe(true); // suit
    expect(play(s, B, '2D').ok).toBe(false); // neither
    expect(play(s, B, 'QC').ok).toBe(false);
    s.discard.push(card('9C'));
    expect(play(s, B, 'QC').ok).toBe(true); // suit (clubs)
  });

  it('refuses plays out of turn or with cards you do not have', () => {
    const s = table({ hands: { [A]: ['9H', '3S'], [B]: ['5C', '4C'] }, top: '5H' });
    expect(play(s, B, '5C').ok).toBe(false);
    expect(play(s, A, '5D').ok).toBe(false);
  });

  it('draws one card and ends the turn', () => {
    const s = table({ hands: { [A]: ['3S', '4S'], [B]: ['5C', '4C'] }, top: '5H' });
    expect(draw(s, A).ok).toBe(true);
    expect(handOf(s, A)).toHaveLength(3);
    expect(turnOf(s)).toBe(B);
  });
});

describe('special cards', () => {
  it('Ace: the next player misses a turn', () => {
    const s = table({
      hands: { [A]: ['AH', '3S'], [B]: ['5C', '4C'], [C]: ['6H', '7S'] },
      top: '5H',
    });
    const res = play(s, A, 'AH');
    expect(res.ok && res.events).toContainEqual({ type: 'skipped', playerId: B });
    expect(turnOf(s)).toBe(C);
  });

  it('7: the next player draws 2, and that ends their turn', () => {
    const s = table({
      hands: { [A]: ['7H', '3S'], [B]: ['5C', '4C'], [C]: ['6H', '9S'] },
      top: '5H',
    });
    play(s, A, '7H');
    expect(s.pendingDraw).toBe(2);
    expect(play(s, B, '5C').ok).toBe(false); // can't just play normally
    draw(s, B);
    expect(handOf(s, B)).toHaveLength(4);
    expect(s.pendingDraw).toBe(0);
    expect(turnOf(s)).toBe(C);
  });

  it('Joker: the next player draws 4, and the next card must match its colour', () => {
    const s = table({ hands: { [A]: ['JKB', '3S'], [B]: ['5H', '4C'] }, top: '5H' });
    play(s, A, 'JKB');
    expect(s.pendingDraw).toBe(4);
    draw(s, B);
    expect(handOf(s, B)).toHaveLength(6);
    expect(canPlayCard(s, card('3S'))).toBe(true); // black on black Joker
    expect(canPlayCard(s, card('9H'))).toBe(false); // red on black Joker
  });

  it('Jack: needs a suit, then that suit rules the table', () => {
    const s = table({ hands: { [A]: ['JH', '3S'], [B]: ['5H', '4C', 'JD'] }, top: '5C' });
    expect(play(s, A, 'JH').ok).toBe(false); // no suit given
    expect(play(s, A, 'JH', { suit: 'clubs' }).ok).toBe(true);
    expect(s.commandedSuit).toBe('clubs');
    expect(play(s, B, '5H').ok).toBe(false); // hearts, not clubs
    expect(play(s, B, '4C').ok).toBe(true);
    expect(s.commandedSuit).toBeNull(); // the command ends once followed
  });

  it('Jacks and Jokers can be played on anything', () => {
    const s = table({ hands: { [A]: ['JS', 'JKR'], [B]: ['2C', '3C'] }, top: '5H' });
    expect(canPlayCard(s, card('JS'))).toBe(true);
    expect(canPlayCard(s, card('JKR'))).toBe(true);
    s.commandedSuit = 'diamonds';
    expect(canPlayCard(s, card('JS'))).toBe(true);
  });
});

describe('stacking penalties', () => {
  it('any colour (default): 7s and Jokers add up and pass on', () => {
    const s = table({
      hands: { [A]: ['7H', '2S'], [B]: ['JKB', '3S'], [C]: ['7C', '4S'] },
      top: '5H',
    });
    play(s, A, '7H');
    expect(play(s, B, 'JKB').ok).toBe(true); // black Joker on red 7: fine in "any"
    expect(play(s, C, '7C').ok).toBe(true);
    expect(s.pendingDraw).toBe(8);
    draw(s, A);
    expect(handOf(s, A)).toHaveLength(9);
  });

  it('colour-matched: red answers red, black answers black', () => {
    const s = table({
      hands: { [A]: ['7H', '2S'], [B]: ['JKB', '7S', 'JKR', '3S'] },
      top: '5H',
      settings: { stackingStyle: 'colour' },
    });
    play(s, A, '7H');
    expect(play(s, B, 'JKB').ok).toBe(false);
    expect(play(s, B, '7S').ok).toBe(false);
    expect(play(s, B, 'JKR').ok).toBe(true); // red Joker answers a red 7
    expect(s.pendingDraw).toBe(6);
  });

  it('colour-matched: a red 7 can answer a red Joker', () => {
    const s = table({
      hands: { [A]: ['JKR', '2S'], [B]: ['7D', '3S'] },
      top: '5H',
      settings: { stackingStyle: 'colour' },
    });
    play(s, A, 'JKR');
    expect(play(s, B, '7D').ok).toBe(true);
    expect(s.pendingDraw).toBe(6);
  });

  it('stacking off: you must take the penalty', () => {
    const s = table({
      hands: { [A]: ['7H', '2S'], [B]: ['7C', '3S'] },
      top: '5H',
      settings: { stacking: false },
    });
    play(s, A, '7H');
    expect(play(s, B, '7C').ok).toBe(false);
    expect(draw(s, B).ok).toBe(true);
  });
});

describe('Jack cancels a penalty (variant)', () => {
  it('is off by default', () => {
    const s = table({ hands: { [A]: ['7H', '2S'], [B]: ['JC', '3S'] }, top: '5H' });
    play(s, A, '7H');
    expect(play(s, B, 'JC', { suit: 'spades' }).ok).toBe(false);
  });

  it('when on, cancels the draw without naming a suit', () => {
    const s = table({
      hands: { [A]: ['7H', '2S'], [B]: ['JC', '3S'], [C]: ['9C', '4D'] },
      top: '5H',
      settings: { jackCancels: true },
    });
    play(s, A, '7H');
    const res = play(s, B, 'JC', { suit: 'hearts' }); // suit is ignored
    expect(res.ok && res.events).toContainEqual({ type: 'cancelled', playerId: B });
    expect(s.pendingDraw).toBe(0);
    expect(s.commandedSuit).toBeNull();
    expect(canPlayCard(s, card('9C'))).toBe(true); // follows the Jack's own suit
    expect(canPlayCard(s, card('4D'))).toBe(false);
  });
});

describe('saying CHECK', () => {
  const twoCards = () =>
    table({
      hands: { [A]: ['9H', '3S'], [B]: ['5C', '4C', '8D'], [C]: ['6H', '9S', '2D'] },
      top: '5H',
    });

  it('is fine when said within the grace window', () => {
    const s = twoCards();
    play(s, A, '9H', {}, 1000);
    expect(s.callouts).toHaveLength(1);
    expect(act(s, { type: 'sayCheck', playerId: A }, 2000).ok).toBe(true);
    expect(s.callouts).toHaveLength(0);
  });

  it('cannot be said early, while you still hold two cards', () => {
    const s = twoCards();
    expect(act(s, { type: 'sayCheck', playerId: A }, 0).ok).toBe(false);
    play(s, A, '9H', {}, 0);
    expect(s.callouts).toHaveLength(1);
  });

  it('cannot be caught during the grace window (slow phones are safe)', () => {
    const s = twoCards();
    play(s, A, '9H', {}, 0);
    expect(act(s, { type: 'catch', playerId: B, targetId: A }, 1000).ok).toBe(false);
  });

  it('"Caught you!" after the grace window: 2 penalty cards', () => {
    const s = twoCards();
    play(s, A, '9H', {}, 0);
    tick(s, GRACE_MS);
    expect(act(s, { type: 'sayCheck', playerId: A }, GRACE_MS + 10).ok).toBe(false); // too late
    const res = act(s, { type: 'catch', playerId: C, targetId: A }, GRACE_MS + 100);
    expect(res.ok && res.events).toContainEqual({
      type: 'caught',
      by: C,
      playerId: A,
      kind: 'check',
      cards: 2,
    });
    expect(handOf(s, A)).toHaveLength(3);
  });

  it('applies the penalty automatically if nobody catches them', () => {
    const s = twoCards();
    play(s, A, '9H', {}, 0);
    tick(s, GRACE_MS);
    const events = tick(s, GRACE_MS + CATCH_MS);
    expect(events).toContainEqual({
      type: 'caught',
      by: null,
      playerId: A,
      kind: 'check',
      cards: 2,
    });
    expect(handOf(s, A)).toHaveLength(3);
  });

  it("you can't catch yourself", () => {
    const s = twoCards();
    play(s, A, '9H', {}, 0);
    tick(s, GRACE_MS);
    expect(act(s, { type: 'catch', playerId: A, targetId: A }, GRACE_MS).ok).toBe(false);
  });

  it('is not needed when the host switched the rule off', () => {
    const s = table({
      hands: { [A]: ['9H', '3S'], [B]: ['5C', '4C'] },
      top: '5H',
      settings: { checkPenalty: 0 },
    });
    play(s, A, '9H');
    expect(s.callouts).toHaveLength(0);
  });

  it('uses the penalty size the host chose', () => {
    const s = table({
      hands: { [A]: ['9H', '3S'], [B]: ['5C', '4C'] },
      top: '5H',
      settings: { checkPenalty: 4 },
    });
    play(s, A, '9H', {}, 0);
    tick(s, GRACE_MS);
    tick(s, GRACE_MS + CATCH_MS);
    expect(handOf(s, A)).toHaveLength(5);
  });
});

describe('saying GAME', () => {
  const lastCard = (settings: Partial<CheckSettings> = {}) =>
    table({ hands: { [A]: ['9H'], [B]: ['5C', '4C'], [C]: ['6H', '9S'] }, top: '5H', settings });

  it('cannot be said early, while you still hold your last card', () => {
    const s = lastCard();
    expect(act(s, { type: 'sayGame', playerId: A }, 0).ok).toBe(false);
  });

  it('said after the last card: you win', () => {
    const s = lastCard();
    play(s, A, '9H', {}, 0);
    const res = act(s, { type: 'sayGame', playerId: A }, 1000);
    expect(res.ok && res.events).toContainEqual({ type: 'matchOver', winnerId: A });
    expect(s.phase).toBe('match-over');
  });

  it('forgotten: the table waits, and saying it in the grace window still wins', () => {
    const s = lastCard();
    play(s, A, '9H', {}, 0);
    expect(s.phase).toBe('playing');
    expect(draw(s, B).ok).toBe(false); // table frozen
    expect(act(s, { type: 'sayGame', playerId: A }, 2000).ok).toBe(true);
    expect(s.winnerId).toBe(A);
  });

  it('missed: the finish does not count, 2 cards, and play moves on', () => {
    const s = lastCard();
    play(s, A, '9H', {}, 0);
    tick(s, GRACE_MS);
    act(s, { type: 'catch', playerId: B, targetId: A }, GRACE_MS + 10);
    expect(handOf(s, A)).toHaveLength(2);
    expect(s.winnerId).toBeNull();
    expect(turnOf(s)).toBe(B);
    expect(draw(s, B).ok).toBe(true); // table unfrozen
  });

  it('is automatic when the host switched the rule off', () => {
    const s = lastCard({ gamePenalty: 0 });
    play(s, A, '9H');
    expect(s.winnerId).toBe(A);
  });

  it('finishing on a special card still hits the next player (elimination)', () => {
    const s = table({
      hands: { [A]: ['7H'], [B]: ['5C', '4C'], [C]: ['6H', '9S'] },
      top: '5H',
      settings: { format: 'elimination' },
    });
    play(s, A, '7H', {}, 0);
    act(s, { type: 'sayGame', playerId: A }, 100);
    expect(s.players.find((p) => p.id === A)!.status).toBe('finished');
    expect(turnOf(s)).toBe(B);
    expect(s.pendingDraw).toBe(2);
  });

  it('a last Ace skips the next player once GAME is confirmed', () => {
    const s = table({
      hands: { [A]: ['AH'], [B]: ['5C', '4C'], [C]: ['6H', '9S'] },
      top: '5H',
      settings: { format: 'elimination' },
    });
    play(s, A, 'AH', {}, 0);
    act(s, { type: 'sayGame', playerId: A }, 1000);
    expect(turnOf(s)).toBe(C);
  });
});

describe('a last-card Ace', () => {
  it('cannot win with 2 players: the turn comes back, so you draw one', () => {
    const s = table({ hands: { [A]: ['AH'], [B]: ['5C', '4C'] }, top: '5H' });
    const res = play(s, A, 'AH');
    expect(res.ok && res.events).toContainEqual({ type: 'aceLast', playerId: A });
    expect(s.winnerId).toBeNull();
    expect(handOf(s, A)).toHaveLength(1);
    expect(turnOf(s)).toBe(B);
    expect(s.callouts).toHaveLength(0);
  });

  it('still wins with 3 or more players', () => {
    const s = table({ hands: { [A]: ['AH'], [B]: ['5C', '4C'], [C]: ['6H', '9S'] }, top: '5H' });
    play(s, A, 'AH', {}, 0);
    act(s, { type: 'sayGame', playerId: A }, 100);
    expect(s.winnerId).toBe(A);
  });

  it('counts only players still holding cards (elimination)', () => {
    const s = table({
      hands: { [A]: ['AH'], [B]: ['5C', '4C'], [C]: [] },
      top: '5H',
      settings: { format: 'elimination' },
    });
    s.players.find((p) => p.id === C)!.status = 'finished';
    play(s, A, 'AH');
    expect(s.players.find((p) => p.id === A)!.status).toBe('playing');
    expect(handOf(s, A)).toHaveLength(1);
  });
});

describe('the bank', () => {
  it('reshuffles the discard pile (keeping the top card) when it runs out', () => {
    const s = table({ hands: { [A]: ['3S', '4S'], [B]: ['5C', '4C'] }, top: '5H', bank: [] });
    s.discard = ['2H', '3H', '4H', '5H'].map(card);
    const res = draw(s, A);
    expect(res.ok && res.events).toContainEqual({ type: 'reshuffled' });
    expect(s.discard.map((c) => c.id)).toEqual(['5H']);
    expect(s.bank).toHaveLength(2);
  });

  it('draws what it can when no cards are left anywhere', () => {
    const s = table({ hands: { [A]: ['7H', '2S'], [B]: ['5C', '4C'] }, top: '5H', bank: [] });
    play(s, A, '7H');
    expect(draw(s, B).ok).toBe(true); // nothing to draw, but no crash
  });
});

describe('round formats', () => {
  it('single round: winner, then everyone else by fewest cards', () => {
    const s = table({ hands: { [A]: ['9H'], [B]: ['5C', '4C', '2D'], [C]: ['6H'] }, top: '5H' });
    play(s, A, '9H', {}, 0);
    act(s, { type: 'sayGame', playerId: A }, 100);
    expect(finishOrder(s)).toEqual([A, C, B]);
  });

  it('elimination: last one holding cards is out, until one champion is left', () => {
    const s = table({
      hands: { [A]: ['9H'], [B]: ['9S'], [C]: ['2C', '3D'] },
      top: '5H',
      settings: { format: 'elimination' },
    });
    play(s, A, '9H', {}, 0); // A finishes first
    act(s, { type: 'sayGame', playerId: A }, 100);
    play(s, B, '9S', {}, 0); // B finishes; C is left holding cards
    act(s, { type: 'sayGame', playerId: B }, 100);
    expect(s.players.find((p) => p.id === C)!.status).toBe('eliminated');
    expect(s.phase).toBe('round-over');

    expect(startNextRound(s)).toBe(true);
    expect(s.round).toBe(2);
    expect(handOf(s, C)).toHaveLength(0);
    expect(handOf(s, A)).toHaveLength(5);
    expect(totalCards(s)).toBe(54);

    // Round 2: whoever finishes first is champion.
    const first = s.players[s.turn]!;
    first.hand = [card('9C')];
    s.discard = [card('5C')];
    s.phase = 'playing';
    play(s, first.id, '9C', {}, 0);
    act(s, { type: 'sayGame', playerId: first.id }, 100);
    expect(s.phase).toBe('match-over');
    const runnerUp = first.id === A ? B : A;
    expect(finishOrder(s)).toEqual([first.id, runnerUp, C]);
  });
});

describe('what each player sees', () => {
  it("never includes other players' cards", () => {
    const s = table({ hands: { [A]: ['9H', '3S'], [B]: ['QC', 'KD'] }, top: '5H' });
    const view = viewFor(s, A);
    const json = JSON.stringify(view);
    expect(json).not.toContain('"QC"');
    expect(json).not.toContain('"KD"');
    expect(view.players.find((p) => p.id === B)!.cardCount).toBe(2);
    expect(view.hand.map((c) => c.id)).toEqual(['9H', '3S']);
    expect(JSON.stringify(view)).not.toContain('"2C"'); // the bank stays secret too
  });

  it('highlights playable cards only on your turn', () => {
    const s = table({ hands: { [A]: ['9H', '3S'], [B]: ['5C', '4H'] }, top: '5H' });
    expect(viewFor(s, A).playable).toEqual(['9H']);
    expect(viewFor(s, B).playable).toEqual([]);
  });
});

describe('settings', () => {
  it('cleans up anything a browser sends', () => {
    const s = sanitizeCheckSettings({
      handSize: 99,
      stackingStyle: 'rainbow',
      checkPenalty: -3,
      format: 'x',
    });
    expect(s.handSize).toBe(8);
    expect(s.stackingStyle).toBe('any');
    expect(s.checkPenalty).toBe(0);
    expect(s.format).toBe('single');
  });
});

describe('whole games played by bots', () => {
  /** Plays a game to the end with bots, checking that no card is ever lost or duplicated. */
  function playOut(seed: number, settings: Partial<CheckSettings>, players = [1, 2, 3, 4]) {
    const s = createCheckGame(players, { ...DEFAULT_CHECK_SETTINGS, ...settings }, seed);
    let now = 0;
    for (let step = 0; step < 5000 && s.phase !== 'match-over'; step++) {
      now += 500;
      tick(s, now);
      if (s.phase === 'round-over') startNextRound(s);
      for (const p of s.players) {
        const action = botAction(s, p.id);
        if (action) {
          const res = act(s, action, now);
          expect(res.ok, res.ok ? '' : res.reason).toBe(true);
          break;
        }
      }
      const all: Card[] = [...s.bank, ...s.discard, ...s.players.flatMap((p) => p.hand)];
      expect(all).toHaveLength(54);
      expect(new Set(all.map((c) => c.id)).size).toBe(54);
    }
    return s;
  }

  it('finishes single-round games with every rule combination', () => {
    const variants: Partial<CheckSettings>[] = [
      {},
      { stackingStyle: 'colour' },
      { stacking: false },
      { jackCancels: true },
      { handSize: 8, checkPenalty: 4, gamePenalty: 4 },
    ];
    for (const [i, variant] of variants.entries()) {
      for (let seed = 0; seed < 20; seed++) {
        const s = playOut(seed * 31 + i, variant);
        expect(s.phase).toBe('match-over');
        expect(finishOrder(s)).toHaveLength(4);
      }
    }
  });

  it('finishes elimination tournaments with 2 to 6 players', () => {
    for (let n = 2; n <= 6; n++) {
      for (let seed = 0; seed < 8; seed++) {
        const s = playOut(
          seed + n * 100,
          { format: 'elimination' },
          [...Array(n).keys()].map((i) => i + 1),
        );
        expect(s.phase).toBe('match-over');
        expect(new Set(finishOrder(s)).size).toBe(n);
      }
    }
  });
});
