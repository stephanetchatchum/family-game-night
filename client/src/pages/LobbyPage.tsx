/**
 * Lobby: the fire circle plus the game picker.
 * You (the signed-in cousin) arrive first, with your real character.
 * The OTHER cousins are still pretend: milestone 3 swaps them for the live lobby
 * room (real players, host controls, ready sync).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { nicknameKey, randomAppearance, type PublicUser } from '@fgn/shared';
import { go } from '../App';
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

interface Props {
  user: PublicUser;
  onSignOut: () => void;
}

export function LobbyPage({ user, onSignOut }: Props) {
  const [players, setPlayers] = useState<CirclePlayer[]>([]);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const [burst, setBurst] = useState(0);
  const [selectedGame, setSelectedGame] = useState('check');
  const me = players[0];

  // You arrive first; then pretend cousins (skipping anyone with your nickname).
  const arrived = useRef(0);
  const addPlayer = useCallback(() => {
    const count = arrived.current;
    let next: CirclePlayer | undefined;
    if (count === 0) {
      next = {
        id: `user-${user.id}`,
        nickname: user.nickname,
        appearance: user.appearance,
        ready: false,
      };
    } else {
      const pool = PRETEND_NAMES.map((_, i) => pretendPlayer(i)).filter(
        (p) => nicknameKey(p.nickname) !== nicknameKey(user.nickname),
      );
      next = pool[count - 1];
    }
    if (!next) return;
    arrived.current = count + 1;
    const player = next;
    setPlayers((list) => [...list, player]);
    setToast({
      key: Date.now(),
      text: count === 0 ? 'You arrived at the fire' : `${player.nickname} arrived at the fire`,
    });
  }, [user]);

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
        <b className="lobby-title">Big Mammy&apos;s Game Night</b>
        <span className="chip">Room · MANGO</span>
        {user.isAdmin && <span className="chip chip-admin">Admin</span>}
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

          <div className="lobby-account">
            <button className="btn btn-ghost btn-small" onClick={() => go('character')}>
              ✏️ Edit my character
            </button>
            <button className="btn btn-ghost btn-small" onClick={onSignOut}>
              Sign out
            </button>
          </div>

          <div className="preview-tools">
            <span>Preview only (pretend cousins):</span>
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
