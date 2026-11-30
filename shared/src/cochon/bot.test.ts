import { describe, expect, it } from 'vitest';
import { botNickname, isBotId } from '../bots.js';
import { card, seededRandom } from '../check/cards.js';
import { chaseBotDirection, cochonBotIntent } from './bot.js';
import { CHASE_MAP, createChase, setInput, stepChase } from './chase.js';
import {
  DEFAULT_COCHON_SETTINGS,
  cochonAct,
  cochonNextRound,
  cochonTick,
  createCochonGame,
} from './engine.js';

const rnd = () => seededRandom(3);

describe('bots', () => {
  it('have negative ids and friendly names', () => {
    expect(isBotId(-3)).toBe(true);
    expect(isBotId(3)).toBe(false);
    expect(botNickname(0)).toBe('🤖 Ndolé');
    expect(botNickname(20)).toBe('🤖 Ndolé 2');
  });

  it('pass the Joker or a lonely card, never the card just received', () => {
    const s = createCochonGame([-1, -2, -3], DEFAULT_COCHON_SETTINGS, rnd(), 0);
    const p = s.players[s.turn]!;
    p.hand = ['AH', 'AD', 'KS', 'QC', 'JKR'].map(card);
    p.justReceived = 'JKR';
    expect(cochonBotIntent(s, p.id)).toEqual({ kind: 'pass', cardId: 'KS' });
  });

  it('hide with a family, and join a race', () => {
    const s = createCochonGame([-1, -2, -3], DEFAULT_COCHON_SETTINGS, rnd(), 0);
    s.players[0]!.hand = ['AH', 'AD', 'AC', 'AS'].map(card);
    expect(cochonBotIntent(s, -1)).toEqual({ kind: 'hideWithFamily' });
    cochonAct(s, { type: 'hide', playerId: -1, at: 0, rtt: 0 }, rnd(), 0);
    expect(cochonBotIntent(s, -2)).toEqual({ kind: 'hideInRace' });
    expect(cochonBotIntent(s, -1)).toBeNull();
  });

  it('three bots can play a whole game on their own', () => {
    const random = seededRandom(9);
    const s = createCochonGame([-1, -2, -3], DEFAULT_COCHON_SETTINGS, random, 0);
    let now = 0;
    for (let i = 0; i < 20000 && s.phase !== 'game-over'; i++) {
      now += 100;
      for (const p of s.players) {
        const intent = cochonBotIntent(s, p.id);
        if (!intent) continue;
        cochonAct(
          s,
          intent.kind === 'pass'
            ? { type: 'pass', playerId: p.id, cardId: intent.cardId }
            : { type: 'hide', playerId: p.id, at: now + p.id * -10, rtt: 0 },
          random,
          now,
        );
      }
      cochonTick(s, random, now);
      if (s.phase === 'round-over') cochonNextRound(s, random, now);
    }
    expect(s.phase).toBe('game-over');
    expect(s.players.some((p) => p.syllables === 4)).toBe(true);
  });

  it('chase: runner heads for the hut, chasers head for the runner', () => {
    const c = createChase(-1, [-2], { headStartMs: 0, timeLimitMs: 60_000, targetHut: 4 }, 0);
    const random = seededRandom(1);
    let t = 0;
    for (let i = 0; i < 400 && !c.outcome; i++) {
      t += 50;
      setInput(c, -1, chaseBotDirection(c, -1, random));
      setInput(c, -2, chaseBotDirection(c, -2, random));
      stepChase(c, 50, t, random);
    }
    expect(c.outcome).toBe('safe');
    const hut = CHASE_MAP.huts[4]!;
    expect(Math.hypot(c.pos[-1]!.x - hut.x, c.pos[-1]!.y - hut.y)).toBeLessThan(6);
  });
});
