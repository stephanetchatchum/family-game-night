/**
 * Tonight's points in the lobby: everyone's total from this game night (the last
 * 12 hours), across all games. Refreshes every minute and whenever a game ends.
 */
import { useEffect, useState } from 'react';
import type { LeaderboardRow } from '@fgn/shared';
import { api } from '../api';
import { go } from '../navigation';

const MEDALS = ['🥇', '🥈', '🥉'];

export function TonightBoard({ myId, refreshKey }: { myId: number; refreshKey: string }) {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .leaderboard('tonight')
        .then((b) => !cancelled && setRows(b.rows))
        .catch(() => undefined);
    // Points are saved a moment after a game ends: look again shortly after.
    const first = setTimeout(load, 1500);
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refreshKey]);

  if (!rows) return null;
  return (
    <div className="tonight-board">
      <p className="side-heading">🌙 Tonight’s points</p>
      {rows.length === 0 ? (
        <p className="setup-hint">No points yet tonight. The first game is waiting!</p>
      ) : (
        <ol>
          {rows.slice(0, 5).map((r) => (
            <li key={r.userId} className={r.userId === myId ? 'is-me' : ''}>
              <span>{MEDALS[r.rank - 1] ?? `${r.rank}.`}</span>
              <span className="tonight-name">{r.nickname}</span>
              <b>{r.points}</b>
            </li>
          ))}
        </ol>
      )}
      <button className="btn btn-ghost btn-small" onClick={() => go('leaderboard')}>
        Full leaderboard
      </button>
    </div>
  );
}
