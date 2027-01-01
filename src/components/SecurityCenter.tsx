import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';

interface SecurityStatus {
  enabled: boolean;
  role: string;
  method: string;
}
interface SetupResponse {
  challengeToken: string;
  authenticatorQrCode: string;
  authenticatorSecret: string;
}

export function SecurityCenter({ isSuperAdmin = false }: { isSuperAdmin?: boolean }) {
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [code, setCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [resetType, setResetType] = useState<'member' | 'admin'>('member');
  const [resetIdentifier, setResetIdentifier] = useState('');

  async function loadStatus() {
    try {
      const result = await apiFetch<SecurityStatus>('/api/auth/security/status');
      setStatus(result);
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Could not load security status.' });
    }
  }

  useEffect(() => { void loadStatus(); }, []);

  async function resetAuthenticator(event: React.FormEvent) {
    event.preventDefault();
    const identifier = resetIdentifier.trim();
    if (!identifier || !window.confirm('Reset this account’s authenticator? It will be required to enroll again at next sign-in.')) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiFetch<{ message: string }>('/api/admin/security/authenticator/reset', {
        method: 'POST',
        body: JSON.stringify({ accountType: resetType, identifier }),
      });
      setMessage({ type: 'ok', text: result.message });
      setResetIdentifier('');
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Authenticator reset failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function beginSetup() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiFetch<SetupResponse>('/api/auth/security/setup', { method: 'POST' });
      setSetup(result);
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Could not start setup.' });
      await loadStatus();
    } finally {
      setBusy(false);
    }
  }

  async function disableAuthenticator(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(disableCode) || !window.confirm('Disable authenticator? Withdrawals will remain blocked until you enable it again.')) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiFetch<{ message: string }>('/api/auth/security/disable', {
        method: 'POST',
        body: JSON.stringify({ code: disableCode }),
      });
      setMessage({ type: 'ok', text: result.message });
      setDisableCode('');
      if (status?.role !== 'member') {
        window.alert(result.message);
        window.location.reload();
        return;
      }
      await loadStatus();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Could not disable authenticator.' });
    } finally {
      setBusy(false);
    }
  }

  async function confirmSetup(event: React.FormEvent) {
    event.preventDefault();
    if (!setup || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiFetch<{ message: string }>('/api/auth/security/confirm', {
        method: 'POST',
        body: JSON.stringify({ challengeToken: setup.challengeToken, code }),
      });
      setMessage({ type: 'ok', text: result.message });
      setSetup(null);
      setCode('');
      await loadStatus();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="max-w-3xl space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-emerald-50 p-3 text-emerald-700"><span className="text-xl">🔐</span></div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B172A]">Account Security</h2>
            <p className="mt-1 text-sm text-slate-600">Link Google Authenticator or Microsoft Authenticator to protect this account with a time-based verification code.</p>
          </div>
        </div>
        <div className="mt-5 rounded-lg border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-800">Authenticator app</div>
              <div className="mt-1 text-xs text-slate-500">{status?.enabled ? 'A verification app is linked to this account.' : 'No authenticator app is linked yet.'}</div>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status?.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
              {status ? (status.enabled ? 'Enabled' : 'Not linked') : 'Checking…'}
            </span>
          </div>
          {!status?.enabled && !setup && (
            <button type="button" disabled={busy || !status} onClick={beginSetup} className="mt-4 rounded-lg bg-[#0B172A] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? 'Please wait…' : 'Set up authenticator'}
            </button>
          )}
          {status?.enabled && (
            <form onSubmit={disableAuthenticator} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-600">{status.role === 'member' ? 'To disable, verify a current code from your authenticator app. Withdrawals will be blocked until it is enabled again.' : 'To disable, verify a current code from your authenticator app. You will be signed out and must enroll a new authenticator at your next administrator sign-in.'}</p>
              <label className="block text-xs font-semibold text-slate-700">Current 6-digit code
                <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required value={disableCode} onChange={(event) => setDisableCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center text-lg tracking-[0.35em]" placeholder="000000" />
              </label>
              <button type="submit" disabled={busy || disableCode.length !== 6} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">{busy ? 'Please wait…' : 'Disable authenticator'}</button>
            </form>
          )}
          {status?.enabled && status.role !== 'member' && (
            <p className="mt-4 border-t border-slate-100 pt-4 text-xs text-amber-700">
              Administrator authenticator protection is mandatory and cannot be disabled from this screen. Contact the Company Master if an administrator authenticator reset is required.
            </p>
          )}
        </div>
      </div>

      {isSuperAdmin && (
        <div className="rounded-xl border border-amber-200 bg-white p-6">
          <h3 className="font-display text-base font-bold text-[#0B172A]">Administrator authenticator reset</h3>
          <p className="mt-1 text-sm text-slate-600">Super Admin can reset a member or administrator authenticator if the user loses access to their authenticator app. The account will be required to enroll again at next sign-in.</p>
          <form onSubmit={resetAuthenticator} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <select value={resetType} onChange={(event) => setResetType(event.target.value as 'member' | 'admin')} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm">
              <option value="member">Member</option>
              <option value="admin">Administrator</option>
            </select>
            <input value={resetIdentifier} onChange={(event) => setResetIdentifier(event.target.value)} required maxLength={160} placeholder={resetType === 'member' ? 'Member ID, member code, or email' : 'Admin ID or email'} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
            <button type="submit" disabled={busy || !resetIdentifier.trim()} className="rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Please wait…' : 'Reset authenticator'}</button>
          </form>
        </div>
      )}

      {message && <div role="status" className={`rounded-lg border p-3 text-sm ${message.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{message.text}</div>}

      {setup && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="font-display text-base font-bold text-[#0B172A]">Scan and verify</h3>
          <p className="mt-1 text-sm text-slate-600">Scan this QR code in Google Authenticator or Microsoft Authenticator, then enter the current 6-digit code to finish linking.</p>
          <div className="mt-4 flex flex-col items-center gap-3 rounded-lg bg-slate-50 p-4">
            <img src={setup.authenticatorQrCode} alt="Authenticator setup QR code" className="h-52 w-52 rounded bg-white p-2" />
            <div className="text-xs font-semibold text-slate-600">Manual setup key</div>
            <code className="break-all text-center text-sm font-bold tracking-wider text-slate-900">{setup.authenticatorSecret}</code>
          </div>
          <form onSubmit={confirmSetup} className="mt-4 space-y-3">
            <label className="block text-sm font-semibold text-slate-700">6-digit authenticator code
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 text-center text-xl tracking-[0.4em]" placeholder="000000" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy || code.length !== 6} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Verifying…' : 'Verify and link'}</button>
              <button type="button" disabled={busy} onClick={() => { setSetup(null); setCode(''); }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel setup</button>
            </div>
          </form>
          <p className="mt-3 text-xs text-amber-700">Keep the setup key private. Anyone with this key can generate codes for your account.</p>
        </div>
      )}
    </section>
  );
}
