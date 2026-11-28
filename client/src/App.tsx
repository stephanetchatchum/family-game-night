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
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import type { PublicUser } from '@fgn/shared';
import { api, getFamilyCode } from './api';
import { AuthPage } from './pages/AuthPage';
import { LandingPage } from './pages/LandingPage';
import { go, screenFromHash, type Screen } from './navigation';

// Loaded only after sign-in, so the first screen stays small on slow phone data.
// (The lobby brings the realtime library, the biggest part of the code.)
const CharacterPage = lazy(() =>
  import('./pages/CharacterPage').then((m) => ({ default: m.CharacterPage })),
);
const LobbyPage = lazy(() => import('./pages/LobbyPage').then((m) => ({ default: m.LobbyPage })));
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
);
const GuidePage = lazy(() => import('./pages/GuidePage').then((m) => ({ default: m.GuidePage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const PasswordPage = lazy(() =>
  import('./pages/PasswordPage').then((m) => ({ default: m.PasswordPage })),
);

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
  const signedInOnly: Screen[] = [
    'lobby',
    'character',
    'leaderboard',
    'guide',
    'admin',
    'password',
  ];
  if (signedInOnly.includes(screen) && !user) {
    return <Redirect to={getFamilyCode() ? 'join' : 'landing'} />;
  }
  if ((screen === 'landing' || screen === 'join') && user) {
    return <Redirect to="lobby" />;
  }
  // After an admin reset, choosing a new password comes before anything else.
  if (user?.mustChangePassword && screen !== 'password') {
    return <Redirect to="password" />;
  }
  if (screen === 'admin' && user && !user.isAdmin) {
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
        <Suspense fallback={<BootScreen error={null} onRetry={() => undefined} />}>
          <CharacterPage
            user={user!}
            onSaved={(updated) => {
              setUser(updated);
              go('lobby');
            }}
          />
        </Suspense>
      );
    case 'leaderboard':
      return (
        <Suspense fallback={<BootScreen error={null} onRetry={() => undefined} />}>
          <LeaderboardPage user={user!} />
        </Suspense>
      );
    case 'admin':
      return (
        <Suspense fallback={<BootScreen error={null} onRetry={() => undefined} />}>
          <AdminPage />
        </Suspense>
      );
    case 'password':
      return (
        <Suspense fallback={<BootScreen error={null} onRetry={() => undefined} />}>
          <PasswordPage
            user={user!}
            onChanged={(updated) => {
              setUser(updated);
              go('lobby');
            }}
          />
        </Suspense>
      );
    case 'guide':
      return (
        <Suspense fallback={<BootScreen error={null} onRetry={() => undefined} />}>
          <GuidePage />
        </Suspense>
      );
    case 'lobby':
      return (
        <Suspense fallback={<BootScreen error={null} onRetry={() => undefined} />}>
          <LobbyPage user={user!} onSignOut={signOut} />
        </Suspense>
      );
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
