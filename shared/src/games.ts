/**
 * The game library: one small manifest per game.
 *
 * Adding a game = adding a manifest here (and a room on the server). The lobby's
 * picker, the leaderboard's per-game tabs and the server's "can the host pick this?"
 * check all read this list, so nothing else needs rewriting.
 */

export type GameCategory = 'cards' | 'board' | 'party' | 'action';

export const GAME_CATEGORIES: readonly {
  id: GameCategory;
  name: string;
  /** For small buttons. */
  short: string;
  icon: string;
}[] = [
  { id: 'cards', name: 'Card games', short: 'Cards', icon: '🃏' },
  { id: 'board', name: 'Board games', short: 'Board', icon: '🎲' },
  { id: 'party', name: 'Party & social', short: 'Party', icon: '🎭' },
  { id: 'action', name: 'Action & 3D', short: 'Action', icon: '🏃' },
];

/** playable: ready for family night. testing: works, rough edges. soon: not built yet. */
export type GameStatus = 'playable' | 'testing' | 'soon';

export const GAME_STATUS_LABEL: Record<GameStatus, string> = {
  playable: 'Playable',
  testing: 'In testing',
  soon: 'Coming soon',
};

export interface GameManifest {
  id: string;
  name: string;
  category: GameCategory;
  /** Per table. */
  minPlayers: number;
  maxPlayers: number;
  /** One or two short sentences for the game card. */
  description: string;
  /** Rough length, e.g. "10–20 min". */
  duration: string;
  status: GameStatus;
  /** Placeholder emoji until the real art arrives. */
  icon: string;
  /** A tip about using voice while playing. */
  voiceTip: string;
}

export const GAMES: readonly GameManifest[] = [
  {
    id: 'check',
    name: 'Check Game',
    category: 'cards',
    minPlayers: 2,
    maxPlayers: 6,
    description: 'Match the top card, stack 7s and Jokers, and don’t forget to say CHECK!',
    duration: '10–20 min',
    status: 'playable',
    icon: '🃏',
    voiceTip: 'Shout CHECK out loud too, it’s more fun.',
  },
  {
    id: 'cochon',
    name: 'Cochon Tapé',
    category: 'cards',
    minPlayers: 3,
    maxPlayers: 8,
    description:
      'Pass cards until someone has a family, then HIDE! The last to hide gets a syllable.',
    duration: '15–25 min',
    status: 'testing',
    icon: '🐷',
    voiceTip: 'Keep voice on for the chase at the end!',
  },
  {
    id: 'ludo',
    name: 'Ludo',
    category: 'board',
    minPlayers: 2,
    maxPlayers: 4,
    description: 'Roll, race your pieces home, and send your cousins back to the start.',
    duration: '20–40 min',
    status: 'soon',
    icon: '🎲',
    voiceTip: 'Trash talk allowed (kindly).',
  },
  {
    id: 'werewolf',
    name: 'Werewolf',
    category: 'party',
    minPlayers: 6,
    maxPlayers: 16,
    description: 'The village sleeps, the wolves wake. Talk, vote, and find them.',
    duration: '20–40 min',
    status: 'soon',
    icon: '🌙',
    voiceTip: 'Voice is the whole game here.',
  },
  {
    id: 'hide',
    name: 'Hide and Seek',
    category: 'action',
    minPlayers: 3,
    maxPlayers: 12,
    description: 'Hide in the 3D village before the seeker opens their eyes.',
    duration: '10–20 min',
    status: 'soon',
    icon: '🙈',
    voiceTip: 'Seekers can hear you… whisper!',
  },
];

export const DEFAULT_GAME_ID = 'check';

export const gameById = (id: string) => GAMES.find((g) => g.id === id);

/** The host can pick it in the lobby (built, even if still in testing). */
export const isSelectable = (game: GameManifest) => game.status !== 'soon';

export const playerRange = (game: GameManifest) =>
  game.minPlayers === game.maxPlayers
    ? `${game.minPlayers} players`
    : `${game.minPlayers}–${game.maxPlayers} players`;
