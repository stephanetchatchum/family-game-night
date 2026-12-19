/**
 * Testing tools, shown only to the tester (Stephane): add test bots to the fire circle,
 * and jump straight into a practice Cochon Tapé chase. The server checks too, so nobody
 * else can use them even with a modified browser.
 */
import { useState } from 'react';
import { LOBBY_MAX_PLAYERS } from '@fgn/shared';

interface Props {
  botCount: number;
  playerCount: number;
  atTable: boolean;
  onAdd: (count: number) => void;
  onRemoveAll: () => void;
  onPractice: (role: 'runner' | 'chaser', bots: number, autoFlap: boolean) => void;
}

export function BotPanel({
  botCount,
  playerCount,
  atTable,
  onAdd,
  onRemoveAll,
  onPractice,
}: Props) {
  const room = LOBBY_MAX_PLAYERS - playerCount;
  const [role, setRole] = useState<'runner' | 'chaser'>('runner');
  const [bots, setBots] = useState(3);
  const [autoFlap, setAutoFlap] = useState(false);
  return (
    <details className="check-setup bot-panel">
      <summary>🧪 Testing tools (only you see this)</summary>

      <p className="setup-hint">
        <b>Test bots{botCount > 0 ? ` (${botCount})` : ''}:</b> always ready, play at your table,
        never get points. Room for {room} more.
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

      <p className="setup-hint">
        <b>Practice chase:</b> straight to the Cochon Tapé chase, you plus bots. No points.
      </p>
      <div className="setup-grid">
        <label>
          I play as
          <select value={role} onChange={(e) => setRole(e.target.value as 'runner' | 'chaser')}>
            <option value="runner">🐷 The runner</option>
            <option value="chaser">🍃 A chaser</option>
          </select>
        </label>
        <label>
          Bots
          <select value={bots} onChange={(e) => setBots(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="setup-check">
          <input
            type="checkbox"
            checked={autoFlap}
            onChange={(e) => setAutoFlap(e.target.checked)}
          />
          Auto-flap
        </label>
      </div>
      <button
        className="btn btn-primary"
        onClick={() => onPractice(role, bots, autoFlap)}
        disabled={atTable}
      >
        🏃 Start practice chase
      </button>
      {atTable && <p className="setup-hint">Leave your table first.</p>}
    </details>
  );
}
