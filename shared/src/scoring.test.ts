import { describe, expect, it } from 'vitest';
import {
  POINTS,
  chasePoints,
  checkGamePoints,
  cochonGamePoints,
  seasonLabel,
  seasonOf,
  totalsByPlayer,
} from './scoring.js';

const total = (awards: ReturnType<typeof checkGamePoints>, userId: number) =>
  awards.filter((a) => a.userId === userId).reduce((sum, a) => sum + a.points, 0);

describe('checkGamePoints', () => {
  it('gives everyone participation points, including the last player', () => {
    const awards = checkGamePoints([1, 2, 3, 4, 5]);
    expect(total(awards, 5)).toBe(POINTS.played);
  });

  it('rewards 1st, 2nd and 3rd on top', () => {
    const awards = checkGamePoints([1, 2, 3, 4]);
    expect(total(awards, 1)).toBe(POINTS.played + POINTS.win);
    expect(total(awards, 2)).toBe(POINTS.played + POINTS.second);
    expect(total(awards, 3)).toBe(POINTS.played + POINTS.third);
    expect(total(awards, 4)).toBe(POINTS.played);
  });

  it('gives no place points in a 2-player game beyond the win', () => {
    const awards = checkGamePoints([1, 2]);
    expect(total(awards, 2)).toBe(POINTS.played);
  });

  it('gives the elimination champion a bonus', () => {
    const awards = checkGamePoints([7, 8], true);
    expect(total(awards, 7)).toBe(POINTS.played + POINTS.win + POINTS.championBonus);
    expect(awards.some((a) => a.reason === 'champion' && a.userId === 7)).toBe(true);
  });

  it('handles an empty game', () => {
    expect(checkGamePoints([])).toEqual([]);
  });
});

describe('cochonGamePoints', () => {
  it('everyone gets points; fewer syllables place higher; the Cochon Tapé is a brave sport', () => {
    const awards = cochonGamePoints(
      [
        { playerId: 1, place: 1 },
        { playerId: 2, place: 2 },
        { playerId: 3, place: 3 },
        { playerId: 4, place: 4 },
      ],
      4,
    );
    expect(total(awards, 1)).toBe(POINTS.played + POINTS.win);
    expect(total(awards, 2)).toBe(POINTS.played + POINTS.second);
    expect(total(awards, 3)).toBe(POINTS.played + POINTS.third);
    expect(total(awards, 4)).toBe(POINTS.played + POINTS.braveCochon);
  });

  it('ties share the place', () => {
    const awards = cochonGamePoints(
      [
        { playerId: 1, place: 1 },
        { playerId: 2, place: 1 },
        { playerId: 3, place: 3 },
      ],
      3,
    );
    expect(total(awards, 1)).toBe(total(awards, 2));
    expect(total(awards, 3)).toBe(POINTS.played + POINTS.braveCochon);
  });
});

describe('chasePoints', () => {
  it('+3 for reaching the tree, +1 per flap up to 3', () => {
    const awards = chasePoints(1, true, { 2: 5, 3: 1, 4: 0 });
    expect(totalsByPlayer(awards)).toEqual({
      1: POINTS.chaseSafe,
      2: POINTS.chaseFlapMax,
      3: 1,
    });
  });
  it('no tree bonus when time ran out', () => {
    expect(chasePoints(1, false, {})).toEqual([]);
  });
});

describe('seasons', () => {
  it('uses the UTC month', () => {
    expect(seasonOf(new Date('2026-11-30T23:30:00Z'))).toBe('2026-11');
    expect(seasonOf(new Date('2026-12-01T00:10:00Z'))).toBe('2026-12');
  });

  it('has a readable label', () => {
    expect(seasonLabel('2026-11')).toBe('November 2026');
  });
});
