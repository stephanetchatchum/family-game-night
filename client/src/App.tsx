/**
 * Top-level screen switcher.
 *
 *   #/            Landing: enter the family code
 *   #/join        Sign in, or create an account
 *   #/character   Customise your character (after sign-up, or from the lobby)
 *   #/lobby       The fire circle
 *
 * A tiny hash router is enough here and works on any static host. Screens that need
 * a signed-in cousin send you back to the start if you aren't.
 */
import { useCallback, useEffect, useState } from 'react';
import type { PublicUser } from '@fgn/shared';
import { api, getFamilyCode } from './api';
import { AuthPage } from './pages/AuthPage';
import { CharacterPage } from './pages/CharacterPage';
import { LandingPage } from './pages/LandingPage';
import { LobbyPage } from './pages/LobbyPage';

type Screen = 'landing' | 'join' | 'character' | 'lobby';

function screenFromHash(): Screen {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash.startsWith('join')) return 'join';
  if (hash.startsWith('character')) return 'character';
  if (hash.startsWith('lobby')) return 'lobby';
  return 'landing';
}

export function go(screen: Screen) {
  window.location.hash = screen === 'landing' ? '/' : `/${screen}`;
}

export function App() {
  const [screen, setScreen] = useState<Screen>(screenFromHash);
  /** undefined = still checking whether we're signed in. */
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);

  useEffect(() => {
    const onHash = () => setScreen(screenFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const [bootError, setBootError] = useState<string | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);

  // On first load: are we already signed in on this device?
  // (If the free server is asleep, this request waits while it wakes up.)
  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then((me) => !cancelled && setUser(me))
      .catch((error: Error) => !cancelled && setBootError(error.message));
    return () => {
      cancelled = true;
    };
  }, [bootAttempt]);

  const signedIn = useCallback((next: PublicUser, isNew: boolean) => {
    setUser(next);
    go(isNew ? 'character' : 'lobby');
  }, []);

  const signOut = useCallback(async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
    go('landing');
  }, []);

  if (user === undefined) {
    return (
      <BootScreen
        error={bootError}
        onRetry={() => {
          setBootError(null);
          setBootAttempt((n) => n + 1);
        }}
      />
    );
  }

  // Route guards: send people to the right place for their sign-in state.
  if ((screen === 'lobby' || screen === 'character') && !user) {
    return <Redirect to={getFamilyCode() ? 'join' : 'landing'} />;
  }
  if ((screen === 'landing' || screen === 'join') && user) {
    return <Redirect to="lobby" />;
  }
  if (screen === 'join' && !getFamilyCode()) {
    return <Redirect to="landing" />;
  }

  switch (screen) {
    case 'join':
      return <AuthPage onSignedIn={signedIn} onBack={() => go('landing')} />;
    case 'character':
      return (
        <CharacterPage
          user={user!}
          onSaved={(updated) => {
            setUser(updated);
            go('lobby');
          }}
        />
      );
    case 'lobby':
      return <LobbyPage user={user!} onSignOut={signOut} />;
    default:
      return <LandingPage onCodeAccepted={() => go('join')} />;
  }
}

/** Shown while we check the sign-in, which can take a while if the server is waking up. */
function BootScreen({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 2000); // don't flash a message on fast loads
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="boot" role="status" aria-live="polite">
      {error ? (
        <>
          <p>{error}</p>
          <button className="btn btn-primary" onClick={onRetry}>
            Try again
          </button>
        </>
      ) : (
        slow && (
          <p>
            <span className="boot-flame" aria-hidden="true">
              🔥
            </span>
            <br />
            Waking up the game room…
            <br />
            <small>This can take up to a minute on our free server.</small>
          </p>
        )
      )}
    </div>
  );
}

function Redirect({ to }: { to: Screen }) {
  useEffect(() => go(to), [to]);
  return null;
}
