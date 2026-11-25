/**
 * Top-level screen switcher. A tiny hash router (#/lobby) is enough for now and
 * works on any static host without server config.
 */
import { useEffect, useState } from 'react';
import { LandingPage } from './pages/LandingPage';
import { LobbyPage } from './pages/LobbyPage';

type Screen = 'landing' | 'lobby';

function screenFromHash(): Screen {
  return window.location.hash.startsWith('#/lobby') ? 'lobby' : 'landing';
}

export function App() {
  const [screen, setScreen] = useState<Screen>(screenFromHash);

  useEffect(() => {
    const onHash = () => setScreen(screenFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (target: Screen) => {
    window.location.hash = target === 'lobby' ? '#/lobby' : '';
  };

  return screen === 'lobby' ? (
    <LobbyPage onLeave={() => go('landing')} />
  ) : (
    <LandingPage onEnter={() => go('lobby')} />
  );
}
