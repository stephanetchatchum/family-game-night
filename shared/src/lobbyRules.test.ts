import { describe, expect, it } from 'vitest';
import { canManageLobby, canModerate, pickNextHost, type RulePlayer } from './lobbyRules.js';

const player = (userId: number, extra: Partial<RulePlayer> = {}): RulePlayer => ({
  userId,
  isAdmin: false,
  connected: true,
  joinedAt: userId * 1000,
  ...extra,
});

const host = player(1);
const cousin = player(2);
const otherCousin = player(3);
const admin = player(4, { isAdmin: true });
const otherAdmin = player(5, { isAdmin: true });

describe('canManageLobby', () => {
  it('lets the host and admins manage, not other cousins', () => {
    expect(canManageLobby(host, 1)).toBe(true);
    expect(canManageLobby(admin, 1)).toBe(true);
    expect(canManageLobby(cousin, 1)).toBe(false);
  });
});

describe('canModerate', () => {
  it('lets the host kick or mute a cousin', () => {
    expect(canModerate(host, cousin, 1)).toBe(true);
  });

  it('does not let a cousin moderate another cousin', () => {
    expect(canModerate(cousin, otherCousin, 1)).toBe(false);
  });

  it('protects admins from a non-admin host', () => {
    expect(canModerate(host, admin, 1)).toBe(false);
  });

  it('lets admins moderate anyone, including the host and other admins', () => {
    expect(canModerate(admin, host, 1)).toBe(true);
    expect(canModerate(admin, otherAdmin, 1)).toBe(true);
  });

  it('never lets you moderate yourself', () => {
    expect(canModerate(host, host, 1)).toBe(false);
    expect(canModerate(admin, admin, 1)).toBe(false);
  });
});

describe('pickNextHost', () => {
  it('prefers a connected admin', () => {
    expect(pickNextHost([host, cousin, admin], 1)).toBe(4);
  });

  it('otherwise picks whoever has been there longest', () => {
    expect(pickNextHost([host, otherCousin, cousin], 1)).toBe(2);
  });

  it('skips cousins whose connection has dropped', () => {
    expect(pickNextHost([host, player(2, { connected: false }), otherCousin], 1)).toBe(3);
  });

  it('returns null when nobody else is connected', () => {
    expect(pickNextHost([host], 1)).toBeNull();
  });
});
