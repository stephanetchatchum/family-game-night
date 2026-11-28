/** The app's screens, addressed by the part of the URL after "#/". */
export type Screen =
  'landing' | 'join' | 'character' | 'lobby' | 'leaderboard' | 'guide' | 'admin' | 'password';

export function screenFromHash(): Screen {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash.startsWith('join')) return 'join';
  if (hash.startsWith('character')) return 'character';
  if (hash.startsWith('lobby')) return 'lobby';
  if (hash.startsWith('leaderboard')) return 'leaderboard';
  if (hash.startsWith('guide')) return 'guide';
  if (hash.startsWith('admin')) return 'admin';
  if (hash.startsWith('password')) return 'password';
  return 'landing';
}

export function go(screen: Screen) {
  window.location.hash = screen === 'landing' ? '/' : `/${screen}`;
}
