/**
 * Lobby: the fire circle plus the game picker.
 * LAYOUT PREVIEW: uses pretend cousins who arrive one by one. Milestone 3 swaps the
 * pretend list for the live lobby room (real players, host controls, ready sync).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { randomAppearance } from '@fgn/shared';
import { Celebration } from '../components/Celebration';
import { FireCircle, type CirclePlayer } from '../components/FireCircle';
import './lobby.css';

const PRETEND_NAMES = [
  'Stephane',
  'Precious',
  'Andin',
  'Nkeng',
  'Bih',
  'Ebai',
  'Mbah',
  'Ayuk',
  'Ngozi',
  'Tabe',
  'Fon',
  'Enow',
  'Manka',
  'Achu',
  'Lum',
  'Ewane',
  'Neba',
  'Ndip',
  'Tata',
  'Sirri',
];

function hash(text: string): number {
  let h = 7;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
}

function pretendPlayer(index: number): CirclePlayer {
  const nickname = PRETEND_NAMES[index % PRETEND_NAMES.length]!;
  return {
    id: `p${index}`,
    nickname,
    appearance: randomAppearance(hash(nickname)),
    ready: index % 3 === 1,
    speaking: index === 1,
  };
}

const GAMES = [
  { id: 'check', name: 'Check Game', detail: '2–6 per table', available: true, icon: '🃏' },
  { id: 'hide', name: 'Hide and Seek', detail: 'Coming soon', available: false, icon: '🙈' },
  { id: 'werewolf', name: 'Werewolf', detail: 'Coming soon', available: false, icon: '🌙' },
];

export function LobbyPage({ onLeave }: { onLeave: () => void }) {
  const [players, setPlayers] = useState<CirclePlayer[]>([]);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const [burst, setBurst] = useState(0);
  const [selectedGame, setSelectedGame] = useState('check');
  const me = players[0];

  const nextIndex = useRef(0);
  const addPlayer = useCallback(() => {
    const index = nextIndex.current;
    if (index >= PRETEND_NAMES.length) return;
    nextIndex.current = index + 1;
    const next = pretendPlayer(index);
    setPlayers((list) => [...list, next]);
    setToast({ key: Date.now(), text: `${next.nickname} arrived at the fire` });
  }, []);

  // Pretend cousins arrive one by one when the lobby opens.
  useEffect(() => {
    const timers = [0, 900, 1800, 2700, 3600, 4500].map((ms) => setTimeout(addPlayer, ms));
    return () => timers.forEach(clearTimeout);
  }, [addPlayer]);

  const toggleReady = () => {
    if (!me) return;
    const nowReady = !me.ready;
    setPlayers((list) =>
      list.map((p, i) =>
        i === 0
          ? { ...p, ready: nowReady, celebrateKey: nowReady ? Date.now() : p.celebrateKey }
          : p,
      ),
    );
    if (nowReady) setBurst((b) => b + 1);
  };

  const celebrateAll = () => {
    const key = Date.now();
    setPlayers((list) => list.map((p) => ({ ...p, celebrateKey: key })));
    setBurst((b) => b + 1);
  };

  const readyCount = players.filter((p) => p.ready).length;

  return (
    <div className="lobby">
      <header className="lobby-bar">
        <button className="btn btn-ghost btn-small" onClick={onLeave} aria-label="Back to start">
          ←
        </button>
        <b className="lobby-title">Big Mammy&apos;s Game Night</b>
        <span className="chip">Room · MANGO</span>
        <button
          className="btn btn-ghost btn-small lobby-mic"
          aria-label="Microphone on. Tap to mute."
        >
          <span aria-hidden="true">🎙</span>
          <span className="lobby-mic-text" aria-hidden="true">
            {' '}
            Mic on
          </span>
        </button>
      </header>

      <div className="lobby-main">
        <section className="lobby-stage" aria-label="Who is at the fire tonight">
          <FireCircle players={players} />
          <Celebration burstKey={burst} />
          {toast && (
            <div key={toast.key} className="join-toast" role="status">
              {toast.text}
            </div>
          )}
        </section>

        <aside className="lobby-side">
          <p className="side-heading">
            Tonight: {players.length} here · {readyCount} ready
          </p>
          <div className="game-list" role="radiogroup" aria-label="Pick a game">
            {GAMES.map((game) => (
              <button
                key={game.id}
                role="radio"
                aria-checked={selectedGame === game.id}
                className={`game-card${selectedGame === game.id ? ' is-selected' : ''}`}
                disabled={!game.available}
                onClick={() => setSelectedGame(game.id)}
              >
                <span className="game-icon" aria-hidden="true">
                  {game.icon}
                </span>
                <span>
                  <b>{game.name}</b>
                  <small>{game.detail}</small>
                </span>
              </button>
            ))}
          </div>
          <button
            className={`btn btn-big ${me?.ready ? 'btn-secondary' : 'btn-primary'}`}
            onClick={toggleReady}
          >
            {me?.ready ? "I'm ready ✓" : "I'm ready"}
          </button>

          <div className="preview-tools">
            <span>Preview only:</span>
            <button className="btn btn-ghost btn-small" onClick={addPlayer}>
              + Cousin arrives
            </button>
            <button className="btn btn-ghost btn-small" onClick={celebrateAll}>
              Celebrate
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
