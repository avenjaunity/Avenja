import { useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { AdminUser } from '../types.ts';

interface Props {
  challengeToken: string;
  email: string;
  qrCode?: string;
  secret?: string;
  onAuthenticated: (admin: AdminUser, token: string) => void;
}

export function AdminAuthenticatorChallenge({ challengeToken, email, qrCode, secret, onAuthenticated }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\\d{6}$/.test(code)) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiFetch<{ token: string; admin: AdminUser }>('/api/auth/verify-admin-authenticator', {
        method: 'POST',
        body: JSON.stringify({ challengeToken, code }),
      });
      setAuthToken(result.token);
      onAuthenticated(result.admin, result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authenticator verification failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-[#07101F] p-5">
      <section className="mx-auto mt-10 max-w-lg rounded-xl bg-white p-6">
        <h2 className="text-xl font-bold text-slate-900">Administrator Security Verification</h2>
        <p className="mt-2 text-sm text-slate-600">{qrCode ? 'Scan this QR in Google Authenticator or Microsoft Authenticator, then verify the first code.' : 'Enter the current code from your linked authenticator app.'}</p>
        <p className="mt-2 text-xs text-slate-500">{email}</p>
        {qrCode && <div className="mt-4 flex flex-col items-center gap-2"><img src={qrCode} alt="Authenticator enrollment QR" className="h-52 w-52 bg-white p-2"/><span className="text-xs font-semibold text-slate-600">Manual setup key</span><code className="break-all text-center text-sm">{secret}</code></div>}
        {error && <p role="alert" className="mt-4 rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={verify} className="mt-5 space-y-3">
          <label className="block text-sm font-semibold text-slate-700">6-digit code<input autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\\D/g, '').slice(0,6))} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-center text-xl tracking-[0.4em]" required/></label>
          <button type="submit" disabled={busy || code.length !== 6} className="w-full rounded-lg bg-[#0B172A] p-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Verifying…' : 'Verify and continue'}</button>
        </form>
        {qrCode && <p className="mt-3 text-xs text-amber-700">Keep the setup key private. Existing linked authenticators are never overwritten.</p>}
      </section>
    </main>
  );
}
