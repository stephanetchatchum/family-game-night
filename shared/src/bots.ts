/**
 * Test bots: pretend cousins the host or an admin can add to the fire circle, so games
 * can be tried without waiting for everyone. The server plays their turns with simple,
 * fair moves (they only see their own cards). Bots never get leaderboard points.
 *
 * Bot ids are negative, so they can never clash with a real account.
 */

/** Cameroonian dishes and snacks: friendly, obviously-not-a-person names. */
export const BOT_NAMES = [
  'Ndolé',
  'Puff-Puff',
  'Plantain',
  'Koki',
  'Achu',
  'Eru',
  'Suya',
  'Bobolo',
  'Miondo',
  'Accra',
  'Kondre',
  'Okok',
  'Sanga',
  'Kwacoco',
  'Mbongo',
  'Folong',
  'Pépé Soup',
  'Beignet',
  'Corn Chaff',
  'Bili-Bili',
] as const;

export const isBotId = (userId: number) => userId < 0;

/** "🤖 Koki", "🤖 Koki 2"… */
export function botNickname(index: number): string {
  const base = BOT_NAMES[index % BOT_NAMES.length]!;
  const round = Math.floor(index / BOT_NAMES.length);
  return `🤖 ${base}${round > 0 ? ` ${round + 1}` : ''}`;
}

/** How long bots "think" before acting, so humans can follow (and win races). */
export const BOT_DELAY_MS = {
  check: 1100,
  pass: [900, 1800],
  hideWithFamily: [500, 1400],
  hideInRace: [450, 1700],
} as const;

export const botDelay = (range: readonly [number, number], random: () => number) =>
  range[0] + random() * (range[1] - range[0]);
