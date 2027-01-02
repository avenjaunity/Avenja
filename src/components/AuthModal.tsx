import { useEffect, useRef, useState } from 'react';
import { X, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { AdminUser, MemberUser, PackageItem } from '../types.ts';
import { Logo } from './Logo.tsx';
import { AuthenticatorChallenge } from './AuthenticatorChallenge.tsx';
import { AdminAuthenticatorChallenge } from './AdminAuthenticatorChallenge.tsx';
import { TurnstileWidget } from './TurnstileWidget.tsx';

export type AuthMode = 'login' | 'register' | 'admin';

interface AuthModalProps {
  open: boolean;
  initialMode: AuthMode;
  initialReferralCode?: string;
  packages: PackageItem[];
  adminSetupRequired: boolean;
  supportEmail: string;
  onClose: () => void;
  onMemberAuthenticated: (user: MemberUser, token: string, openBuyFlow?: boolean) => void;
  onAdminAuthenticated: (admin: AdminUser, token: string) => void;
}

export function AuthModal({
  open,
  initialMode,
  initialReferralCode = '',
  packages,
  adminSetupRequired,
  supportEmail,
  onClose,
  onMemberAuthenticated,
  onAdminAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [showAdminConfirmPass, setShowAdminConfirmPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<{ token: string; email: string; qrCode?: string; secret?: string; openBuyFlow: boolean } | null>(null);
  const [adminChallenge, setAdminChallenge] = useState<{ token: string; email: string; qrCode?: string; secret?: string } | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsRequired, setTermsRequired] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileTokenRef = useRef('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const handleTurnstileVerify = (token: string) => {
    turnstileTokenRef.current = token;
    setTurnstileToken(token);
  };

  // Registration state
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralNumber, setReferralNumber] = useState(initialReferralCode);
  const [packageId, setPackageId] = useState(
    packages.find((p) => p.amount === 100)?.id || packages[0]?.id || 'pkg_gold'
  );
  const [sponsorLookup, setSponsorLookup] = useState<{ found: boolean; sponsorName?: string; sponsorIdCode?: string } | null>(null);

  // Login / Admin state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [adminName, setAdminName] = useState('Super Administrator');
  const [adminConfirm, setAdminConfirm] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    turnstileTokenRef.current = '';
    setTurnstileToken('');
    setTurnstileResetKey((key) => key + 1);
  }, [initialMode, open]);

  useEffect(() => {
    if (initialReferralCode) {
      setReferralNumber(initialReferralCode.toUpperCase());
    }
  }, [initialReferralCode]);

  useEffect(() => {
    const code = referralNumber.trim().toUpperCase();
    if (!open || mode !== 'register' || code.length < 4) {
      setSponsorLookup(null);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ found: boolean; sponsorName?: string; sponsorIdCode?: string }>(`/api/public/sponsor/${encodeURIComponent(code)}`)
        .then((res) => setSponsorLookup(res))
        .catch(() => setSponsorLookup(null));
    }, 300);
    return () => clearTimeout(timer);
  }, [referralNumber, mode, open]);

  if (!open) return null;

  async function handleMemberLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const verifiedToken = turnstileTokenRef.current;
    if (!verifiedToken) { setError('Please complete the human verification.'); return; }
    setBusy(true);
    try {
      const res = await apiFetch<{ token?: string; user?: MemberUser; admin?: AdminUser; requiresAuthenticator?: boolean; requiresAuthenticatorSetup?: boolean; requiresAdminAuthenticator?: boolean; challengeToken?: string; authenticatorQrCode?: string; authenticatorSecret?: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword, acceptedTerms, turnstileToken: verifiedToken }),
      });
      if (!res.token) throw new Error('The server returned an invalid sign-in response.');
      setAuthToken(res.token);
      if (res.admin) {
        onAdminAuthenticated(res.admin, res.token);
      } else if (res.user) {
        onMemberAuthenticated(res.user, res.token, false);
      } else {
        setAuthToken(null);
        throw new Error('The server returned an invalid sign-in response.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('accept the Terms & Conditions')) setTermsRequired(true);
      else setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
      turnstileTokenRef.current = '';
      setTurnstileToken('');
      setTurnstileResetKey((key) => key + 1);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!acceptedTerms) {
      setError('Please accept the Terms & Conditions to create your account.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    const verifiedToken = turnstileTokenRef.current;
    if (!verifiedToken) { setError('Please complete the human verification.'); return; }
    setBusy(true);
    try {
      const res = await apiFetch<{ token?: string; user: MemberUser; requiresAuthenticatorSetup?: boolean; challengeToken?: string; authenticatorQrCode?: string; authenticatorSecret?: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          mobile,
          email,
          password,
          confirmPassword,
          acceptedTerms,
          referralNumber,
          packageId,
          turnstileToken: verifiedToken,
        }),
      });
      if (!res.token) throw new Error('Account created but sign-in could not be completed. Please sign in again.');
      setAuthToken(res.token);
      onMemberAuthenticated(res.user, res.token, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
      setTurnstileToken('');
      setTurnstileResetKey((key) => key + 1);
    }
  }

  async function handleAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const verifiedToken = turnstileTokenRef.current;
    if (!verifiedToken) { setError('Please complete the human verification.'); return; }
    setBusy(true);
    try {
      if (adminSetupRequired) {
        if (loginPassword !== adminConfirm) {
          setError('Passwords do not match.');
          setBusy(false);
          return;
        }
        const res = await apiFetch<{ requiresAdminAuthenticator?: boolean; challengeToken?: string; authenticatorQrCode?: string; authenticatorSecret?: string }>('/api/admin/setup', {
          method: 'POST',
          body: JSON.stringify({
            fullName: adminName,
            email: loginEmail,
            password: loginPassword,
            confirmPassword: adminConfirm,
            turnstileToken: verifiedToken,
          }),
        });
        if (!res.requiresAdminAuthenticator || !res.challengeToken) throw new Error('Administrator authenticator setup could not be started.');
        setAdminChallenge({ token: res.challengeToken, email: loginEmail, qrCode: res.authenticatorQrCode, secret: res.authenticatorSecret });
      } else {
        const res = await apiFetch<{ token?: string; admin?: AdminUser; requiresAdminAuthenticator?: boolean; challengeToken?: string; authenticatorQrCode?: string; authenticatorSecret?: string }>('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({ email: loginEmail, password: loginPassword, turnstileToken: verifiedToken }),
        });
        if (!res.token || !res.admin) throw new Error('Administrator sign-in response is incomplete.');
        setAuthToken(res.token);
        onAdminAuthenticated(res.admin, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setBusy(false);
      setTurnstileToken('');
      setTurnstileResetKey((key) => key + 1);
    }
  }

  if (challenge) return <AuthenticatorChallenge challengeToken={challenge.token} email={challenge.email} qrCode={challenge.qrCode} secret={challenge.secret} onAuthenticated={(user, token) => onMemberAuthenticated(user, token, challenge.openBuyFlow)} />;
  if (adminChallenge) return <AdminAuthenticatorChallenge challengeToken={adminChallenge.token} email={adminChallenge.email} qrCode={adminChallenge.qrCode} secret={adminChallenge.secret} onAuthenticated={onAdminAuthenticated} />;

  return (
    <main className="min-h-screen w-full bg-[#07101F] px-0 py-0">
      <div className="min-h-screen w-full overflow-hidden border-0 bg-white shadow-none">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-[#07101F] px-6 py-4">
          <Logo tone="light" compact />
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to website"
            className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
            <span>Back to website</span>
          </button>
        </div>

        <div className="p-6">
          {error && (
            <div role="alert" aria-live="polite" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
              {error}
            </div>
          )}
          {mode !== 'register' && (
            <div className="mt-4 flex min-h-[65px] justify-center" aria-label="Human verification">
              <TurnstileWidget key={turnstileResetKey} onVerify={handleTurnstileVerify} />
            </div>
          )}

          {/* Interactive mode switcher */}
          {mode === 'login' && (
            <form onSubmit={handleMemberLogin} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0B172A]">Sign in to your account</h2>
                <p className="mt-1 text-sm text-slate-500">Access your IDs, monthly ROI ledger, genealogy tree, and wallets.</p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Email Address</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="member@example.com"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Password</label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label="Toggle password visibility"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              {termsRequired && <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" required checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} /> I accept the Terms &amp; Conditions</label>}
              <div className="flex justify-end">
                <a
                  href={supportEmail ? `mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent('Avenja member password reset request')}` : '#contact'}
                  className="text-xs font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-900"
                >
                  Forgot Password? Contact Support
                </a>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#0B172A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#11223D] disabled:opacity-60"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0B172A]">Create Member Account</h2>
                <p className="mt-1 text-sm text-slate-500">Receive your unique Member ID, referral link, and primary position.</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Mobile Number</label>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="+1 555 234 5678"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
                  <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                  <button type="button" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">{showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Confirm Password</label>
                  <div className="relative">
                    <input
                      type={showConfirmPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                    />
                    <button type="button" onClick={() => setShowConfirmPass((v) => !v)} aria-label={showConfirmPass ? "Hide confirm password" : "Show confirm password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">{showConfirmPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Referral Number (Optional for Root)</label>
                  <input
                    type="text"
                    value={referralNumber}
                    onChange={(e) => setReferralNumber(e.target.value.toUpperCase())}
                    placeholder="AVJ100001 or AVJ100001-01"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                  {sponsorLookup && (
                    <p className={`mt-1 text-xs ${sponsorLookup.found ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {sponsorLookup.found
                        ? `Sponsor: ${sponsorLookup.sponsorName} (${sponsorLookup.sponsorIdCode})`
                        : 'Sponsor code not found'}
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Initial Package</label>
                  <select
                    value={packageId}
                    onChange={(e) => setPackageId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  >
                    {packages.filter((p) => p.active).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — ${p.amount.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" required checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} className="mt-0.5" /> I have read and accept the Terms &amp; Conditions.</label>
              <p className="text-xs text-slate-500">
                Your position activates after you submit your BEP20 payment hash and an administrator verifies the transfer.
              </p>
              <div className="flex min-h-[65px] justify-center pt-1" aria-label="Human verification">
                <TurnstileWidget key={turnstileResetKey} onVerify={handleTurnstileVerify} />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
              >
                {busy ? 'Creating Account...' : 'Create Account'}
              </button>
            </form>
          )}

          {mode === 'admin' && (
            <form onSubmit={handleAdminSubmit} className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-lg bg-[#0B172A] p-2 text-[#E0BF6A]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[#0B172A]">
                    {adminSetupRequired ? 'Initialize Super Admin' : 'Super Admin Sign In'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {adminSetupRequired
                      ? 'First-run setup: claim the administrator account. This setup locks permanently once created.'
                      : 'Sign in to verify BEP20 payments, run monthly ROI, and manage AVENJAUNITY rules.'}
                  </p>
                </div>
              </div>
              {adminSetupRequired && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Administrator Name</label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Admin Email</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="avenjaunity@gmail.com"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {adminSetupRequired ? 'Choose Strong Password (min. 10 chars)' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={adminSetupRequired ? 10 : 1}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-11 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide admin password' : 'Show admin password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              {adminSetupRequired && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Confirm Password</label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={adminConfirm}
                    onChange={(e) => setAdminConfirm(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#0B172A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#11223D] disabled:opacity-60"
              >
                {busy ? 'Authenticating...' : adminSetupRequired ? 'Claim Super Admin Account' : 'Enter Admin Panel'}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
