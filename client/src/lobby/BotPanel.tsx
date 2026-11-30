/**
 * Host / admin tool: add test bots to the fire circle, to try games without waiting
 * for everyone. Bots are always ready, sit at tables like anyone else, and the server
 * plays their turns. They never get leaderboard points.
 */
import { LOBBY_MAX_PLAYERS } from '@fgn/shared';

interface Props {
  botCount: number;
  playerCount: number;
  onAdd: (count: number) => void;
  onRemoveAll: () => void;
}

export function BotPanel({ botCount, playerCount, onAdd, onRemoveAll }: Props) {
  const room = LOBBY_MAX_PLAYERS - playerCount;
  return (
    <details className="check-setup bot-panel">
      <summary>🤖 Test bots{botCount > 0 ? ` (${botCount})` : ''}</summary>
      <p className="setup-hint">
        Bots are always ready, play at your table, and never get points. Room for {room} more.
      </p>
      <div className="bot-buttons">
        {[1, 3, 5].map((n) => (
          <button
            key={n}
            className="btn btn-ghost btn-small"
            onClick={() => onAdd(n)}
            disabled={room <= 0}
          >
            + {n}
          </button>
        ))}
        <button
          className="btn btn-ghost btn-small"
          onClick={() => onAdd(room)}
          disabled={room <= 0}
        >
          Fill up
        </button>
        {botCount > 0 && (
          <button className="btn btn-ghost btn-small btn-danger" onClick={onRemoveAll}>
            Remove all
          </button>
        )}
      </div>
    </details>
  );
}
