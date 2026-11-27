/**
 * The family leaderboard: this month and all time, with fun monthly titles.
 */
import { useEffect, useState } from 'react';
import { TITLES, seasonLabel, type LeaderboardResponse, type PublicUser } from '@fgn/shared';
import { ApiRequestError, api } from '../api';
import { Character } from '../components/Character';
import { go } from '../navigation';
import './leaderboard.css';

const MEDALS = ['🥇', '🥈', '🥉'];
const titleById = new Map(TITLES.map((t) => [t.id, t]));

export function LeaderboardPage({ user }: { user: PublicUser }) {
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .leaderboard(scope)
      .then((result) => {
        if (cancelled) return;
        setBoard(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiRequestError ? err.message : 'Could not load.');
      });
    return () => {
      cancelled = true;
    };
  }, [scope, reloadKey]);

  const rows = board?.scope === scope ? board.rows : null;

  return (
    <div className="board-page">
      <header className="board-header">
        <button className="btn btn-ghost btn-small" onClick={() => go('lobby')}>
          ← Fire circle
        </button>
        <h1>Leaderboard</h1>
      </header>

      <div className="mode-switch" role="tablist" aria-label="Which board">
        <button
          role="tab"
          aria-selected={scope === 'month'}
          className={scope === 'month' ? 'is-active' : ''}
          onClick={() => setScope('month')}
        >
          {board ? seasonLabel(board.season) : 'This month'}
        </button>
        <button
          role="tab"
          aria-selected={scope === 'all'}
          className={scope === 'all' ? 'is-active' : ''}
          onClick={() => setScope('all')}
        >
          All time
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!rows && !error && <p className="board-note">Loading…</p>}

      {rows && rows.length === 0 && (
        <div className="board-empty">
          <p>
            {scope === 'month'
              ? 'No games yet this month. Play a round of Check Game to get on the board!'
              : 'No games played yet.'}
          </p>
          {import.meta.env.DEV && (
            <button
              className="btn btn-ghost btn-small"
              onClick={() => void api.demoGames().then(() => setReloadKey((k) => k + 1))}
            >
              Add demo games (development only)
            </button>
          )}
        </div>
      )}

      {rows && rows.length > 0 && (
        <ol className="board-list">
          {rows.map((row) => (
            <li key={row.userId} className={row.userId === user.id ? 'is-me' : ''}>
              <span className="board-rank" aria-label={`Rank ${row.rank}`}>
                {MEDALS[row.rank - 1] ?? row.rank}
              </span>
              <Character appearance={row.appearance} height={48} />
              <span className="board-name">
                <b>
                  {row.nickname}
                  {row.userId === user.id && ' (you)'}
                </b>
                <small>
                  {row.gamesPlayed} game{row.gamesPlayed === 1 ? '' : 's'}
                </small>
                {scope === 'month' && row.titles.length > 0 && (
                  <span className="board-titles">
                    {row.titles.map((id) => {
                      const title = titleById.get(id);
                      return title ? (
                        <span key={id} className="badge badge-title" title={title.description}>
                          {title.icon} {title.label}
                        </span>
                      ) : null;
                    })}
                  </span>
                )}
              </span>
              <span className="board-points">
                <b>{row.points}</b>
                <small>pts</small>
              </span>
            </li>
          ))}
        </ol>
      )}

      <section className="board-help">
        <h2>How points work</h2>
        <p>
          Everyone who plays a game to the end gets points, so just joining in counts. Winners and
          runners-up get a bit more. The monthly board starts fresh each month; all-time keeps
          everything.
        </p>
        <ul>
          {TITLES.map((t) => (
            <li key={t.id}>
              {t.icon} <b>{t.label}</b>: {t.description.toLowerCase()}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
