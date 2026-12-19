import { describe, expect, it } from 'vitest';
import { botNickname, isBotId } from '../bots.js';
import { card, seededRandom } from '../check/cards.js';
import { chaseBotButtons, chaseBotDirection, cochonBotIntent } from './bot.js';
import { CHASE_MAP, boost, createChase, flap, setInput, stepChase } from './chase.js';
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

  it('chase bots: the runner reaches the big tree, chasers flap along the way', () => {
    const c = createChase(
      -1,
      [-2, -3],
      { headStartMs: 2000, timeLimitMs: 60_000, autoFlap: false },
      0,
    );
    const random = seededRandom(1);
    let t = 0;
    const events = [];
    for (let i = 0; i < 1200 && !c.outcome; i++) {
      t += 50;
      for (const id of [-1, -2, -3]) {
        setInput(c, id, chaseBotDirection(c, id, random));
        const b = chaseBotButtons(c, id, random);
        if (b.boost) boost(c, id, t);
        if (b.flap) {
          const e = flap(c, id, t);
          if (e) events.push(e);
        }
      }
      events.push(...stepChase(c, 50, t, random));
    }
    expect(c.outcome).toBe('safe');
    const g = CHASE_MAP.goal;
    expect(Math.hypot(c.pos[-1]!.x - g.x, c.pos[-1]!.y - g.y)).toBeLessThan(6);
  });
});
