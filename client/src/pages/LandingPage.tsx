/**
 * Landing page: the first thing a cousin sees. They type the family code from the
 * WhatsApp group; the server checks it, then we move on to sign in / sign up.
 */
import { useState, type FormEvent } from 'react';
import { ApiRequestError, api, getFamilyCode, rememberFamilyCode } from '../api';
import { ART } from '../art/manifest';
import { Illustration } from '../art/Illustration';
import { NdopStrip } from '../components/NdopStrip';
import { useServerStatus, type ServerStatus } from '../useServerStatus';
import './landing.css';

const STATUS_TEXT: Record<ServerStatus, string> = {
  checking: 'Checking the game room…',
  waking: 'Waking up the game room… this can take up to a minute.',
  online: 'Game room is open',
  offline: "Can't reach the game room. Check your internet, then refresh.",
};

export function LandingPage({ onCodeAccepted }: { onCodeAccepted: () => void }) {
  const status = useServerStatus();
  const [code, setCode] = useState(() => getFamilyCode() ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) {
      setError('Type the family code from the WhatsApp group.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.checkFamilyCode(code);
      rememberFamilyCode(code);
      onCodeAccepted();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="landing">
      <Illustration
        art={ART.landingScene}
        slot="landingScene"
        className="landing-scene"
        placeholder={<LandingScenePlaceholder />}
      />

      <main className="landing-panel">
        <NdopStrip height={8} />
        <div className="landing-panel-body">
          <p className="greeting" lang="pcm">
            How na? Welcome for house!
          </p>
          <h1 className="landing-title">
            {ART.logo ? (
              <img src={ART.logo} alt="Big Mammy's Game Night" className="logo" />
            ) : (
              <>
                Big Mammy&apos;s
                <br />
                Game Night
              </>
            )}
          </h1>

          <form onSubmit={submit} className="landing-form" noValidate>
            <label htmlFor="family-code" className="field-label">
              Family code
            </label>
            <input
              id="family-code"
              className="code-input"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError(null);
              }}
              placeholder="From the WhatsApp group"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={error !== null}
              aria-describedby={error ? 'family-code-error' : undefined}
            />
            {error && (
              <p id="family-code-error" className="form-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-primary btn-big" disabled={busy}>
              {busy ? 'Checking…' : "Let's play"}
            </button>
          </form>

          <p className="landing-secondary">Family only. Ask in the WhatsApp group for the code.</p>

          <p className={`status-pill status-${status}`} role="status" aria-live="polite">
            <span className="status-dot" aria-hidden="true" />
            {STATUS_TEXT[status]}
          </p>
        </div>
      </main>
    </div>
  );
}

/** Plain stand-in for the landing illustration. */
function LandingScenePlaceholder() {
  return (
    <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
      <rect width="400" height="260" fill="#3a2a5a" />
      <circle cx="290" cy="210" r="50" fill="#e2793b" opacity="0.7" />
      <path d="M0 220 Q100 190 200 215 T400 205 V260 H0Z" fill="#2a1f40" />
      <g fill="#1f1833">
        <rect x="132" y="120" width="14" height="110" rx="5" />
        <ellipse cx="139" cy="122" rx="95" ry="26" />
        <ellipse cx="139" cy="102" rx="58" ry="20" />
      </g>
    </svg>
  );
}
