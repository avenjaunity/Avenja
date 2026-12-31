import { useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { MemberUser } from '../types.ts';

interface Props {
  challengeToken: string;
  email: string;
  qrCode?: string;
  secret?: string;
  onAuthenticated: (user: MemberUser, token: string) => void;
}
export function AuthenticatorChallenge({ challengeToken, email, qrCode, secret, onAuthenticated }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setup = Boolean(qrCode);
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{ token: string; user: MemberUser }>('/api/auth/verify-authenticator', {
        method: 'POST',
        body: JSON.stringify({ challengeToken, code }),
      });
      setAuthToken(result.token);
      onAuthenticated(result.user, result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authenticator verification failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
      <div className="mb-5">
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Mandatory account security</p>
        <h2 className="mt-2 text-2xl font-bold text-slate-900">{setup ? 'Set up your authenticator' : 'Verify your authenticator'}</h2>
        <p className="mt-2 text-sm text-slate-600">{setup ? 'Scan this QR code with Google Authenticator or Microsoft Authenticator, then enter the 6-digit code to activate two-step verification for your account.' : 'Enter the current 6-digit code from your authenticator app for ' + email + '.'}</p>
      </div>
      {setup && qrCode && <div className="mb-4 flex flex-col items-center rounded-xl bg-slate-50 p-4">
        <img src={qrCode} alt="Authenticator setup QR code" className="h-48 w-48" />
        <p className="mt-3 text-xs text-slate-500">Can’t scan? Enter this setup key manually:</p>
        <code className="mt-1 break-all text-center text-sm font-bold tracking-wider text-slate-800">{secret}</code>
      </div>}
      <form onSubmit={verify} className="space-y-4">
        <label className="block text-sm font-semibold text-slate-700">6-digit authenticator code
          <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 text-center text-2xl tracking-[0.4em] text-slate-900" placeholder="000000" />
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy || code.length !== 6} className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Verifying…' : setup ? 'Enable Authenticator & Continue' : 'Verify & Sign In'}</button>
      </form>
      <p className="mt-4 text-xs text-slate-500">Keep your authenticator app available for future sign-ins. If you lose access, contact support for identity verification.</p>
    </div>
  );
}
