/**
 * Change my password. Required straight after an admin reset (temporary password),
 * and available any time from the lobby.
 */
import { useState, type FormEvent } from 'react';
import { PASSWORD_MIN_LENGTH, validatePassword, type PublicUser } from '@fgn/shared';
import { ApiRequestError, api } from '../api';
import { NdopStrip } from '../components/NdopStrip';
import { go } from '../navigation';
import './forms.css';

interface Props {
  user: PublicUser;
  onChanged: (user: PublicUser) => void;
}

export function PasswordPage({ user, onChanged }: Props) {
  const forced = user.mustChangePassword === true;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const check = validatePassword(next);
    if (!check.ok) return setError(check.reason);
    if (next !== confirm) return setError("The two new passwords don't match.");
    setBusy(true);
    try {
      onChanged(await api.changePassword(current, next));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="form-page">
      <div className="form-card">
        <NdopStrip height={8} />
        <div className="form-card-body">
          {!forced && (
            <button type="button" className="link-button" onClick={() => go('lobby')}>
              ← Back
            </button>
          )}
          <h1 className="form-title">{forced ? 'Choose a new password' : 'Change my password'}</h1>
          {forced && (
            <p className="field-hint">
              An admin gave you a temporary password. Pick your own now, so only you know it.
            </p>
          )}
          <form onSubmit={submit} className="form-stack" noValidate>
            <label className="field">
              <span className="field-label">
                {forced ? 'Temporary password' : 'Current password'}
              </span>
              <input
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoComplete="current-password"
              />
            </label>
            <label className="field">
              <span className="field-label">New password</span>
              <input
                type="password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                autoComplete="new-password"
              />
            </label>
            <label className="field">
              <span className="field-label">New password again</span>
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
              />
            </label>
            <div className="notice" role="note">
              <strong>Use a new password just for this site,</strong> at least {PASSWORD_MIN_LENGTH}{' '}
              characters. Changing it signs you out on your other devices.
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-primary btn-big" disabled={busy}>
              {busy ? 'Saving…' : 'Save my new password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
