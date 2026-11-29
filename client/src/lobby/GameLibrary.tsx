/**
 * The game library in the lobby: category filters, then one card per game.
 * Everything comes from the game manifests in @fgn/shared.
 */
import { useState } from 'react';
import {
  GAMES,
  GAME_CATEGORIES,
  GAME_STATUS_LABEL,
  isSelectable,
  playerRange,
  type GameCategory,
} from '@fgn/shared';
import './gameLibrary.css';

interface Props {
  selectedGame: string | undefined;
  /** Host or admin: may pick the game. */
  canPick: boolean;
  onPick: (gameId: string) => void;
}

export function GameLibrary({ selectedGame, canPick, onPick }: Props) {
  const [filter, setFilter] = useState<GameCategory | 'all'>('all');
  const shown = GAMES.filter((g) => filter === 'all' || g.category === filter);

  return (
    <div className="game-library">
      <div className="category-chips" role="tablist" aria-label="Game categories">
        {[
          { id: 'all' as const, name: 'All games', short: 'All', icon: '✨' },
          ...GAME_CATEGORIES,
        ].map((c) => (
          <button
            key={c.id}
            title={c.name}
            role="tab"
            aria-selected={filter === c.id}
            className={`category-chip${filter === c.id ? ' is-active' : ''}`}
            onClick={() => setFilter(c.id)}
          >
            <span aria-hidden="true">{c.icon}</span> {c.short}
          </button>
        ))}
      </div>

      <div className="game-list" role="radiogroup" aria-label="Game">
        {shown.length === 0 && <p className="field-hint">No games here yet.</p>}
        {shown.map((game) => {
          const selected = selectedGame === game.id;
          return (
            <button
              key={game.id}
              role="radio"
              aria-checked={selected}
              className={`game-card${selected ? ' is-selected' : ''} status-${game.status}`}
              disabled={!isSelectable(game) || !canPick}
              onClick={() => onPick(game.id)}
            >
              <span className="game-icon" aria-hidden="true">
                {game.icon}
              </span>
              <span className="game-body">
                <span className="game-title">
                  <b>{game.name}</b>
                  <span className={`game-status status-${game.status}`}>
                    {GAME_STATUS_LABEL[game.status]}
                  </span>
                </span>
                <span className="game-desc">{game.description}</span>
                <small>
                  👥 {playerRange(game)} · ⏱ {game.duration}
                </small>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
