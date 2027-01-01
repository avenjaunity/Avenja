import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { AdminUser, MemberUser } from '../types.ts';
import { AuthenticatorChallenge } from './AuthenticatorChallenge.tsx';
import { AdminAuthenticatorChallenge } from './AdminAuthenticatorChallenge.tsx';

interface MemberLoginPanelProps {
  supportEmail: string;
  onAuthenticated: (user: MemberUser, token: string) => void;
  onAdminAuthenticated: (admin: AdminUser) => void;
  onRegister: () => void;
}

export function MemberLoginPanel({ supportEmail, onAuthenticated, onAdminAuthenticated, onRegister }: MemberLoginPanelProps) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsRequired, setTermsRequired] = useState(false);
  const [challenge, setChallenge] = useState<{ token: string; qrCode?: string; secret?: string } | null>(null);
  const [adminChallenge, setAdminChallenge] = useState<{ token: string; qrCode?: string; secret?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        token?: string;
        user?: MemberUser;
        admin?: AdminUser;
        requiresAuthenticator?: boolean;
        requiresAuthenticatorSetup?: boolean;
        requiresAdminAuthenticator?: boolean;
        challengeToken?: string;
        authenticatorQrCode?: string;
        authenticatorSecret?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginId.trim(), password, acceptedTerms }),
      });
      if (res.requiresAdminAuthenticator) {
        if (!res.challengeToken) throw new Error('Administrator security challenge is missing. Please sign in again.');
        setAdminChallenge({ token: res.challengeToken, qrCode: res.authenticatorQrCode, secret: res.authenticatorSecret });
        return;
      }
      if (res.requiresAuthenticator || res.requiresAuthenticatorSetup) {
        if (!res.challengeToken) throw new Error('Authenticator challenge is missing. Please try again.');
        setChallenge({ token: res.challengeToken, qrCode: res.authenticatorQrCode, secret: res.authenticatorSecret });
        return;
      }
      if (!res.token) throw new Error('Sign in response did not include a session token.');
      setAuthToken(res.token);
      if (res.admin) {
        onAdminAuthenticated(res.admin);
      } else if (res.user) {
        onAuthenticated(res.user, res.token);
      } else {
        setAuthToken(null);
        throw new Error('Sign in response was incomplete. Please try again.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('accept the Terms & Conditions')) {
        setTermsRequired(true);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Sign in failed.');
      }
    } finally {
      setBusy(false);
    }
  }

  if (adminChallenge) return <AdminAuthenticatorChallenge challengeToken={adminChallenge.token} email={loginId.trim()} qrCode={adminChallenge.qrCode} secret={adminChallenge.secret} onAuthenticated={(admin, token) => { setAuthToken(token); onAdminAuthenticated(admin); }} />;
  if (challenge) return <AuthenticatorChallenge challengeToken={challenge.token} email={loginId.trim()} qrCode={challenge.qrCode} secret={challenge.secret} onAuthenticated={onAuthenticated} />;

  return (
    <div className="mx-auto w-full max-w-xl rounded-2xl border border-white/10 bg-[#0B172A] p-6 shadow-2xl sm:p-8">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E0BF6A]">Member Access</p>
        <h2 className="mt-2 font-display text-2xl font-bold text-white">Sign in to Avenja</h2>
        <p className="mt-2 text-sm text-slate-400">Enter the registered email and password for your member account.</p>
      </div>

      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="member-login-id" className="mb-2 block text-sm font-semibold text-slate-200">Login ID / Registered Email</label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="member-login-id"
              type="email"
              autoComplete="username"
              required
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="Enter your registered email"
              className="w-full rounded-lg border border-white/15 bg-[#07101F] py-3 pl-10 pr-4 text-sm text-white outline-none placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor="member-login-password" className="mb-2 block text-sm font-semibold text-slate-200">Password</label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="member-login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-lg border border-white/15 bg-[#07101F] py-3 pl-10 pr-12 text-sm text-white outline-none placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          {termsRequired && <label className="flex cursor-pointer items-center gap-2 text-slate-300">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
              required
            />
            I accept the <span className="font-semibold text-emerald-400">Terms &amp; Conditions</span>
          </label>}
          <a
            href={supportEmail ? `mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent('Avenja member password assistance')}` : '#contact'}
            className="font-semibold text-[#E0BF6A] hover:text-white"
          >
            Forgot Password?
          </a>
        </div>

        {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}

        <button
          type="submit"
          disabled={busy || (termsRequired && !acceptedTerms)}
          className="w-full rounded-lg bg-emerald-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Signing In…' : 'Sign In'}
        </button>
      </form>

      <div className="mt-6 border-t border-white/10 pt-5 text-center text-sm text-slate-400">
        Don&apos;t have an account?{' '}
        <button type="button" onClick={onRegister} className="font-bold text-emerald-400 hover:text-white">Create Account</button>
      </div>
    </div>
  );
}
