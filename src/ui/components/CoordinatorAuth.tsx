import { useState, type FormEvent } from 'react';
import type { SessionStatus } from '../api';

interface CoordinatorAuthProps {
  session: SessionStatus;
  demoMode: boolean;
  onLogin: (username: string, passcode: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

/** Coordinator authentication bar guarding high-risk approvals and live Disrupt controls. */
export function CoordinatorAuth({ session, demoMode, onLogin, onLogout }: CoordinatorAuthProps) {
  const [username, setUsername] = useState(demoMode ? 'coordinator' : '');
  const [passcode, setPasscode] = useState(demoMode ? 'rahat-demo-2026' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onLogin(username, passcode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  if (session.authenticated) {
    return (
      <div className="auth-panel" aria-label="Coordinator session status">
        <span className="badge badge-ok">
          <span aria-hidden="true">✓</span>
          <span>Signed in: {session.username}</span>
        </span>
        <button type="button" className="btn-secondary" onClick={() => void onLogout()}>
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <div>
      <form
        className="auth-panel"
        onSubmit={(e) => void handleSubmit(e)}
        aria-label="Coordinator sign-in"
      >
        <div>
          <label htmlFor="coord-username" className="sr-only">
            Coordinator Username
          </label>
          <input
            id="coord-username"
            type="text"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
          />
        </div>
        <div>
          <label htmlFor="coord-passcode" className="sr-only">
            Coordinator Passcode
          </label>
          <input
            id="coord-passcode"
            type="password"
            placeholder="Passcode"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            required
            autoComplete="current-password"
          />
        </div>
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Signing in...' : 'Coordinator Sign-In'}
        </button>
      </form>
      {demoMode && (
        <p style={{ margin: '0.35rem 0 0', fontSize: '0.8rem', color: '#cbd5e1' }}>
          Demo credentials prefilled (<code>coordinator</code> / <code>rahat-demo-2026</code>).
        </p>
      )}
      {error && (
        <p role="alert" style={{ margin: '0.35rem 0 0', fontSize: '0.82rem', color: '#fecaca' }}>
          {error}
        </p>
      )}
    </div>
  );
}
