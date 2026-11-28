/**
 * Admin page (Stephane, Precious, Andin): reset a cousin's password, start the
 * monthly leaderboard from zero, change the family code, and see recent admin actions.
 * The server checks admin rights on every request; this page is just the buttons.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AdminLogEntry, AdminUser, ChatReport } from '@fgn/shared';
import { ApiRequestError, api, rememberFamilyCode } from '../api';
import { go } from '../navigation';
import './leaderboard.css';
import './admin.css';

const message = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : 'Something went wrong. Try again.';

function timeAgo(iso: string | null): string {
  if (!iso) return 'never';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 2) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export function AdminPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [log, setLog] = useState<AdminLogEntry[]>([]);
  const [reports, setReports] = useState<ChatReport[]>([]);
  const [code, setCode] = useState('');
  const [newCode, setNewCode] = useState('');
  const [filter, setFilter] = useState('');
  const [reset, setReset] = useState<{ nickname: string; password: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Bump to reload the lists after an action. */
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.admin.users(), api.admin.log(), api.admin.familyCode(), api.admin.reports()])
      .then(([u, l, c, r]) => {
        setReports(r);
        if (cancelled) return;
        setUsers(u);
        setLog(l);
        setCode(c);
      })
      .catch((err: unknown) => !cancelled && setError(message(err)));
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const resetPassword = async (user: AdminUser) => {
    if (
      !window.confirm(
        `Give ${user.nickname} a new temporary password? Their current one stops working.`,
      )
    )
      return;
    try {
      const { temporaryPassword } = await api.admin.resetPassword(user.id);
      setReset({ nickname: user.nickname, password: temporaryPassword });
      refresh();
    } catch (err) {
      setError(message(err));
    }
  };

  const resetMonth = async () => {
    if (!window.confirm("Start this month's leaderboard from zero? All-time points are kept."))
      return;
    try {
      const { cleared } = await api.admin.resetMonth();
      setNotice(`This month's board is empty again (${cleared} awards cleared).`);
      refresh();
    } catch (err) {
      setError(message(err));
    }
  };

  const changeCode = async () => {
    if (
      !window.confirm(
        `Change the family code to "${newCode.trim()}"? Share the new one in the WhatsApp group.`,
      )
    )
      return;
    try {
      const saved = await api.admin.changeFamilyCode(newCode);
      rememberFamilyCode(saved); // so this phone keeps working too
      setCode(saved);
      setNewCode('');
      setNotice('Family code changed. Cousins already signed in stay signed in.');
      refresh();
    } catch (err) {
      setError(message(err));
    }
  };

  const visible = users.filter((u) =>
    u.nickname.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  return (
    <div className="board-page admin-page">
      <header className="board-header">
        <button className="btn btn-ghost btn-small" onClick={() => go('lobby')}>
          ← Fire circle
        </button>
        <h1>Admin</h1>
      </header>

      {error && (
        <p className="form-error" role="alert" onClick={() => setError(null)}>
          {error}
        </p>
      )}
      {notice && (
        <p className="admin-notice" role="status" onClick={() => setNotice(null)}>
          {notice}
        </p>
      )}

      {reset && (
        <section className="admin-card admin-reset" role="alert">
          <h2>New password for {reset.nickname}</h2>
          <p className="admin-password">{reset.password}</p>
          <p>
            Send it to {reset.nickname} <b>privately</b> on WhatsApp (not in the group).
            They&apos;ll pick their own password when they sign in. You won&apos;t see this again.
          </p>
          <div className="admin-row">
            <button
              className="btn btn-primary btn-small"
              onClick={() => void navigator.clipboard?.writeText(reset.password)}
            >
              Copy
            </button>
            <button className="btn btn-ghost btn-small" onClick={() => setReset(null)}>
              Done
            </button>
          </div>
        </section>
      )}

      {reports.length > 0 && (
        <section className="admin-card admin-reset">
          <h2>Reported chat messages ({reports.length})</h2>
          <ul className="admin-log">
            {reports.map((rep) => (
              <li key={rep.id}>
                <b>{rep.reported ?? 'Someone'}</b> wrote: “{rep.text}”
                <br />
                <small>
                  Reported by {rep.reporter ?? 'someone'} · {timeAgo(rep.createdAt)}
                </small>{' '}
                <button
                  className="btn btn-ghost btn-tiny"
                  onClick={() =>
                    void api.admin
                      .resolveReport(rep.id)
                      .then(refresh)
                      .catch((err: unknown) => setError(message(err)))
                  }
                >
                  Done
                </button>
              </li>
            ))}
          </ul>
          <p className="board-note">
            Talk to them kindly, mute them in the lobby, or remove them if it keeps happening (one
            reminder, then removal, as in the group rules).
          </p>
        </section>
      )}

      <section className="admin-card">
        <h2>Cousins ({users.length})</h2>
        <input
          className="admin-input"
          placeholder="Find a cousin"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Find a cousin"
        />
        <ul className="admin-users">
          {visible.map((u) => (
            <li key={u.id}>
              <span className="who-name">
                {u.nickname}
                {u.isAdmin && <span className="badge"> Admin</span>}
                {u.mustChangePassword && <span className="badge"> Temporary password</span>}
              </span>
              <small>Last seen {timeAgo(u.lastSeenAt)}</small>
              <button className="btn btn-ghost btn-tiny" onClick={() => void resetPassword(u)}>
                Reset password
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="admin-card">
        <h2>Family code</h2>
        <p>
          Current code: <b className="admin-code">{code || '…'}</b>
        </p>
        <div className="admin-row">
          <input
            className="admin-input"
            placeholder="New family code"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            autoCapitalize="characters"
            spellCheck={false}
            aria-label="New family code"
          />
          <button
            className="btn btn-primary btn-small"
            disabled={newCode.trim().length < 6}
            onClick={() => void changeCode()}
          >
            Change
          </button>
        </div>
        <p className="board-note">
          Needed only to sign up or sign in. Change it if it leaks outside the family.
        </p>
      </section>

      <section className="admin-card">
        <h2>Leaderboard</h2>
        <p className="board-note">
          Each month starts fresh by itself. Use this only to restart the current month (for example
          after a test night). All-time points are kept.
        </p>
        <button className="btn btn-ghost btn-small" onClick={() => void resetMonth()}>
          Start this month from zero
        </button>
      </section>

      <section className="admin-card">
        <h2>Recent admin actions</h2>
        {log.length === 0 ? (
          <p className="board-note">Nothing yet.</p>
        ) : (
          <ul className="admin-log">
            {log.map((e) => (
              <li key={e.id}>
                <b>{e.admin ?? 'Someone'}</b> {e.action}
                {e.detail && <> ({e.detail})</>} · <small>{timeAgo(e.createdAt)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
