import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  Award,
  Bell,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LogOut,
  Menu,
  PlusSquare,
  Receipt,
  Shield,
  TrendingUp,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { GenealogyNode, MemberDashboardData } from '../types.ts';
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatUsd,
  formatUsdPrecise,
  incomeTypeLabel,
  readFileAsDataUrl,
  statusLabel,
} from '../lib/format.ts';
import { Logo } from './Logo.tsx';
import { QrCodeDisplay } from './QrCodeDisplay.tsx';
import { GenealogyTree } from './GenealogyTree.tsx';
import { SecurityCenter } from './SecurityCenter.tsx';

type SectionId =
  | 'dashboard'
  | 'profile'
  | 'my-ids'
  | 'buy-new-id'
  | 'upgrade-id'
  | 'referral-link'
  | 'my-team'
  | 'genealogy'
  | 'direct-income'
  | 'level-income'
  | 'monthly-roi'
  | 'rank-rewards'
  | 'token-wallet'
  | 'withdrawals'
  | 'payment-history'
  | 'transaction-history'
  | 'support'
  | 'security';

interface UserDashboardProps {
  initialSection?: SectionId;
  onLogout: () => void;
  onGoHome: () => void;
  onReturnToAdmin?: () => void;
}

const SIDEBAR_ITEMS: Array<{ id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'profile', label: 'My Profile', icon: User },
  { id: 'my-ids', label: 'My IDs', icon: Layers },
  { id: 'buy-new-id', label: 'Buy New ID', icon: PlusSquare },
  { id: 'upgrade-id', label: 'Upgrade ID', icon: ArrowUpCircle },
  { id: 'referral-link', label: 'My Referral Link', icon: Link2 },
  { id: 'my-team', label: 'My Team', icon: Users },
  { id: 'genealogy', label: 'Genealogy Tree', icon: GitBranch },
  { id: 'direct-income', label: 'Direct Income', icon: TrendingUp },
  { id: 'level-income', label: 'Level Income', icon: Wallet },
  { id: 'monthly-roi', label: 'Monthly ROI', icon: Receipt },
  { id: 'rank-rewards', label: 'Rank Rewards', icon: Award },
  { id: 'token-wallet', label: 'Token Wallet', icon: Coins },
  { id: 'withdrawals', label: 'Withdrawals', icon: Wallet },
  { id: 'payment-history', label: 'Payment History', icon: CreditCard },
  { id: 'transaction-history', label: 'Transaction History', icon: History },
  { id: 'support', label: 'Support', icon: LifeBuoy },
  { id: 'security', label: 'Security', icon: Shield },
];

export function UserDashboard({ initialSection = 'dashboard', onLogout, onGoHome, onReturnToAdmin }: UserDashboardProps) {
  const [section, setSection] = useState<SectionId>(initialSection);
  const [data, setData] = useState<MemberDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Genealogy state
  const [treeData, setTreeData] = useState<GenealogyNode | null>(null);
  const [treeOwnIds, setTreeOwnIds] = useState<string[]>([]);
  const [treeRoot, setTreeRoot] = useState<string | undefined>(undefined);
  const [treeUpline, setTreeUpline] = useState<Array<{ idCode: string; memberCode: string; memberName: string; packageName: string; activationStatus: string }>>([]);

  // Profile form
  const [profName, setProfName] = useState('');
  const [profMobile, setProfMobile] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profPan, setProfPan] = useState('');
  const [profPhoto, setProfPhoto] = useState<string | null>(null);

  // Buy new ID form
  const [newIdPkgId, setNewIdPkgId] = useState('pkg_gold');
  const [newIdParent, setNewIdParent] = useState('');

  // Payment submission form (for new ID activation or upgrade)
  const [payTargetId, setPayTargetId] = useState('');
  const [payPurpose, setPayPurpose] = useState<'new_id' | 'upgrade'>('new_id');
  const [payPkgId, setPayPkgId] = useState('pkg_gold');
  const [payTxHash, setPayTxHash] = useState('');
  const [payScreenshot, setPayScreenshot] = useState<string | null>(null);
  const [payBusy, setPayBusy] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState('USDT BEP20');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [withdrawQrImage, setWithdrawQrImage] = useState('');
  const [withdrawNote, setWithdrawNote] = useState('');
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  // Support form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');

  const [copiedText, setCopiedText] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch<MemberDashboardData>('/api/member/dashboard');
      setData(res);
      setProfName(res.user.fullName);
      setProfMobile(res.user.mobile);
      setProfEmail(res.user.email);
      setProfAddress(res.user.address || '');
      setProfPan(res.user.panNumber || '');
      setProfPhoto(res.user.profileImageDataUrl || null);
      setWithdrawAddress(res.user.walletAddress || '');
      setWithdrawQrImage(res.user.walletQrImageDataUrl || '');
      if (res.myIds.length > 0 && !payTargetId) {
        const pending = res.myIds.find((i) => i.activationStatus === 'pending_payment');
        const chosen = pending || res.myIds[0];
        setPayTargetId(chosen.id);
        setPayPkgId(chosen.packageId);
        setPayPurpose(chosen.activationStatus === 'pending_payment' ? 'new_id' : 'upgrade');
      }
      if (res.myIds.length > 0 && !newIdParent) {
        setNewIdParent(res.myIds[0].idCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [newIdParent, payTargetId]);

  const loadGenealogy = useCallback(async (root?: string) => {
    try {
      const qs = root ? `?rootIdCode=${encodeURIComponent(root)}` : '';
      const res = await apiFetch<{
        tree: GenealogyNode | null;
        ownIds: string[];
        currentRoot: string;
        upline: Array<{ idCode: string; memberCode: string; memberName: string; packageName: string; activationStatus: string }>;
      }>(`/api/member/genealogy${qs}`);
      setTreeData(res.tree);
      setTreeOwnIds(res.ownIds);
      setTreeRoot(res.currentRoot);
      setTreeUpline(res.upline);
    } catch {
      // handled cleanly by empty state
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (section === 'genealogy') {
      loadGenealogy(treeRoot);
    }
  }, [section, loadGenealogy, treeRoot]);

  function copyValue(value: string, label: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedText(label);
    setTimeout(() => setCopiedText(null), 1800);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const saved = await apiFetch<{ token: string }>('/api/member/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName: profName, mobile: profMobile, email: profEmail, address: profAddress, panNumber: profPan, profileImageDataUrl: profPhoto }),
      });
      setAuthToken(saved.token);
      setBanner({ type: 'ok', text: 'Profile updated.' });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Profile update failed.' });
    }
  }

  async function handleCreateAdditionalId(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiFetch<{ userIdRecord: { id: string; idCode: string; packageId: string } }>('/api/member/ids', {
        method: 'POST',
        body: JSON.stringify({ packageId: newIdPkgId, parentIdCode: newIdParent }),
      });
      setPayTargetId(res.userIdRecord.id);
      setPayPkgId(res.userIdRecord.packageId);
      setPayPurpose('new_id');
      setBanner({ type: 'ok', text: `New ID ${res.userIdRecord.idCode} created. Complete BEP20 payment below to activate.` });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create new ID.' });
    }
  }

  async function handleScreenshotChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setPayScreenshot(null);
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setBanner({ type: 'err', text: 'Screenshot must be under 3 MB.' });
      return;
    }
    const url = await readFileAsDataUrl(file);
    setPayScreenshot(url);
  }

  async function handleSubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setPayBusy(true);
    try {
      const res = await apiFetch<{ payment: { paymentReference: string } }>('/api/member/payments', {
        method: 'POST',
        body: JSON.stringify({
          userIdRecordId: payTargetId,
          packageId: payPkgId,
          purpose: payPurpose,
          txHash: payTxHash.trim(),
          screenshotDataUrl: payScreenshot,
        }),
      });
      setPayTxHash('');
      setPayScreenshot(null);
      setBanner({
        type: 'ok',
        text: `Payment ${res.payment.paymentReference} submitted and queued for admin verification.`,
      });
      await loadDashboard();
      setSection('payment-history');
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Payment submission failed.' });
    } finally {
      setPayBusy(false);
    }
  }

  async function handleSaveWithdrawalAddress() {
    setBanner(null);
    setWithdrawBusy(true);
    try {
      await apiFetch('/api/member/wallet-address', {
        method: 'PUT',
        body: JSON.stringify({ walletAddress: withdrawAddress.trim(), payoutMethod: withdrawMethod, walletQrImageDataUrl: withdrawQrImage }),
      });
      setBanner({ type: 'ok', text: 'Withdrawal wallet address saved securely to your member profile.' });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save wallet address.' });
    } finally {
      setWithdrawBusy(false);
    }
  }

  async function handleWithdrawalRequest(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setWithdrawBusy(true);
    try {
      await apiFetch('/api/member/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(withdrawAmount),
          payoutMethod: withdrawMethod,
          note: withdrawNote.trim(),
        }),
      });
      setWithdrawAmount('');
      setWithdrawNote('');
      setBanner({ type: 'ok', text: 'Withdrawal request submitted. The amount is reserved until admin approval or rejection.' });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Withdrawal request failed.' });
    } finally {
      setWithdrawBusy(false);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await apiFetch('/api/member/support', {
        method: 'POST',
        body: JSON.stringify({ subject: ticketSubject, message: ticketMessage }),
      });
      setTicketSubject('');
      setTicketMessage('');
      setBanner({ type: 'ok', text: 'Support ticket submitted.' });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Unable to create ticket.' });
    }
  }

  async function handleMarkAllRead() {
    await apiFetch('/api/member/notifications/read-all', { method: 'POST' });
    await loadDashboard();
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading AVENJAUNITY Member Portal...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <p className="text-sm font-semibold text-red-700">{error || 'Unable to load dashboard.'}</p>
        <button
          type="button"
          onClick={onLogout}
          className="mt-4 rounded-lg bg-[#0B172A] px-4 py-2 text-xs font-semibold text-white"
        >
          Return to Login
        </button>
      </div>
    );
  }

  const unreadCount = data.notifications.filter((n) => !n.read).length;
  const referralUrl = `${window.location.origin}/register?ref=${data.user.referralNumber}`;
  const selectedPkg = data.packages.find((p) => p.id === payPkgId) || data.packages[0];
  const selectedNode = data.myIds.find((i) => i.id === payTargetId);
  const activeSectionMeta = SIDEBAR_ITEMS.find((s) => s.id === section) || SIDEBAR_ITEMS[0];

  const kpiCards = [
    { label: 'Total Investment', value: formatUsdPrecise(data.kpis.totalInvestment) },
    { label: 'Total IDs', value: formatNumber(data.kpis.totalIds) },
    { label: 'Active IDs', value: formatNumber(data.kpis.activeIds) },
    { label: 'Total Team', value: formatNumber(data.kpis.totalTeam) },
    { label: 'Direct Referrals', value: formatNumber(data.kpis.directReferrals) },
    { label: 'Monthly ROI', value: formatUsdPrecise(data.kpis.monthlyRoi) },
    { label: 'Total ROI Received', value: formatUsdPrecise(data.kpis.totalRoiReceived) },
    { label: 'Direct Referral Income', value: formatUsdPrecise(data.kpis.directReferralIncome) },
    { label: 'Level Income', value: formatUsdPrecise(data.kpis.levelIncome) },
    { label: 'Total Earnings', value: formatUsdPrecise(data.kpis.totalEarnings), accent: 'emerald' as const },
    { label: 'Available Wallet Balance', value: formatUsdPrecise(data.kpis.availableWalletBalance), accent: 'emerald' as const },
    { label: 'Pending Balance', value: formatUsdPrecise(data.kpis.pendingBalance) },
    { label: 'Current Rank', value: data.kpis.currentRank, accent: 'gold' as const },
    { label: 'Total Tokens', value: `${formatNumber(data.kpis.totalTokens)}`, accent: 'gold' as const },
  ];

  const primaryNode = data.myIds[0];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[256px] flex-col bg-[#07101F] text-slate-300 transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <button type="button" onClick={onGoHome} className="text-left">
            <Logo tone="light" compact />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-white/10 px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2.5"><div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-white/10">{data.user.profileImageDataUrl ? <img src={data.user.profileImageDataUrl} alt="" className="h-full w-full object-cover" /> : <User className="m-2 h-5 w-5 text-slate-300" />}</div><div className="min-w-0"><div className="truncate font-semibold text-white">{data.user.fullName}</div><div className="mt-0.5 font-mono text-emerald-400">{data.user.memberCode}</div></div></div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSidebarOpen(false);
                  setBanner(null);
                  if (item.id === 'upgrade-id') {
                    const eligible = data.myIds.find((i) => i.activationStatus === 'active' || i.activationStatus === 'capped');
                    if (eligible) {
                      setPayTargetId(eligible.id);
                      setPayPkgId(eligible.packageId);
                      setPayPurpose('upgrade');
                    }
                  }
                  if (item.id === 'buy-new-id') {
                    const pending = data.myIds.find((i) => i.activationStatus === 'pending_payment');
                    if (pending) {
                      setPayTargetId(pending.id);
                      setPayPkgId(pending.packageId);
                      setPayPurpose('new_id');
                    }
                  }
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate text-sm font-bold text-[#0B172A]">
              {activeSectionMeta.label}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {onReturnToAdmin && (
              <button type="button" onClick={onReturnToAdmin} className="rounded-lg bg-[#0B172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700">
                Return to Admin
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('buy-new-id');
              }}
              className="whitespace-nowrap rounded-lg bg-[#0B172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#11223D]"
            >
              Buy / Activate ID
            </button>
          </div>
        </header>

        {/* Notifications Drawer */}
        {notifOpen && (
          <div className="fixed right-4 top-20 z-40 w-[340px] max-w-[92vw] rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-xs font-bold text-[#0B172A]">Notifications</span>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline"
                  >
                    Mark all read
                  </button>
                )}
                <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {data.notifications.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No notifications yet.</p>
              ) : (
                data.notifications.map((n) => (
                  <div key={n.id} className={`p-3.5 text-xs ${n.read ? 'bg-white' : 'bg-emerald-50/40'}`}>
                    <div className="font-semibold text-[#0B172A]">{n.title}</div>
                    <p className="mt-0.5 text-slate-600">{n.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-5 sm:p-6">
          {banner && (
            <div
              className={`mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                banner.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <span className="flex items-center gap-2">
                {banner.type === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                {banner.text}
              </span>
              <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* 1. DASHBOARD OVERVIEW (All 14 Exact Cards + Level Unlock Grid + Earnings Chart) */}
          {section === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
                {kpiCards.map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <div className="text-xs font-medium text-slate-500">{card.label}</div>
                    <div
                      className={`mt-2 font-mono text-xl font-semibold tabular-nums ${
                        card.accent === 'emerald'
                          ? 'text-emerald-700'
                          : card.accent === 'gold'
                          ? 'text-[#A67F28]'
                          : 'text-[#0B172A]'
                      }`}
                    >
                      {card.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Level Unlocking Visual Status (Green = Unlocked, Grey = Locked) */}
              {primaryNode?.unlockStatus && (
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#0B172A]">
                        Level Unlocking Qualification ({primaryNode.idCode})
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Completed Business: <strong className="font-mono text-[#0B172A]">{formatUsd(primaryNode.unlockStatus.completedBusinessVolume)}</strong>
                        {' · '}
                        Next Target: <strong>{primaryNode.unlockStatus.nextTargetLabel}</strong>
                        {primaryNode.unlockStatus.remainingVolume > 0 && (
                          <>
                            {' · '}Remaining: <strong className="font-mono text-emerald-700">{formatUsd(primaryNode.unlockStatus.remainingVolume)}</strong>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-10">
                    {Array.from({ length: 10 }, (_, idx) => {
                      const lv = idx + 1;
                      const unlocked = primaryNode.unlockStatus!.unlockedLevels.includes(lv);
                      return (
                        <div
                          key={lv}
                          className={`flex flex-col items-center justify-center rounded-lg border py-2.5 text-center ${
                            unlocked
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-200 bg-slate-100 text-slate-500'
                          }`}
                        >
                          <span className="font-mono text-xs font-bold">L{lv}</span>
                          <span className="text-[10px]">{unlocked ? 'Unlocked' : 'Locked'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Earnings Chart + Rank Progress */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
                  <h2 className="font-display text-base font-bold text-[#0B172A]">Monthly Earnings Ledger Breakdown</h2>
                  {data.earningsChart.length === 0 ? (
                    <div className="flex h-56 items-center justify-center text-center text-xs text-slate-500">
                      Real earnings appear here once packages are activated and monthly ROI / commissions are credited.
                    </div>
                  ) : (
                    <div className="mt-4 h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.earningsChart}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} />
                          <Tooltip />
                          <Legend />
                          <Bar dataKey="roi" name="Monthly ROI" fill="#0B172A" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="direct" name="Direct Referral" fill="#059669" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="level" name="ROI Level Income" fill="#C89D3C" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
                  <h2 className="font-display text-base font-bold text-[#0B172A]">Rank Progress</h2>
                  <div className="mt-3 text-xs text-slate-500">Qualifying Team Business</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[#0B172A] tabular-nums">
                    {formatUsd(data.teamBusiness)}
                  </div>
                  <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                    {data.settings.ranks.map((r) => {
                      const pct = Math.min(100, (data.teamBusiness / r.teamBusinessRequired) * 100);
                      const achieved = data.rankAchievements.some((a) => a.rank === r.rank);
                      return (
                        <div key={r.rank}>
                          <div className="flex justify-between text-xs">
                            <span className={`font-semibold ${achieved ? 'text-emerald-700' : 'text-slate-700'}`}>
                              {r.rank} {achieved ? '(Achieved)' : ''}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              {formatUsd(r.teamBusinessRequired, 0)} · {formatNumber(r.tokenReward)} TKN
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full ${achieved ? 'bg-emerald-600' : 'bg-[#C89D3C]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. MY PROFILE */}
          {section === 'profile' && (
            <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-4">
                {profPhoto ? <img src={profPhoto} alt="Member profile" className="h-20 w-20 rounded-full border-2 border-emerald-200 object-cover" /> : <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-100 text-slate-400"><User className="h-9 w-9" /></div>}
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0B172A]">Member Profile</h2>
                  <p className="mt-1 text-xs text-slate-500">Update your personal details and profile picture.</p>
                </div>
              </div>
              <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    Upload profile photo
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 2 * 1024 * 1024) { setBanner({ type: 'err', text: 'Profile photo must be under 2 MB.' }); e.target.value = ''; return; }
                      try { setProfPhoto(await readFileAsDataUrl(file)); setBanner(null); } catch { setBanner({ type: 'err', text: 'Unable to read selected photo.' }); }
                    }} />
                  </label>
                  {profPhoto && <button type="button" onClick={() => setProfPhoto(null)} className="text-xs font-semibold text-red-600">Remove photo</button>}
                  <span className="text-[11px] text-slate-500">PNG, JPG or WEBP · max 2 MB</span>
                </div>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div><span className="text-slate-500">Member ID</span><div className="mt-1 font-mono font-semibold text-[#0B172A]">{data.user.memberCode}</div></div>
                  <div><span className="text-slate-500">Account status</span><div className="mt-1 font-semibold text-[#0B172A]">{data.user.status}</div></div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-700">Full Name
                    <input type="text" required value={profName} onChange={(e) => setProfName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600" />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Mobile Number
                    <input type="tel" required value={profMobile} onChange={(e) => setProfMobile(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600" />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">Email Address
                    <input type="email" required value={profEmail} onChange={(e) => setProfEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600" />
                    <span className="mt-1 block font-normal text-slate-500">Email must be unique because it is used for sign-in.</span>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">Address
                    <textarea rows={3} value={profAddress} onChange={(e) => setProfAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600" placeholder="House, street, city, state, PIN code" />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">PAN Number
                    <input type="text" maxLength={10} value={profPan} onChange={(e) => setProfPan(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm uppercase outline-none focus:border-emerald-600" placeholder="ABCDE1234F" />
                  </label>
                </div>
                <button type="submit" className="rounded-lg bg-[#0B172A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#11223D]">Save Profile</button>
              </form>
            </div>
          )}

          {/* 3. MY IDS (Multiple IDs Overview with Separate Caps & Status) */}
          {section === 'my-ids' && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">ID Code</th>
                      <th className="px-4 py-3">Package</th>
                      <th className="px-4 py-3 text-right">Investment</th>
                      <th className="px-4 py-3 text-right">Monthly ROI</th>
                      <th className="px-4 py-3 text-right">Investor 2X</th>
                      <th className="px-4 py-3 text-right">Participant 3X</th>
                      <th className="px-4 py-3 text-right">Paid / Remaining</th>
                      <th className="px-4 py-3">Levels</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.myIds.map((idRec) => (
                      <tr key={idRec.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-[#0B172A]">
                          {idRec.idCode}
                          <div className="text-[10px] font-normal text-slate-400">Cycle #{idRec.cycleNumber}</div>
                        </td>
                        <td className="px-4 py-3 font-medium">{idRec.packageName}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(idRec.investmentAmount, 0)}</td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">
                          {formatUsdPrecise(idRec.expectedMonthlyRoi || idRec.investmentAmount * data.settings.monthlyRoiRate)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(idRec.investorCapAmount)}</td>
                        <td className="px-4 py-3 text-right font-mono text-[#A67F28] tabular-nums">{formatUsdPrecise(idRec.participantCapAmount)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div>{formatUsdPrecise(idRec.totalPaidTowardsCap)}</div>
                          <div className="text-[10px] text-slate-400">Rem: {formatUsdPrecise(idRec.remainingCap)}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-emerald-700">
                          {idRec.unlockedLevels.length > 0 ? idRec.unlockedLevels.map((l) => `L${l}`).join(',') : 'Locked'}
                        </td>
                        <td className="px-4 py-3 font-semibold">{statusLabel(idRec.activationStatus)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPayTargetId(idRec.id);
                              setPayPkgId(idRec.packageId);
                              setPayPurpose(idRec.activationStatus === 'pending_payment' ? 'new_id' : 'upgrade');
                              setSection(idRec.activationStatus === 'pending_payment' ? 'buy-new-id' : 'upgrade-id');
                            }}
                            className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-[#0B172A] hover:border-emerald-700 hover:bg-emerald-700 hover:text-white"
                          >
                            {idRec.activationStatus === 'pending_payment' ? 'Pay Now' : 'Upgrade'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4 & 5. BUY NEW ID / UPGRADE ID + BEP20 PAYMENT SYSTEM */}
          {(section === 'buy-new-id' || section === 'upgrade-id') && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-5">
                {section === 'buy-new-id' && (
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <h2 className="font-display text-base font-bold text-[#0B172A]">Create Additional ID Position</h2>
                    <p className="mt-1 text-xs text-slate-500">Purchase multiple IDs under your account — each keeps its own tree position, ROI, and payout cap.</p>
                    <form onSubmit={handleCreateAdditionalId} className="mt-4 space-y-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Package</label>
                        <select
                          value={newIdPkgId}
                          onChange={(e) => setNewIdPkgId(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          {data.packages.filter((p) => p.active).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} — {formatUsdPrecise(p.amount)} (ROI: {formatUsdPrecise(p.amount * data.settings.monthlyRoiRate)}/mo)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Parent / Placement ID</label>
                        <input
                          type="text"
                          value={newIdParent}
                          onChange={(e) => setNewIdParent(e.target.value.toUpperCase())}
                          placeholder="e.g. AVJ100001-01"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full rounded-lg bg-[#0B172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#11223D]"
                      >
                        Create New ID Position
                      </button>
                    </form>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <h2 className="font-display text-base font-bold text-[#0B172A]">BEP20 Treasury Details</h2>
                  <p className="mt-1 text-xs text-slate-500">Asset: <strong>{data.settings.bep20AssetLabel}</strong></p>
                  <div className="mt-4 flex justify-center">
                    <QrCodeDisplay
                      address={data.settings.bep20WalletAddress}
                      customQrDataUrl={data.settings.bep20QrDataUrl}
                      size={172}
                    />
                  </div>
                  <div className="mt-4">
                    <label className="text-[11px] font-semibold text-slate-500">BEP20 Wallet Address</label>
                    <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-[#0B172A]">
                        {data.settings.bep20WalletAddress || 'Not configured yet'}
                      </span>
                      {data.settings.bep20WalletAddress && (
                        <button
                          type="button"
                          onClick={() => copyValue(data.settings.bep20WalletAddress, 'wallet')}
                          className="shrink-0 text-emerald-700 hover:text-emerald-800"
                          title="Copy BEP20 address"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    {copiedText === 'wallet' && (
                      <p className="mt-1 text-[11px] text-emerald-700">Address copied.</p>
                    )}
                  </div>
                  <p className="mt-4 text-xs leading-relaxed text-slate-600">{data.settings.paymentInstructions}</p>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{data.settings.paymentConfirmationRules}</p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
                <h2 className="font-display text-lg font-bold text-[#0B172A]">
                  {section === 'upgrade-id' ? 'Submit ID Upgrade / Reactivation Payment' : 'Submit BEP20 Payment Proof'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Duplicate transaction hashes are automatically rejected. Your ID activates after admin verification.
                </p>

                <form onSubmit={handleSubmitPayment} className="mt-5 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Target ID</label>
                      <select
                        value={payTargetId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setPayTargetId(id);
                          const found = data.myIds.find((x) => x.id === id);
                          if (found) {
                            setPayPkgId(found.packageId);
                            setPayPurpose(found.activationStatus === 'pending_payment' ? 'new_id' : 'upgrade');
                          }
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {data.myIds.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.idCode} — {i.packageName} ({statusLabel(i.activationStatus)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Purpose</label>
                      <select
                        value={payPurpose}
                        onChange={(e) => setPayPurpose(e.target.value === 'upgrade' ? 'upgrade' : 'new_id')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="new_id">New ID Activation</option>
                        <option value="upgrade">Upgrade / Reactivation Cycle</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Select Package</label>
                    <select
                      value={payPkgId}
                      onChange={(e) => setPayPkgId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {data.packages
                        .filter((p) =>
                          payPurpose === 'upgrade' && selectedNode
                            ? p.amount >= selectedNode.investmentAmount
                            : p.active
                        )
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — {formatUsdPrecise(p.amount)} (Monthly ROI: {formatUsdPrecise(p.amount * data.settings.monthlyRoiRate)})
                          </option>
                        ))}
                    </select>
                  </div>

                  {payPurpose === 'upgrade' && selectedNode && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
                      <p className="font-bold">Important Upgrade Policy</p>
                      <p className="mt-1">
                        If you upgrade this ID to a higher package before its current cycle is completed, the previous investment amount and remaining cycle benefits will be replaced by the new package amount. Investments are not added together. For example, upgrading from $1,000 to $5,000 means the total investment for this ID becomes $5,000, not $6,000. Once the upgrade payment is approved, a new investment cycle starts.
                      </p>
                    </div>
                  )}

                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Exact Payable Amount</span>
                      <span className="font-mono font-bold text-[#0B172A] tabular-nums">
                        {formatUsdPrecise(selectedPkg?.amount || 0)} USDT (BEP20)
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">BEP20 Transaction Hash</label>
                    <input
                      type="text"
                      required
                      value={payTxHash}
                      onChange={(e) => setPayTxHash(e.target.value)}
                      placeholder="0x..."
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-xs outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Payment Screenshot (PNG / JPEG / WebP, max 3 MB)
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleScreenshotChange}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0B172A] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#11223D]"
                    />
                    {payScreenshot && (
                      <img
                        src={payScreenshot}
                        alt="Uploaded payment proof preview"
                        className="mt-3 max-h-40 rounded-lg border border-slate-200 object-contain"
                      />
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={payBusy}
                    className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {payBusy ? 'Submitting Payment...' : 'Submit Payment For Verification'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* 6. REFERRAL LINK */}
          {section === 'referral-link' && (
            <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#0B172A]">My Referral Link</h2>
              <p className="mt-1 text-sm text-slate-500">
                Share this link to automatically assign new registrations under your sponsor account.
              </p>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs text-slate-500">Referral Number</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#0B172A]">{data.user.referralNumber}</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs text-slate-500">Total Direct Referrals</div>
                  <div className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums">
                    {data.kpis.directReferrals}
                  </div>
                </div>
              </div>
              <div className="mt-5 flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5">
                <input
                  readOnly
                  value={referralUrl}
                  className="min-w-0 flex-1 bg-transparent font-mono text-xs text-[#0B172A] outline-none"
                />
                <button
                  type="button"
                  onClick={() => copyValue(referralUrl, 'ref')}
                  className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  {copiedText === 'ref' ? 'Copied' : 'Copy Link'}
                </button>
              </div>
            </div>
          )}

          {/* 7. MY TEAM */}
          {section === 'my-team' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Downline Team Directory ({data.teamMembers.length})</h2>
              </div>
              {data.teamMembers.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No team members in your downline yet. Share your referral link or add members directly in the Genealogy Tree.</p>
              ) : (
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">ID Code</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Parent ID</th>
                      <th className="px-4 py-3">Package</th>
                      <th className="px-4 py-3 text-right">Investment</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.teamMembers.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3 font-mono font-semibold text-[#0B172A]">{m.idCode}</td>
                        <td className="px-4 py-3">{m.memberName}</td>
                        <td className="px-4 py-3 font-mono text-slate-500">{m.parentIdCode || 'ROOT'}</td>
                        <td className="px-4 py-3">{m.packageName}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(m.investmentAmount, 0)}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">{statusLabel(m.activationStatus)}</td>
                        <td className="px-4 py-3 text-slate-500">{formatDate(m.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 8. INTERACTIVE GENEALOGY TREE */}
          {section === 'genealogy' && (
            <GenealogyTree
              tree={treeData}
              ownIds={treeOwnIds}
              currentRoot={treeRoot}
              upline={treeUpline}
              packages={data.packages}
              onSelectRoot={(code) => {
                setTreeRoot(code);
                loadGenealogy(code);
              }}
              onRefresh={() => {
                loadDashboard();
                loadGenealogy(treeRoot);
              }}
              mode="member"
            />
          )}

          {/* 9. DIRECT INCOME */}
          {section === 'direct-income' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Direct Referral Income Ledger</h2>
                <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                  Total: {formatUsdPrecise(data.kpis.directReferralIncome)}
                </span>
              </div>
              {data.directIncomeLedger.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No direct referral commissions credited yet.</p>
              ) : (
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">From ID</th>
                      <th className="px-4 py-3">To ID</th>
                      <th className="px-4 py-3">Level</th>
                      <th className="px-4 py-3 text-right">Package Amount</th>
                      <th className="px-4 py-3 text-right">Rate</th>
                      <th className="px-4 py-3 text-right">Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.directIncomeLedger.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(r.createdAt)}</td>
                        <td className="px-4 py-3 font-mono">{r.fromIdCode}</td>
                        <td className="px-4 py-3 font-mono">{r.toIdCode}</td>
                        <td className="px-4 py-3 font-semibold">Level {r.level}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(r.packageAmount)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{r.percentage}%</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">{formatUsdPrecise(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 10. ROI-BASED LEVEL INCOME */}
          {section === 'level-income' && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                  <h2 className="font-display text-base font-bold text-[#0B172A]">ROI-Based Level Income Ledger</h2>
                  <span className="font-mono text-sm font-bold text-[#A67F28] tabular-nums">
                    Total: {formatUsdPrecise(data.kpis.levelIncome)}
                  </span>
                </div>
                {data.levelIncomeLedger.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No ROI-based level commissions credited yet.</p>
                ) : (
                  <table className="w-full min-w-[700px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Period</th>
                        <th className="px-4 py-3">From ID</th>
                        <th className="px-4 py-3">To ID</th>
                        <th className="px-4 py-3">Level</th>
                        <th className="px-4 py-3 text-right">Downline ROI</th>
                        <th className="px-4 py-3 text-right">% of ROI</th>
                        <th className="px-4 py-3 text-right">Earned</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.levelIncomeLedger.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-3 font-mono">{r.periodKey}</td>
                          <td className="px-4 py-3 font-mono">{r.fromIdCode}</td>
                          <td className="px-4 py-3 font-mono">{r.toIdCode}</td>
                          <td className="px-4 py-3 font-semibold">Level {r.level}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(r.roiAmount)}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{r.percentage}%</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-[#A67F28] tabular-nums">{formatUsdPrecise(r.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {data.levelQualifications.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <h3 className="font-display text-sm font-bold text-[#0B172A]">Level Unlock Qualification History</h3>
                  <div className="mt-3 divide-y divide-slate-100 text-xs">
                    {data.levelQualifications.map((q) => (
                      <div key={q.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <span className="font-mono font-semibold">{q.idCode}</span> · {q.tierLabel}
                        </div>
                        <div className="text-emerald-700 font-semibold">
                          Unlocked L{q.unlockedLevels.join(', L')} · {formatDate(q.achievedAt)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 11. MONTHLY ROI */}
          {section === 'monthly-roi' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Monthly ROI Payout Ledger (8%)</h2>
                <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                  Total Credited: {formatUsdPrecise(data.kpis.totalRoiReceived)}
                </span>
              </div>
              {data.roiLedger.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">ROI is credited on the last calendar date of every month for active IDs.</p>
              ) : (
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3">Payout Date</th>
                      <th className="px-4 py-3">ID Code</th>
                      <th className="px-4 py-3 text-right">Investment</th>
                      <th className="px-4 py-3 text-right">Credited ROI</th>
                      <th className="px-4 py-3">Cap Type</th>
                      <th className="px-4 py-3 text-right">Remaining Cap</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.roiLedger.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-mono">{r.periodKey}</td>
                        <td className="px-4 py-3">{r.payoutDate}</td>
                        <td className="px-4 py-3 font-mono font-semibold">{r.idCode}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(r.investmentAmount, 0)}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">{formatUsdPrecise(r.creditedRoi)}</td>
                        <td className="px-4 py-3 text-slate-600">{r.capType === '3X_PARTICIPANT' ? '3X Participant' : '2X Investor'}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(r.capRemainingAfter)}</td>
                        <td className="px-4 py-3 font-medium">{statusLabel(r.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 12. RANK REWARDS */}
          {section === 'rank-rewards' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs text-slate-500">Current Highest Rank</div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#A67F28]">{data.kpis.currentRank}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs text-slate-500">Qualifying Team Business</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[#0B172A] tabular-nums">{formatUsd(data.teamBusiness)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs text-slate-500">Next Rank Target</div>
                  <div className="mt-1 font-display text-lg font-bold text-emerald-700">
                    {data.nextRank
                      ? `${data.nextRank.rank} (${formatUsd(data.nextRank.teamBusinessRequired - data.teamBusiness, 0)} left)`
                      : 'All Ranks Achieved'}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-5 py-3 text-right">Team Business Target</th>
                      <th className="px-5 py-3 text-right">One-Time Token Reward</th>
                      <th className="px-5 py-3">Achievement Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.settings.ranks.map((r) => {
                      const ach = data.rankAchievements.find((a) => a.rank === r.rank);
                      return (
                        <tr key={r.rank}>
                          <td className="px-5 py-3.5 font-display font-bold text-[#0B172A]">{r.rank}</td>
                          <td className="px-5 py-3.5 text-right font-mono tabular-nums">{formatUsd(r.teamBusinessRequired, 0)}</td>
                          <td className="px-5 py-3.5 text-right font-mono font-semibold text-[#A67F28] tabular-nums">{formatNumber(r.tokenReward)} Tokens</td>
                          <td className="px-5 py-3.5">
                            {ach ? (
                              <span className="font-semibold text-emerald-700">Achieved on {formatDate(ach.achievedAt)}</span>
                            ) : (
                              <span className="text-slate-500">In progress</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 13. TOKEN WALLET */}
          {section === 'token-wallet' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">ROI Wallet</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#0B172A] tabular-nums">{formatUsdPrecise(data.wallet.roiBalance)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Direct Income Wallet</div>
                  <div className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">{formatUsdPrecise(data.wallet.directIncomeBalance)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Level Income Wallet</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#A67F28] tabular-nums">{formatUsdPrecise(data.wallet.levelIncomeBalance)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#0B172A] p-4 text-white">
                  <div className="text-xs text-slate-300">Reward Token Wallet</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#E0BF6A] tabular-nums">{formatNumber(data.wallet.tokenBalance)} Tokens</div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="font-display text-base font-bold text-[#0B172A]">Token Reward Ledger</h2>
                </div>
                {data.tokensLedger.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No reward tokens credited yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Description</th>
                        <th className="px-4 py-3 text-right">Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.tokensLedger.map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-3 text-slate-500">{formatDateTime(t.createdAt)}</td>
                          <td className="px-4 py-3 font-medium">{t.type.replace(/_/g, ' ')}</td>
                          <td className="px-4 py-3">{t.description}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-[#A67F28] tabular-nums">
                            +{formatNumber(t.tokens)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* WITHDRAWAL REQUESTS */}
          {section === 'withdrawals' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs text-slate-500">Available to Withdraw</div>
                  <div className="mt-2 font-mono text-2xl font-bold text-emerald-700">{formatUsdPrecise(data.wallet.availableBalance)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs text-slate-500">Total Credited</div>
                  <div className="mt-2 font-mono text-2xl font-bold text-[#0B172A]">{formatUsdPrecise(data.wallet.totalCredited)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs text-slate-500">Total Withdrawn / Debited</div>
                  <div className="mt-2 font-mono text-2xl font-bold text-[#0B172A]">{formatUsdPrecise(data.wallet.totalDebited)}</div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Request a Withdrawal</h2>
                <p className="mt-1 text-xs text-slate-500">Only available USD wallet funds can be requested. One pending request per member is allowed.</p>
                <form onSubmit={handleWithdrawalRequest} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600">
                    Amount (USD)
                    <input type="number" min="0.01" max={data.wallet.availableBalance} step="0.01" required value={withdrawAmount} onChange={(e) => setWithdrawAmount(e.target.value)} placeholder="Enter amount" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
                  </label>
                  {Number(withdrawAmount) > 0 && Number.isFinite(Number(withdrawAmount)) && (
                    <div className="md:col-span-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                      <div className="font-bold">Withdrawal admin charge (5%)</div>
                      <div className="mt-1 flex justify-between gap-3"><span>Requested amount</span><strong>{formatUsdPrecise(Number(withdrawAmount))}</strong></div>
                      <div className="mt-1 flex justify-between gap-3"><span>Admin charge (5%)</span><strong>−{formatUsdPrecise(Number(withdrawAmount) * 0.05)}</strong></div>
                      <div className="mt-2 flex justify-between gap-3 border-t border-amber-200 pt-2 text-sm"><strong>Estimated amount you receive</strong><strong>{formatUsdPrecise(Number(withdrawAmount) * 0.95)}</strong></div>
                      <p className="mt-2">The 5% admin charge is deducted from the requested amount. You will receive the net amount shown above if your request is approved.</p>
                    </div>
                  )}
                  <label className="text-xs font-semibold text-slate-600">
                    Payout Method
                    <select value={withdrawMethod} onChange={(e) => setWithdrawMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                      <option value="USDT BEP20">USDT BEP20</option>
                      <option value="Other">Other (specify in note)</option>
                    </select>
                  </label>
{!data.user.walletAddress || !data.user.walletQrImageDataUrl ? (
                    <>
                      <div className="md:col-span-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                        <strong>{data.user.walletAddress ? 'Wallet QR setup completion.' : 'Important: One-time wallet setup.'}</strong> {data.user.walletAddress ? 'Your wallet address was already saved and is locked. Enter the exact same address and upload its matching QR screenshot once. The address cannot be changed from your account.' : 'Your wallet address and QR screenshot can be saved only once and cannot be changed later from your account. Please carefully verify the address character by character and make sure the QR code belongs to the same receiving wallet before saving.'} An incorrect address may result in funds being sent to the wrong wallet.
                      </div>
                      <label className="text-xs font-semibold text-slate-600 md:col-span-2">
                        Withdrawal Wallet Address
                        <input type="text" maxLength={240} value={withdrawAddress} readOnly={Boolean(data.user.walletAddress)} onChange={(e) => setWithdrawAddress(e.target.value)} placeholder="Enter your USDT BEP20 receiving address (0x...)" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal read-only:bg-slate-100 read-only:text-slate-500" />
                      </label>
                      <label className="text-xs font-semibold text-slate-600 md:col-span-2">
                        Wallet QR Screenshot (required)
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (file.size > 1024 * 1024) { setBanner({ type: 'err', text: 'Screenshot must be 1 MB or smaller.' }); e.target.value = ''; return; }
                          const reader = new FileReader();
                          reader.onload = () => setWithdrawQrImage(typeof reader.result === 'string' ? reader.result : '');
                          reader.onerror = () => setBanner({ type: 'err', text: 'Could not read screenshot. Please try again.' });
                          reader.readAsDataURL(file);
                        }} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
                        <span className="mt-1 block text-[11px] font-normal text-slate-500">PNG/JPG/WEBP, max 1 MB.</span>
                      </label>
                      {withdrawQrImage && <div className="md:col-span-2"><img src={withdrawQrImage} alt="Wallet QR screenshot preview" className="max-h-48 rounded-lg border border-slate-200 object-contain" /></div>}
                      <div className="md:col-span-2">
                        <button type="button" disabled={withdrawBusy || !withdrawAddress.trim() || !withdrawQrImage} onClick={handleSaveWithdrawalAddress} className="rounded-lg border border-[#0B172A] px-4 py-2 text-xs font-semibold text-[#0B172A] disabled:opacity-50">
                          {withdrawBusy ? 'Saving...' : 'Save Wallet Address & QR'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="md:col-span-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                      <div className="text-xs font-semibold text-emerald-800">Saved withdrawal wallet</div>
                      <div className="mt-1 break-all font-mono text-xs text-slate-700">{data.user.walletAddress}</div>
                      <label className="mt-3 block text-xs font-semibold text-slate-700">
                        Select payout address
                        <select value={data.user.walletAddress} onChange={() => {}} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                          <option value={data.user.walletAddress}>Use saved wallet address</option>
                        </select>
                      </label>
                      <p className="mt-2 text-[11px] text-slate-600">Address and QR are already saved. You do not need to upload them again.</p>
                    </div>
                  )}
                  <label className="text-xs font-semibold text-slate-600 md:col-span-2">
                    Note (optional)
                    <input type="text" maxLength={300} value={withdrawNote} onChange={(e) => setWithdrawNote(e.target.value)} placeholder="Optional note for admin" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
                  </label>
                  <div className="md:col-span-2">
                    <button type="submit" disabled={withdrawBusy || !data.user.walletAddress || !data.user.walletQrImageDataUrl || Number(withdrawAmount) <= 0 || Number(withdrawAmount) > data.wallet.availableBalance || data.withdrawalRequests.some((w) => w.status === 'pending')} className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
                      {withdrawBusy ? 'Submitting...' : 'Submit Withdrawal Request'}
                    </button>
                    {data.withdrawalRequests.some((w) => w.status === 'pending') && <p className="mt-2 text-xs text-amber-700">Your existing withdrawal request is awaiting admin review.</p>}
                  </div>
                </form>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-4"><h2 className="font-display text-base font-bold text-[#0B172A]">My Withdrawal Requests</h2></div>
                {data.withdrawalRequests.length === 0 ? <p className="p-6 text-sm text-slate-500">No withdrawal requests yet.</p> : (
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600"><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Requested</th><th className="px-4 py-3 text-right">Admin charge (5%)</th><th className="px-4 py-3 text-right">Net payout</th><th className="px-4 py-3">Method / Destination</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Admin Note</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">{data.withdrawalRequests.map((w) => <tr key={w.id}><td className="px-4 py-3">{formatDateTime(w.createdAt)}</td><td className="px-4 py-3 text-right font-mono font-semibold">{formatUsdPrecise(w.amount)}</td><td className="px-4 py-3 text-right font-mono text-amber-700">{formatUsdPrecise(w.adminCharge ?? w.amount * 0.05)}</td><td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">{formatUsdPrecise(w.netAmount ?? w.amount * 0.95)}</td><td className="px-4 py-3"><div>{w.payoutMethod}</div><div className="mt-1 break-all text-slate-500">{w.payoutAddress}</div></td><td className="px-4 py-3 font-semibold">{w.status === 'approved' ? 'Approved' : w.status === 'rejected' ? 'Rejected' : 'Pending'}</td><td className="px-4 py-3">{w.adminNote || '—'}</td></tr>)}</tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 14. PAYMENT HISTORY */}
          {section === 'payment-history' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">BEP20 Payment Records</h2>
              </div>
              {data.payments.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No payment submissions recorded yet.</p>
              ) : (
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">ID Code</th>
                      <th className="px-4 py-3">Package</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Tx Hash</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{p.paymentReference}</td>
                        <td className="px-4 py-3 font-mono">{p.idCode}</td>
                        <td className="px-4 py-3">{p.packageName} ({p.purpose === 'upgrade' ? 'Upgrade' : 'New ID'})</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(p.amount)}</td>
                        <td className="px-4 py-3 font-mono text-slate-500 max-w-[160px] truncate">{p.txHash}</td>
                        <td className="px-4 py-3">
                          <span className={`font-semibold ${p.status === 'approved' ? 'text-emerald-700' : p.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}`}>
                            {statusLabel(p.status)}
                          </span>
                          {p.rejectionReason && (
                            <div className="text-[11px] text-red-600">{p.rejectionReason}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(p.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 15. TRANSACTION HISTORY (Internal Permanent Ledger) */}
          {section === 'transaction-history' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Available Balance</div>
                  <div className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums">{formatUsdPrecise(data.wallet.availableBalance)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Pending Balance</div>
                  <div className="mt-1 font-mono text-lg font-bold text-amber-700 tabular-nums">{formatUsdPrecise(data.wallet.pendingBalance)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Credited</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#0B172A] tabular-nums">{formatUsdPrecise(data.wallet.totalCredited)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Debited</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#0B172A] tabular-nums">{formatUsdPrecise(data.wallet.totalDebited)}</div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="font-display text-base font-bold text-[#0B172A]">Permanent Wallet Accounting Ledger</h2>
                </div>
                {data.walletTransactions.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No ledger transactions yet.</p>
                ) : (
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Transaction ID</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Income Type</th>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.walletTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="px-4 py-3 font-mono font-semibold">{tx.transactionId}</td>
                          <td className="px-4 py-3 text-slate-500">{formatDateTime(tx.createdAt)}</td>
                          <td className="px-4 py-3 font-medium">{incomeTypeLabel(tx.incomeType)}</td>
                          <td className="px-4 py-3 font-mono text-slate-500">{tx.referenceId}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            {tx.unit === 'TOKEN' ? `${formatNumber(tx.amount)} Tokens` : formatUsdPrecise(tx.amount)}
                          </td>
                          <td className="px-4 py-3 font-semibold">{statusLabel(tx.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {section === 'security' && <SecurityCenter />}

          {/* 16. SUPPORT */}
          {section === 'support' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Open Support Ticket</h2>
                <form onSubmit={handleCreateTicket} className="mt-4 space-y-3">
                  <input
                    type="text"
                    required
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="Subject"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                  <textarea
                    rows={5}
                    required
                    minLength={8}
                    value={ticketMessage}
                    onChange={(e) => setTicketMessage(e.target.value)}
                    placeholder="Describe your question or payment reference..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-[#0B172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#11223D]"
                  >
                    Submit Ticket
                  </button>
                </form>
              </div>
              <div className="space-y-3 lg:col-span-7">
                {data.supportTickets.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                    No support tickets submitted yet.
                  </div>
                ) : (
                  data.supportTickets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#0B172A]">{t.subject}</span>
                        <span className="text-xs font-semibold text-emerald-700">{statusLabel(t.status)}</span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-slate-400">{t.ticketCode} · {formatDateTime(t.createdAt)}</p>
                      <p className="mt-2 text-sm text-slate-700">{t.message}</p>
                      {t.replies.length > 0 && (
                        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                          {t.replies.map((rep) => (
                            <div key={rep.id} className="rounded-lg bg-slate-50 p-3 text-xs">
                              <div className="font-semibold text-[#0B172A]">
                                {rep.senderName} ({rep.senderRole})
                              </div>
                              <p className="mt-1 text-slate-700">{rep.body}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
