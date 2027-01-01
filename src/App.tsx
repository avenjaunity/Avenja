import { useCallback, useEffect, useState } from 'react';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api.ts';
import type { AdminUser, MemberUser, PublicBootstrap } from './types.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthModal, type AuthMode } from './components/AuthModal.tsx';
import { UserDashboard } from './components/UserDashboard.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';

type View = 'home' | 'dashboard' | 'admin';
type CookieChoice = 'accepted' | 'rejected';

function CookieConsent() {
  const [choice, setChoice] = useState<CookieChoice | null>(() => {
    try {
      const saved = window.localStorage.getItem('avenja_cookie_consent');
      return saved === 'accepted' || saved === 'rejected' ? saved : null;
    } catch {
      return null;
    }
  });

  function saveChoice(next: CookieChoice) {
    try {
      window.localStorage.setItem('avenja_cookie_consent', next);
    } catch {
      // Keep the selection for this page view if storage is unavailable.
    }
    setChoice(next);
  }

  if (choice) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[100] border-t border-white/10 bg-[#07101F]/95 px-4 py-5 text-white shadow-[0_-12px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="text-base font-semibold">Your Privacy Matters</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">
            AVENJAUNITY uses essential cookies to keep the website secure and maintain your login session.
            You can accept or reject optional cookies. Essential cookies remain active so the website can work properly.
            Read our privacy policy for more information.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => saveChoice('rejected')}
            className="rounded-lg border border-slate-500 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Reject Optional
          </button>
          <button
            type="button"
            onClick={() => saveChoice('accepted')}
            className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-300"
          >
            Accept All
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <>
      <AppContent />
      <CookieConsent />
    </>
  );
}

function AppContent() {
  const [bootstrap, setBootstrap] = useState<PublicBootstrap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>('home');

  const [memberUser, setMemberUser] = useState<MemberUser | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [masterAdminToken, setMasterAdminToken] = useState<string | null>(null);
  const [dashboardSection, setDashboardSection] = useState<'dashboard' | 'buy-new-id'>('dashboard');

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [initialRefCode, setInitialRefCode] = useState('');

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await apiFetch<PublicBootstrap>('/api/public/bootstrap');
      setBootstrap(res);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to AVENJAUNITY server.');
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
    let active = true;
    apiFetch<{ role: 'member' | 'super_admin' | 'finance_admin' | 'support_admin'; user?: MemberUser; admin?: AdminUser }>('/api/auth/me')
      .then((session) => {
        if (!active) return;
        if (session.user) { setMemberUser(session.user); setView('dashboard'); setAuthOpen(false); }
        else if (session.admin) { setAdminUser(session.admin); setView('admin'); setAuthOpen(false); }
      })
      .catch(() => { /* No saved session; remain on the public landing page. */ });

    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) {
      setInitialRefCode(ref.trim().toUpperCase());
      setAuthMode('register');
      setAuthOpen(true);
    } else if (window.location.pathname === '/register') {
      setAuthMode('register');
      setAuthOpen(true);
    } else if (window.location.pathname === '/login') {
      setAuthMode('login');
      setAuthOpen(true);
    } else if (window.location.pathname === '/admin') {
      setAuthMode('admin');
      setAuthOpen(true);
    }
    return () => { active = false; };
  }, [loadBootstrap]);

  function openAuth(mode: AuthMode) {
    setAuthMode(mode);
    setAuthOpen(true);
    const path = mode === 'register' ? '/register' : mode === 'admin' ? '/admin' : '/login';
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
  }

  async function handleLogout() {
    try {
      await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Logout could not be completed. Please try again.');
      return;
    }
    setAuthToken(null);
    setMemberUser(null);
    setAdminUser(null);
    setMasterAdminToken(null);
    setView('home');
    setDashboardSection('dashboard');
    loadBootstrap();
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07101F] p-6 text-center text-white">
        <h1 className="font-display text-2xl font-bold">AVENJAUNITY</h1>
        <p className="mt-3 max-w-md text-sm text-slate-300">{loadError}</p>
        <button type="button" onClick={loadBootstrap} className="mt-5 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500">
          Retry Connection
        </button>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07101F] text-sm font-medium text-slate-300">
        Loading AVENJAUNITY...
      </div>
    );
  }

  if (view === 'dashboard' && memberUser) {
    return (
      <UserDashboard
        initialSection={dashboardSection}
        onLogout={handleLogout}
        onGoHome={() => setView('home')}
        onReturnToAdmin={adminUser?.id === 'env_company_master' && masterAdminToken ? () => {
          setAuthToken(masterAdminToken);
          setView('admin');
        } : undefined}
      />
    );
  }

  if (view === 'admin' && adminUser) {
    return (
      <AdminPanel
        admin={adminUser}
        onLogout={handleLogout}
        onGoHome={() => setView('home')}
        onUseMemberMode={async () => {
          try {
            const adminToken = getAuthToken();
            const result = await apiFetch<{ token: string; user: MemberUser }>('/api/admin/company-master/member-session', { method: 'POST' });
            if (!adminToken) throw new Error('Admin session is missing. Please sign in again.');
            setMasterAdminToken(adminToken);
            setAuthToken(result.token);
            setMemberUser(result.user);
            setDashboardSection('dashboard');
            setView('dashboard');
          } catch (err) {
            window.alert(err instanceof Error ? err.message : 'Unable to enter member mode.');
          }
        }}
      />
    );
  }

  if (authOpen) {
    return (
      <AuthModal
        open={authOpen}
        initialMode={authMode}
        initialReferralCode={initialRefCode}
        packages={bootstrap.packages}
        adminSetupRequired={bootstrap.adminSetupRequired}
        supportEmail={bootstrap.settings.supportEmail}
        onClose={() => {
          setAuthOpen(false);
          if (window.location.pathname !== '/') window.history.replaceState({}, '', '/');
        }}
        onMemberAuthenticated={(user, _token, openBuyFlow) => {
          setMemberUser(user);
          setAdminUser(null);
          setAuthOpen(false);
          setDashboardSection(openBuyFlow ? 'buy-new-id' : 'dashboard');
          setView('dashboard');
          loadBootstrap();
        }}
        onAdminAuthenticated={(admin) => {
          setAdminUser(admin);
          setMasterAdminToken(admin.id === 'env_company_master' ? getAuthToken() : null);
          setMemberUser(null);
          setAuthOpen(false);
          setView('admin');
          loadBootstrap();
        }}
      />
    );
  }

  return (
    <LandingPage
      data={bootstrap}
      onOpenAuth={openAuth}
      onGoToPortal={() => setView(adminUser ? 'admin' : 'dashboard')}
      authenticatedLabel={adminUser ? 'Admin Console' : memberUser ? 'Open Dashboard' : null}
      onMemberAuthenticated={(user) => {
        setMemberUser(user);
        setAdminUser(null);
        setDashboardSection('dashboard');
        setView('dashboard');
        loadBootstrap();
      }}
      onAdminAuthenticated={(admin) => {
        setAdminUser(admin);
        setMasterAdminToken(admin.id === 'env_company_master' ? getAuthToken() : null);
        setMemberUser(null);
        setView('admin');
        loadBootstrap();
      }}
    />
  );
}
