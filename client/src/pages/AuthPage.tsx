/**
 * Sign in, or create an account. Comes after the family code has been accepted.
 *
 * Accounts are just nickname + password (no email). If a cousin forgets their
 * password, an admin resets it (admin tools come in milestone 6).
 */
import { useState, type FormEvent } from 'react';
import {
  PASSWORD_MIN_LENGTH,
  validateNickname,
  validatePassword,
  type PublicUser,
} from '@fgn/shared';
import { ApiRequestError, api, getFamilyCode } from '../api';
import { NdopStrip } from '../components/NdopStrip';
import './forms.css';

type Mode = 'new' | 'returning';

interface Props {
  onSignedIn: (user: PublicUser, isNew: boolean) => void;
  onBack: () => void;
}

export function AuthPage({ onSignedIn, onBack }: Props) {
  const [mode, setMode] = useState<Mode>('new');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  /** Shown only after the server says the nickname is reserved for an admin. */
  const [needsAdminCode, setNeedsAdminCode] = useState(false);
  const [adminCode, setAdminCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNeedsAdminCode(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const familyCode = getFamilyCode() ?? '';

    if (mode === 'new') {
      // Check on the phone first for instant feedback; the server checks again.
      const nameCheck = validateNickname(nickname);
      if (!nameCheck.ok) return setError(nameCheck.reason);
      const passCheck = validatePassword(password);
      if (!passCheck.ok) return setError(passCheck.reason);
      if (password !== confirm) return setError("The two passwords don't match.");
    } else if (!nickname.trim() || !password) {
      return setError('Enter your nickname and password.');
    }

    setBusy(true);
    try {
      if (mode === 'new') {
        const user = await api.signup({
          familyCode,
          nickname,
          password,
          ...(needsAdminCode ? { adminCode } : {}),
        });
        onSignedIn(user, true);
      } else {
        const user = await api.login({ familyCode, nickname, password });
        onSignedIn(user, false);
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === 'nickname_reserved' && !needsAdminCode) {
          setNeedsAdminCode(true);
          setError(
            "That nickname is reserved for an admin. If that's you, enter the admin setup code. Otherwise, pick another nickname.",
          );
        } else if (err.code === 'wrong_family_code') {
          setError('The family code has changed. Go back and enter the new one.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Something went wrong. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form-page">
      <div className="form-card">
        <NdopStrip height={8} />
        <div className="form-card-body">
          <button type="button" className="link-button" onClick={onBack}>
            ← Back
          </button>

          <div className="mode-switch" role="tablist" aria-label="New or returning">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'new'}
              className={mode === 'new' ? 'is-active' : ''}
              onClick={() => switchMode('new')}
            >
              I&apos;m new
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'returning'}
              className={mode === 'returning' ? 'is-active' : ''}
              onClick={() => switchMode('returning')}
            >
              I&apos;ve been here before
            </button>
          </div>

          <h1 className="form-title">
            {mode === 'new' ? 'Create your player' : 'Welcome back, cousin'}
          </h1>

          <form onSubmit={submit} className="form-stack" noValidate>
            <label className="field">
              <span className="field-label">Nickname</span>
              <input
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (needsAdminCode) {
                    // A different nickname may not be reserved: hide the admin box again.
                    setNeedsAdminCode(false);
                    setAdminCode('');
                    setError(null);
                  }
                }}
                autoComplete="username"
                autoCapitalize="words"
                spellCheck={false}
                maxLength={20}
                placeholder={mode === 'new' ? 'What should the family call you?' : ''}
              />
              {mode === 'new' && (
                <small className="field-hint">Others will see this name. 2–20 characters.</small>
              )}
            </label>

            <label className="field">
              <span className="field-label">Password</span>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'new' ? 'new-password' : 'current-password'}
              />
            </label>

            {mode === 'new' && (
              <label className="field">
                <span className="field-label">Type the password again</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                />
              </label>
            )}

            <label className="checkbox">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
              Show password
            </label>

            {mode === 'new' && (
              <div className="notice" role="note">
                <strong>Use a new password just for this site.</strong> Don&apos;t reuse the one
                from your email, WhatsApp, Instagram or bank. At least {PASSWORD_MIN_LENGTH}{' '}
                characters, and something you&apos;ll remember.
              </div>
            )}

            {needsAdminCode && (
              <label className="field">
                <span className="field-label">Admin setup code</span>
                <input
                  type="password"
                  value={adminCode}
                  onChange={(e) => setAdminCode(e.target.value)}
                  autoComplete="off"
                />
              </label>
            )}

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="btn btn-primary btn-big" disabled={busy}>
              {busy ? 'One moment…' : mode === 'new' ? 'Create my player' : 'Sign in'}
            </button>
          </form>

          {mode === 'returning' && (
            <p className="field-hint center">
              Forgot your password? Ask Stephane, Precious or Andin to reset it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
