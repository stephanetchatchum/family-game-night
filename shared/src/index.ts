/**
 * @fgn/shared — everything the client AND the server must agree on.
 *
 * Rule of thumb: if the browser and the server would both need the same constant,
 * type or rule, it lives here so the two can never drift apart. Game rules (Check Game,
 * the vote counter, Werewolf roles) will also live here in later phases, because they
 * are pure functions that are easy to unit-test.
 */
export * from './constants.js';
export * from './accounts.js';
export * from './protocol.js';
export * from './character.js';
export * from './games.js';
export * from './bots.js';
export * from './lobby.js';
export * from './lobbyRules.js';
export * from './voice.js';
export * from './scoring.js';
export * from './check/index.js';
export * from './cochon/index.js';
