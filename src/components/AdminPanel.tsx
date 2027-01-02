import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Bell,
  CheckCircle2,
  Coins,
  CreditCard,
  Download,
  FileText,
  GitBranch,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LogOut,
  Menu,
  Package,
  QrCode,
  Receipt,
  Settings,
  Shield,
  TrendingUp,
  Unlock,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, downloadProtectedCsv } from '../lib/api.ts';
import type { AdminDashboardData, AdminUser, GenealogyNode, PlatformSettings } from '../types.ts';
import {
  currentPeriodKey,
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

type AdminModule =
  | 'dashboard'
  | 'members'
  | 'ids'
  | 'packages'
  | 'payments'
  | 'bep20'
  | 'qr'
  | 'referrals'
  | 'genealogy'
  | 'roi-manage'
  | 'roi-history'
  | 'direct-commission'
  | 'level-commission'
  | 'level-unlocks'
  | 'ranks'
  | 'tokens'
  | 'wallets'
  | 'withdrawals'
  | 'transactions'
  | 'reports'
  | 'settings'
  | 'security'
  | 'notifications'
  | 'support'
  | 'roles'
  | 'audit';

const ADMIN_NAV: Array<{ id: AdminModule; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'members', label: 'All Members', icon: Users },
  { id: 'ids', label: 'All IDs', icon: Layers },
  { id: 'packages', label: 'Packages', icon: Package },
  { id: 'payments', label: 'Payment Verification', icon: CreditCard },
  { id: 'bep20', label: 'BEP20 Wallet Settings', icon: Wallet },
  { id: 'qr', label: 'QR Code Management', icon: QrCode },
  { id: 'referrals', label: 'Referral Management', icon: Link2 },
  { id: 'genealogy', label: 'Genealogy Management', icon: GitBranch },
  { id: 'roi-manage', label: 'ROI Management', icon: Activity },
  { id: 'roi-history', label: 'ROI Payout History', icon: Receipt },
  { id: 'direct-commission', label: 'Direct Commission', icon: TrendingUp },
  { id: 'level-commission', label: 'Level Commission', icon: TrendingUp },
  { id: 'level-unlocks', label: 'Level Unlock History', icon: Unlock },
  { id: 'ranks', label: 'Rank Management', icon: Award },
  { id: 'tokens', label: 'Token Management', icon: Coins },
  { id: 'wallets', label: 'Wallet Management', icon: Wallet },
  { id: 'withdrawals', label: 'Withdrawal Requests', icon: CreditCard },
  { id: 'transactions', label: 'Transactions', icon: History },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Website & Plan Settings', icon: Settings },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'support', label: 'Support Tickets', icon: LifeBuoy },
  { id: 'roles', label: 'Admin Roles', icon: Shield },
  { id: 'audit', label: 'Audit Logs', icon: Globe },
];

interface AdminPanelProps {
  admin: AdminUser;
  onLogout: () => void;
  onGoHome: () => void;
  onUseMemberMode?: () => void;
}

export function AdminPanel({ admin, onLogout, onGoHome, onUseMemberMode }: AdminPanelProps) {
  const [mod, setMod] = useState<AdminModule>('dashboard');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<PlatformSettings | null>(null);

  // Payment review
  const [rejectModalId, setRejectModalId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [withdrawRejectId, setWithdrawRejectId] = useState<string | null>(null);
  const [withdrawRejectReason, setWithdrawRejectReason] = useState('');

  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // ROI batch runner
  const [roiPeriod, setRoiPeriod] = useState(currentPeriodKey());
  const [roiBusy, setRoiBusy] = useState(false);

  // Genealogy state
  const [treeData, setTreeData] = useState<GenealogyNode | null>(null);
  const [treeRoot, setTreeRoot] = useState<string>('');
  const [treeRoots, setTreeRoots] = useState<Array<{ idCode: string; memberName: string; memberCode: string }>>([]);

  // Wallet adjustment
  const [adjUserId, setAdjUserId] = useState('');
  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjUnit, setAdjUnit] = useState<'USD' | 'TOKEN'>('USD');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjNote, setAdjNote] = useState('');

  // Admin role creation
  const [roleName, setRoleName] = useState('');
  const [roleEmail, setRoleEmail] = useState('');
  const [rolePass, setRolePass] = useState('');
  const [roleType, setRoleType] = useState<'super_admin' | 'finance_admin' | 'support_admin'>('finance_admin');

  // Support replies
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const loadAdmin = useCallback(async () => {
    try {
      const res = await apiFetch<AdminDashboardData>('/api/admin/dashboard');
      setData(res);
      setSettingsDraft(structuredClone(res.settings));
      if (res.users.length > 0 && !adjUserId) {
        setAdjUserId(res.users[0].id);
      }
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load admin data.' });
    } finally {
      setLoading(false);
    }
  }, [adjUserId]);

  const loadAdminGenealogy = useCallback(async (root?: string) => {
    try {
      const qs = root ? `?rootIdCode=${encodeURIComponent(root)}` : '';
      const res = await apiFetch<{
        tree: GenealogyNode | null;
        roots: Array<{ idCode: string; memberName: string; memberCode: string }>;
        currentRoot?: string;
      }>(`/api/admin/genealogy${qs}`);
      setTreeData(res.tree);
      setTreeRoots(res.roots);
      if (res.currentRoot) setTreeRoot(res.currentRoot);
    } catch {
      // handled cleanly
    }
  }, []);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  useEffect(() => {
    if (mod === 'genealogy') {
      loadAdminGenealogy(treeRoot || undefined);
    }
  }, [mod, loadAdminGenealogy, treeRoot]);

  async function saveSettings(patch?: Partial<PlatformSettings>) {
    if (!settingsDraft) return;
    setBanner(null);
    try {
      const payload = patch ? { ...settingsDraft, ...patch } : settingsDraft;
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setBanner({ type: 'ok', text: 'Configuration saved and applied to live engine.' });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save settings.' });
    }
  }

  async function handleApprovePayment(id: string) {
    setBanner(null);
    try {
      const res = await apiFetch<{ totalDirectDistributed: number; totalFlashAmount: number; node: { idCode: string } }>(
        `/api/admin/payments/${id}/approve`,
        { method: 'POST' }
      );
      setBanner({
        type: 'ok',
        text: `Approved & activated ${res.node.idCode}. Direct commission distributed: ${formatUsdPrecise(res.totalDirectDistributed)}. Flash reserve: ${formatUsdPrecise(res.totalFlashAmount)}.`,
      });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Approval failed.' });
    }
  }

  async function handleRejectPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectModalId) return;
    setBanner(null);
    try {
      await apiFetch(`/api/admin/payments/${rejectModalId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      setRejectModalId(null);
      setRejectReason('');
      setBanner({ type: 'ok', text: 'Payment rejected and member notified.' });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Rejection failed.' });
    }
  }

  async function handleApproveWithdrawal(id: string) {
    setBanner(null);
    try {
      await apiFetch(`/api/admin/withdrawals/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Approved by administrator.' }),
      });
      setBanner({ type: 'ok', text: 'Withdrawal approved. Complete the actual payout to the member using the displayed destination details.' });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Withdrawal approval failed.' });
    }
  }

  async function handleRejectWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    if (!withdrawRejectId) return;
    setBanner(null);
    try {
      await apiFetch(`/api/admin/withdrawals/${withdrawRejectId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: withdrawRejectReason }),
      });
      setWithdrawRejectId(null);
      setWithdrawRejectReason('');
      setBanner({ type: 'ok', text: 'Withdrawal rejected and the reserved amount returned to the member wallet.' });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Withdrawal rejection failed.' });
    }
  }

  async function handleRunRoiBatch(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setRoiBusy(true);
    try {
      const res = await apiFetch<{
        summary: {
          periodKey: string;
          payoutDate: string;
          processedIds: number;
          skippedDuplicate: number;
          totalRoiCredited: number;
          totalLevelIncomeCredited: number;
          totalLevelFlash: number;
          totalLockedMissed: number;
        };
      }>('/api/admin/roi/run', {
        method: 'POST',
        body: JSON.stringify({ periodKey: roiPeriod }),
      });
      const s = res.summary;
      setBanner({
        type: 'ok',
        text: `ROI Batch ${s.periodKey} (${s.payoutDate}): ${s.processedIds} IDs credited (${formatUsdPrecise(s.totalRoiCredited)} ROI, ${formatUsdPrecise(s.totalLevelIncomeCredited)} Level Income, ${formatUsdPrecise(s.totalLevelFlash)} Flash, ${formatUsdPrecise(s.totalLockedMissed)} Locked Withheld). Duplicates skipped: ${s.skippedDuplicate}.`,
      });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'ROI batch failed.' });
    } finally {
      setRoiBusy(false);
    }
  }

  async function handleWalletAdjust(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await apiFetch('/api/admin/wallets/adjust', {
        method: 'POST',
        body: JSON.stringify({
          userId: adjUserId,
          direction: adjDirection,
          unit: adjUnit,
          amount: Number(adjAmount),
          note: adjNote,
        }),
      });
      setAdjAmount('');
      setAdjNote('');
      setBanner({ type: 'ok', text: 'Wallet adjustment recorded in permanent ledger.' });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Adjustment failed.' });
    }
  }

  async function handleQrUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !settingsDraft) return;
    if (file.size > 2 * 1024 * 1024) {
      setBanner({ type: 'err', text: 'QR image must be under 2 MB.' });
      return;
    }
    const url = await readFileAsDataUrl(file);
    setSettingsDraft({ ...settingsDraft, bep20QrDataUrl: url });
  }

  async function handleAddRole(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await apiFetch('/api/admin/roles', {
        method: 'POST',
        body: JSON.stringify({
          fullName: roleName,
          email: roleEmail,
          password: rolePass,
          role: roleType,
        }),
      });
      setRoleName('');
      setRoleEmail('');
      setRolePass('');
      setBanner({ type: 'ok', text: 'Administrator account created.' });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create role.' });
    }
  }

  async function handleTicketReply(ticketId: string, status: 'answered' | 'closed') {
    const body = (replyText[ticketId] || '').trim();
    if (!body) return;
    setBanner(null);
    try {
      await apiFetch(`/api/admin/support/${ticketId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ body, status }),
      });
      setReplyText((prev) => ({ ...prev, [ticketId]: '' }));
      setBanner({ type: 'ok', text: 'Reply sent to member.' });
      await loadAdmin();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Reply failed.' });
    }
  }

  async function handleExport(kind: 'members' | 'payments' | 'roi' | 'commissions') {
    try {
      await downloadProtectedCsv(`/api/admin/reports/${kind}`, `avenjaunity-${kind}.csv`);
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Export failed.' });
    }
  }

  if (loading || !data || !settingsDraft) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading Super Admin Control Center...
      </div>
    );
  }

  const statCards = [
    { label: 'Total Registered Users', value: formatNumber(data.stats.totalRegisteredUsers) },
    { label: 'Total Active Users', value: formatNumber(data.stats.totalActiveUsers) },
    { label: 'Total Investment IDs', value: formatNumber(data.stats.totalInvestmentIds) },
    { label: 'Total Active IDs', value: formatNumber(data.stats.totalActiveIds) },
    { label: 'Total Business', value: formatUsd(data.stats.totalBusiness), accent: 'emerald' as const },
    { label: 'Total Payments', value: formatNumber(data.stats.totalPayments) },
    { label: 'Pending Payments', value: formatNumber(data.stats.pendingPayments), accent: 'amber' as const },
    { label: 'Approved Payments', value: formatNumber(data.stats.approvedPayments), accent: 'emerald' as const },
    { label: 'Rejected Payments', value: formatNumber(data.stats.rejectedPayments) },
    { label: 'Total ROI Distributed', value: formatUsdPrecise(data.stats.totalRoiDistributed) },
    { label: 'Total Direct Income', value: formatUsdPrecise(data.stats.totalDirectIncome) },
    { label: 'Total Level Income', value: formatUsdPrecise(data.stats.totalLevelIncome) },
    { label: 'Total Tokens Distributed', value: `${formatNumber(data.stats.totalTokensDistributed)} TKN`, accent: 'gold' as const },
  ];

  const activeNavMeta = ADMIN_NAV.find((n) => n.id === mod) || ADMIN_NAV[0];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col bg-[#050B16] text-slate-300 transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <button type="button" onClick={onGoHome}>
            <Logo tone="light" compact />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded p-1 text-slate-400 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-white/10 px-5 py-3 text-xs">
          <div className="font-semibold text-[#E0BF6A]">{admin.role.replace('_', ' ').toUpperCase()}</div>
          <div className="mt-0.5 truncate text-slate-300">{admin.email}</div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {ADMIN_NAV.filter((item) => admin.role !== 'support_admin' || ['dashboard', 'support', 'security'].includes(item.id)).map((item) => {
            const Icon = item.icon;
            const active = mod === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMod(item.id);
                  setSidebarOpen(false);
                  setBanner(null);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.id === 'payments' && data.stats.pendingPayments > 0 && (
                  <span className="ml-auto rounded bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0B172A]">
                    {data.stats.pendingPayments}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {admin.id === 'env_company_master' && onUseMemberMode && (
          <div className="border-t border-white/10 p-3">
            <button
              type="button"
              onClick={onUseMemberMode}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-3 text-xs font-bold text-white shadow-lg hover:bg-emerald-500"
            >
              <Users className="h-4 w-4" />
              Login as Member
            </button>
          </div>
        )}

        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-slate-600 lg:hidden"
              aria-label="Open admin navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate font-display text-sm font-bold text-[#0B172A]">
              Super Admin · {activeNavMeta.label}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
            <span>{data.storageMode === 'mongodb_configured' ? 'MongoDB Atlas Configured' : 'Durable Transactional Ledger'}</span>
            {admin.id === 'env_company_master' && onUseMemberMode && (
              <button type="button" onClick={onUseMemberMode} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500">
                Use as Member
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-5 sm:p-6">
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
              <button type="button" onClick={() => setBanner(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* 1. DASHBOARD */}
          {mod === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
                {statCards.map((c) => (
                  <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">{c.label}</div>
                    <div
                      className={`mt-2 font-mono text-xl font-semibold tabular-nums ${
                        c.accent === 'emerald'
                          ? 'text-emerald-700'
                          : c.accent === 'amber'
                          ? 'text-amber-700'
                          : c.accent === 'gold'
                          ? 'text-[#A67F28]'
                          : 'text-[#0B172A]'
                      }`}
                    >
                      {c.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-semibold text-slate-500">Direct Referral Flash Accounting</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[#0B172A] tabular-nums">
                    {formatUsdPrecise(data.stats.totalDirectFlash)}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Destination: {data.settings.flashTreatmentLabel}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-semibold text-slate-500">ROI Level Flash / Locked Withheld</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[#0B172A] tabular-nums">
                    {formatUsdPrecise(data.stats.totalRoiFlash)}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Tracked separately from member-credited commissions.</p>
                </div>
              </div>
            </div>
          )}

          {/* 2. ALL MEMBERS */}
          {mod === 'members' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Registered Members ({data.users.length})</h2>
              </div>
              {data.users.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No members registered yet.</p>
              ) : (
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Member ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Mobile</th>
                      <th className="px-4 py-3">Sponsor</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{u.memberCode}</td>
                        <td className="px-4 py-3 font-medium">{u.fullName}</td>
                        <td className="px-4 py-3">{u.email}</td>
                        <td className="px-4 py-3 font-mono">{u.mobile}</td>
                        <td className="px-4 py-3 font-mono text-slate-500">{u.sponsorIdCode || 'ROOT'}</td>
                        <td className="px-4 py-3 font-semibold">{statusLabel(u.status)}</td>
                        <td className="px-4 py-3 text-right">
                          <select
                            value={u.status}
                            onChange={async (e) => {
                              await apiFetch(`/api/admin/users/${u.id}/status`, {
                                method: 'PUT',
                                body: JSON.stringify({ status: e.target.value }),
                              });
                              await loadAdmin();
                            }}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                          >
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                            <option value="suspended">Suspended</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 3. ALL IDS */}
          {mod === 'ids' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">All Membership IDs & Cap Accounting ({data.userIds.length})</h2>
              </div>
              {data.userIds.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No IDs created yet.</p>
              ) : (
                <table className="w-full min-w-[980px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">ID Code</th>
                      <th className="px-4 py-3">Member</th>
                      <th className="px-4 py-3">Parent</th>
                      <th className="px-4 py-3">Package</th>
                      <th className="px-4 py-3 text-right">Investment</th>
                      <th className="px-4 py-3 text-right">2X / 3X Cap</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Remaining</th>
                      <th className="px-4 py-3">Levels</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.userIds.map((idRec) => (
                      <tr key={idRec.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{idRec.idCode}</td>
                        <td className="px-4 py-3">{idRec.memberName}</td>
                        <td className="px-4 py-3 font-mono text-slate-500">{idRec.parentIdCode || 'ROOT'}</td>
                        <td className="px-4 py-3">{idRec.packageName}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(idRec.investmentAmount, 0)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatUsd(idRec.investorCapAmount, 0)} / {formatUsd(idRec.participantCapAmount, 0)}
                          <div className="text-[10px] text-slate-400">
                            Active: {idRec.isBusinessParticipant ? '3X' : '2X'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(idRec.totalPaidTowardsCap)}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">{formatUsdPrecise(idRec.remainingCap)}</td>
                        <td className="px-4 py-3 font-mono">{idRec.unlockedLevels.length > 0 ? idRec.unlockedLevels.join(',') : '—'}</td>
                        <td className="px-4 py-3 font-semibold">{statusLabel(idRec.activationStatus)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 4. PACKAGES */}
          {mod === 'packages' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Membership Packages Configuration</h2>
              </div>
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3 text-right">Investment ($)</th>
                    <th className="px-4 py-3 text-right">Monthly ROI (%)</th>
                    <th className="px-4 py-3 text-right">Monthly Payout</th>
                    <th className="px-4 py-3">Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.packages.map((pkg) => (
                    <tr key={pkg.id}>
                      <td className="px-4 py-3 font-mono">{pkg.order}</td>
                      <td className="px-4 py-3 font-semibold">{pkg.name}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(pkg.amount, 0)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{(pkg.monthlyRoiRate * 100).toFixed(2)}%</td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">{formatUsdPrecise(pkg.amount * pkg.monthlyRoiRate)}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          aria-label={`${pkg.active ? 'Disable' : 'Activate'} ${pkg.name} package`}
                          title={pkg.active ? 'Click to disable this package' : 'Click to activate this package'}
                          onClick={async () => {
                            await apiFetch(`/api/admin/packages/${pkg.id}`, {
                              method: 'PUT',
                              body: JSON.stringify({ active: !pkg.active }),
                            });
                            await loadAdmin();
                          }}
                          className={`inline-flex min-w-[116px] items-center justify-center gap-2 rounded-full border-2 px-3.5 py-2 text-xs font-bold shadow-sm transition-all duration-150 cursor-pointer hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-offset-2 ${
                            pkg.active
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 focus:ring-emerald-500'
                              : 'border-rose-400 bg-rose-50 text-rose-700 hover:bg-rose-100 focus:ring-rose-400'
                          }`}
                        >
                          <span className={`h-2.5 w-2.5 rounded-full ring-2 ring-white ${pkg.active ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                          {pkg.active ? 'ACTIVE' : 'DISABLED'}
                          <span className="ml-0.5 text-[10px] font-medium opacity-60">↻</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 5. PAYMENT VERIFICATION */}
          {mod === 'payments' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">BEP20 Payment Verification Queue</h2>
              </div>
              {data.payments.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No payments submitted yet.</p>
              ) : (
                <table className="w-full min-w-[960px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Member / ID</th>
                      <th className="px-4 py-3">Package</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Tx Hash</th>
                      <th className="px-4 py-3">Proof</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{p.paymentReference}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{p.memberName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{p.idCode}</div>
                        </td>
                        <td className="px-4 py-3">
                          {p.packageName}
                          <div className="text-[11px] text-slate-400">{p.purpose === 'upgrade' ? 'Upgrade Cycle' : 'New ID'}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatUsdPrecise(p.amount)}</td>
                        <td className="px-4 py-3 font-mono text-[11px] max-w-[160px] truncate">{p.txHash}</td>
                        <td className="px-4 py-3">
                          {p.screenshotDataUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewImg(p.screenshotDataUrl)}
                              className="text-emerald-700 font-semibold hover:underline"
                            >
                              View Proof
                            </button>
                          ) : (
                            <span className="text-slate-400">None</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold">{statusLabel(p.status)}</td>
                        <td className="px-4 py-3 text-right">
                          {p.status === 'pending' ? (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleApprovePayment(p.id)}
                                className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectModalId(p.id);
                                  setRejectReason('');
                                }}
                                className="rounded border border-red-300 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">{formatDate(p.reviewedAt)}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 6. BEP20 WALLET SETTINGS */}
          {mod === 'bep20' && (
            <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#0B172A]">BEP20 Receiving Wallet Settings</h2>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">BEP20 Wallet Address</label>
                <input
                  type="text"
                  value={settingsDraft.bep20WalletAddress}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, bep20WalletAddress: e.target.value })}
                  placeholder="0x..."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Supported Payment Asset</label>
                <input
                  type="text"
                  value={settingsDraft.bep20AssetLabel}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, bep20AssetLabel: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Payment Instructions</label>
                <textarea
                  rows={3}
                  value={settingsDraft.paymentInstructions}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, paymentInstructions: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Confirmation Rules</label>
                <textarea
                  rows={3}
                  value={settingsDraft.paymentConfirmationRules}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, paymentConfirmationRules: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => saveSettings()}
                className="rounded-lg bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Save BEP20 Settings
              </button>
            </div>
          )}

          {/* 7. QR CODE MANAGEMENT */}
          {mod === 'qr' && (
            <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-[#0B172A]">BEP20 QR Code Management</h2>
              <div className="flex justify-center">
                <QrCodeDisplay
                  address={settingsDraft.bep20WalletAddress}
                  customQrDataUrl={settingsDraft.bep20QrDataUrl}
                  size={200}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Upload Custom QR Code Image (Optional — otherwise generated dynamically from wallet address)
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleQrUpload}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0B172A] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => saveSettings()}
                  className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Save QR Code
                </button>
                {settingsDraft.bep20QrDataUrl && (
                  <button
                    type="button"
                    onClick={() => saveSettings({ bep20QrDataUrl: null })}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Use Auto-Generated QR
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 8. REFERRAL MANAGEMENT */}
          {mod === 'referrals' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Referral Relationships ({data.referrals.length})</h2>
              </div>
              {data.referrals.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No referral links activated yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Sponsor ID</th>
                      <th className="px-4 py-3">Sponsor Member</th>
                      <th className="px-4 py-3">Referred ID</th>
                      <th className="px-4 py-3">Referred Member</th>
                      <th className="px-4 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.referrals.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{r.sponsorIdCode}</td>
                        <td className="px-4 py-3 font-mono">{r.sponsorMemberCode}</td>
                        <td className="px-4 py-3 font-mono text-emerald-700">{r.referredIdCode}</td>
                        <td className="px-4 py-3 font-mono">{r.referredMemberCode}</td>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 9. GENEALOGY MANAGEMENT */}
          {mod === 'genealogy' && (
            <div className="space-y-4">
              {treeRoots.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-700">Top-Level Roots:</span>
                  {treeRoots.map((r) => (
                    <button
                      key={r.idCode}
                      type="button"
                      onClick={() => {
                        setTreeRoot(r.idCode);
                        loadAdminGenealogy(r.idCode);
                      }}
                      className={`rounded-md border px-2.5 py-1 font-mono ${
                        treeRoot === r.idCode
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {r.idCode} ({r.memberName})
                    </button>
                  ))}
                </div>
              )}
              <GenealogyTree
                tree={treeData}
                currentRoot={treeRoot}
                packages={data.packages}
                onSelectRoot={(code) => {
                  setTreeRoot(code);
                  loadAdminGenealogy(code);
                }}
                onRefresh={() => {
                  loadAdmin();
                  loadAdminGenealogy(treeRoot);
                }}
                mode="admin"
              />
            </div>
          )}

          {/* 10. ROI MANAGEMENT */}
          {mod === 'roi-manage' && (
            <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#0B172A]">Monthly ROI Payout Execution</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Computes <strong>{(data.settings.monthlyRoiRate * 100).toFixed(2)}%</strong> ROI for every active ID and credits on the exact <strong>last calendar date</strong> of the selected month. Enforces 2X investor / 3X participant caps automatically and distributes 10-level ROI-based commissions strictly to unlocked upline levels. Duplicate runs for the same period are safely skipped.
              </p>
              <form onSubmit={handleRunRoiBatch} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Billing Period (YYYY-MM)</label>
                  <input
                    type="month"
                    required
                    value={roiPeriod}
                    onChange={(e) => setRoiPeriod(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={roiBusy}
                  className="rounded-lg bg-[#0B172A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#11223D] disabled:opacity-60"
                >
                  {roiBusy ? 'Executing Monthly ROI...' : `Run Monthly ROI Batch (${roiPeriod})`}
                </button>
              </form>
            </div>
          )}

          {/* 11. ROI PAYOUT HISTORY */}
          {mod === 'roi-history' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">ROI Payout History ({data.roiLedger.length})</h2>
              </div>
              {data.roiLedger.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No monthly ROI payouts have been executed yet.</p>
              ) : (
                <table className="w-full min-w-[820px] text-left text-xs">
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
                        <td className="px-4 py-3">{r.capType === '3X_PARTICIPANT' ? '3X Participant' : '2X Investor'}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(r.capRemainingAfter)}</td>
                        <td className="px-4 py-3 font-semibold">{statusLabel(r.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 12 & 13. DIRECT & LEVEL COMMISSIONS + FLASH */}
          {(mod === 'direct-commission' || mod === 'level-commission') && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">
                    {mod === 'direct-commission' ? 'Credited Direct Referral Income' : 'Credited ROI Level Income'}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                    {formatUsdPrecise(
                      mod === 'direct-commission' ? data.stats.totalDirectIncome : data.stats.totalLevelIncome
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Flash / Unfilled / Withheld Reserve</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[#A67F28] tabular-nums">
                    {formatUsdPrecise(
                      mod === 'direct-commission' ? data.stats.totalDirectFlash : data.stats.totalRoiFlash
                    )}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[860px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">From ID</th>
                      <th className="px-4 py-3">To ID / Flash</th>
                      <th className="px-4 py-3">Level</th>
                      <th className="px-4 py-3 text-right">Base</th>
                      <th className="px-4 py-3 text-right">Rate</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Destination</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.commissionLedger
                      .filter((c) =>
                        mod === 'direct-commission'
                          ? c.sourceType === 'direct_referral'
                          : c.sourceType === 'roi_level'
                      )
                      .map((c) => (
                        <tr key={c.id}>
                          <td className="px-4 py-3 text-slate-500">{formatDateTime(c.createdAt)}</td>
                          <td className="px-4 py-3 font-semibold">
                            <span
                              className={
                                c.entryType === 'credit'
                                  ? 'text-emerald-700'
                                  : c.entryType === 'flash'
                                  ? 'text-[#A67F28]'
                                  : 'text-slate-500'
                              }
                            >
                              {c.entryType === 'credit' ? 'Credited' : c.entryType === 'flash' ? 'FLASH' : 'Locked Withheld'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono">{c.fromIdCode}</td>
                          <td className="px-4 py-3 font-mono">{c.toIdCode || 'FLASH'}</td>
                          <td className="px-4 py-3">L{c.level}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(c.baseAmount)}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{c.percentage}%</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatUsdPrecise(c.commissionAmount)}</td>
                          <td className="px-4 py-3 text-slate-500 max-w-[180px] truncate">{c.accountingDestination}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 14. LEVEL UNLOCK HISTORY */}
          {mod === 'level-unlocks' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Level Unlock Qualification History</h2>
              </div>
              {data.levelQualifications.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No qualification events recorded yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">ID Code</th>
                      <th className="px-4 py-3">Tier Reached</th>
                      <th className="px-4 py-3">Levels Unlocked</th>
                      <th className="px-4 py-3 text-right">Volume at Unlock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.levelQualifications.map((q) => (
                      <tr key={q.id}>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(q.achievedAt)}</td>
                        <td className="px-4 py-3 font-mono font-semibold">{q.idCode}</td>
                        <td className="px-4 py-3">{q.tierLabel}</td>
                        <td className="px-4 py-3 font-mono text-emerald-700">L{q.unlockedLevels.join(', L')}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(q.businessVolumeAtUnlock)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 15. RANK MANAGEMENT */}
          {mod === 'ranks' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Configure Rank Thresholds & Token Rewards</h2>
                <div className="space-y-3">
                  {settingsDraft.ranks.map((r, idx) => (
                    <div key={r.rank} className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-center">
                      <div className="font-display font-bold text-[#0B172A]">{r.rank}</div>
                      <div>
                        <label className="text-[11px] text-slate-500">Team Business Required ($)</label>
                        <input
                          type="number"
                          value={r.teamBusinessRequired}
                          onChange={(e) => {
                            const next = [...settingsDraft.ranks];
                            next[idx] = { ...r, teamBusinessRequired: Number(e.target.value) };
                            setSettingsDraft({ ...settingsDraft, ranks: next });
                          }}
                          className="w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500">One-Time Token Reward</label>
                        <input
                          type="number"
                          value={r.tokenReward}
                          onChange={(e) => {
                            const next = [...settingsDraft.ranks];
                            next[idx] = { ...r, tokenReward: Number(e.target.value) };
                            setSettingsDraft({ ...settingsDraft, ranks: next });
                          }}
                          className="w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => saveSettings()}
                  className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Save Rank Rules
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h3 className="font-display text-sm font-bold text-[#0B172A]">Rank Achievements ({data.rankAchievements.length})</h3>
                </div>
                {data.rankAchievements.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No ranks achieved yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Member</th>
                        <th className="px-4 py-3">Rank</th>
                        <th className="px-4 py-3 text-right">Team Business</th>
                        <th className="px-4 py-3 text-right">Tokens Credited</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.rankAchievements.map((a) => (
                        <tr key={a.id}>
                          <td className="px-4 py-3 text-slate-500">{formatDate(a.achievedAt)}</td>
                          <td className="px-4 py-3 font-mono font-semibold">{a.memberCode}</td>
                          <td className="px-4 py-3 font-bold text-[#A67F28]">{a.rank}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsd(a.teamBusinessAtAchievement)}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">{formatNumber(a.tokenReward)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* MEMBER WITHDRAWAL REQUESTS */}
          {mod === 'withdrawals' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Member Withdrawal Requests ({data.withdrawalRequests.length})</h2>
                <span className="text-xs text-slate-500">{data.withdrawalRequests.filter((w) => w.status === 'pending').length} pending review</span>
              </div>
              {data.withdrawalRequests.length === 0 ? <p className="p-6 text-sm text-slate-500">No withdrawal requests submitted.</p> : (
                <table className="w-full min-w-[980px] text-left text-xs">
                  <thead><tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600"><th className="px-4 py-3">Date</th><th className="px-4 py-3">Member</th><th className="px-4 py-3 text-right">Requested</th><th className="px-4 py-3 text-right">Admin charge (5%)</th><th className="px-4 py-3 text-right">Net payout</th><th className="px-4 py-3 text-right">Balance at Request</th><th className="px-4 py-3">Payout Method</th><th className="px-4 py-3">Destination</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Member Note</th><th className="px-4 py-3">Action</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{data.withdrawalRequests.map((w) => (
                    <tr key={w.id}>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(w.createdAt)}</td>
                      <td className="px-4 py-3 font-mono font-semibold">{w.memberCode}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{formatUsdPrecise(w.amount)}</td>
                      <td className="px-4 py-3 text-right font-mono text-amber-700">{formatUsdPrecise(w.adminCharge ?? w.amount * 0.05)}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">{formatUsdPrecise(w.netAmount ?? w.amount * 0.95)}</td>
                      <td className="px-4 py-3 text-right font-mono">{w.availableBalanceAtRequest != null ? formatUsdPrecise(w.availableBalanceAtRequest) : '—'}</td>
                      <td className="px-4 py-3">{w.payoutMethod}</td>
                      <td className="px-4 py-3 max-w-[240px] break-all"><div>{w.payoutAddress}</div>{w.walletQrImageDataUrl && <a href={w.walletQrImageDataUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-blue-700 underline">View wallet QR screenshot</a>}</td>
                      <td className="px-4 py-3 font-semibold">{w.status}</td>
                      <td className="px-4 py-3">{w.memberNote || '—'}{w.adminNote && <div className="mt-1 text-slate-500">Admin: {w.adminNote}</div>}</td>
                      <td className="px-4 py-3">
                        {w.status === 'pending' && (admin.role === 'super_admin' || admin.role === 'finance_admin') ? <div className="flex gap-2">
                          <button type="button" onClick={() => handleApproveWithdrawal(w.id)} className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white">Approve</button>
                          <button type="button" onClick={() => { setWithdrawRejectId(w.id); setWithdrawRejectReason(''); }} className="rounded bg-red-600 px-3 py-1.5 font-semibold text-white">Reject</button>
                        </div> : w.status === 'pending' ? <span className="text-amber-700">Finance review required</span> : <span className="text-slate-500">Reviewed</span>}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </div>
          )}

          {/* 16 & 17. TOKEN & WALLET MANAGEMENT */}
          {(mod === 'tokens' || mod === 'wallets') && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Manual Ledger Adjustment</h2>
                <form onSubmit={handleWalletAdjust} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5">
                  <select
                    value={adjUserId}
                    onChange={(e) => setAdjUserId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {data.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.memberCode} — {u.fullName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={adjDirection}
                    onChange={(e) => setAdjDirection(e.target.value === 'debit' ? 'debit' : 'credit')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="credit">Credit</option>
                    <option value="debit">Debit</option>
                  </select>
                  <select
                    value={adjUnit}
                    onChange={(e) => setAdjUnit(e.target.value === 'TOKEN' ? 'TOKEN' : 'USD')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="USD">USD</option>
                    <option value="TOKEN">TOKEN</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    placeholder="Amount"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={adjNote}
                    onChange={(e) => setAdjNote(e.target.value)}
                    placeholder="Reason / Note"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <div className="sm:col-span-5">
                    <button
                      type="submit"
                      disabled={!adjUserId}
                      className="rounded-lg bg-[#0B172A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#11223D] disabled:opacity-50"
                    >
                      Post Ledger Entry
                    </button>
                  </div>
                </form>
              </div>

              {mod === 'wallets' ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Member</th>
                        <th className="px-4 py-3 text-right">ROI</th>
                        <th className="px-4 py-3 text-right">Direct</th>
                        <th className="px-4 py-3 text-right">Level</th>
                        <th className="px-4 py-3 text-right">Available</th>
                        <th className="px-4 py-3 text-right">Pending</th>
                        <th className="px-4 py-3 text-right">Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.wallets.map((w) => (
                        <tr key={w.id || w.memberCode}>
                          <td className="px-4 py-3 font-mono font-semibold">{w.memberCode}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(w.roiBalance)}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(w.directIncomeBalance)}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUsdPrecise(w.levelIncomeBalance)}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">{formatUsdPrecise(w.availableBalance)}</td>
                          <td className="px-4 py-3 text-right font-mono text-amber-700 tabular-nums">{formatUsdPrecise(w.pendingBalance)}</td>
                          <td className="px-4 py-3 text-right font-mono text-[#A67F28] tabular-nums">{formatNumber(w.tokenBalance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Member</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Description</th>
                        <th className="px-4 py-3 text-right">Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.tokens.map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-3 text-slate-500">{formatDateTime(t.createdAt)}</td>
                          <td className="px-4 py-3 font-mono font-semibold">{t.memberCode}</td>
                          <td className="px-4 py-3">{t.type.replace(/_/g, ' ')}</td>
                          <td className="px-4 py-3">{t.description}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-[#A67F28] tabular-nums">{formatNumber(t.tokens)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 18. TRANSACTIONS */}
          {mod === 'transactions' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Global Accounting Ledger ({data.walletTransactions.length})</h2>
              </div>
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3">Transaction ID</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Type</th>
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
                      <td className="px-4 py-3 font-mono">{tx.memberCode}</td>
                      <td className="px-4 py-3">{incomeTypeLabel(tx.incomeType)}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{tx.referenceId}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {tx.unit === 'TOKEN' ? `${formatNumber(tx.amount)} TKN` : formatUsdPrecise(tx.amount)}
                      </td>
                      <td className="px-4 py-3 font-semibold">{statusLabel(tx.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 19. REPORTS (Real CSV Exports) */}
          {mod === 'reports' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {([
                { id: 'members', label: 'Members Directory CSV', desc: 'All registered accounts, sponsor links, and statuses.' },
                { id: 'payments', label: 'Payments Verification CSV', desc: 'All BEP20 payment references, hashes, and review states.' },
                { id: 'roi', label: 'Monthly ROI Ledger CSV', desc: 'Period-by-period ROI payouts, caps, and remaining limits.' },
                { id: 'commissions', label: 'Commissions & Flash CSV', desc: 'Direct referral, ROI level, Flash, and locked entries.' },
              ] as const).map((rep) => (
                <div key={rep.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B172A]">{rep.label}</h3>
                    <p className="mt-1.5 text-xs text-slate-500">{rep.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExport(rep.id)}
                    className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B172A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#11223D]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </button>
                </div>
              ))}
            </div>
          )}

          {mod === 'security' && <SecurityCenter isSuperAdmin={admin.role === 'super_admin'} />}

          {/* 20. WEBSITE & PLAN SETTINGS (ALL PERCENTAGES & THRESHOLDS CONFIGURABLE) */}
          {mod === 'settings' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                <h2 className="font-display text-lg font-bold text-[#0B172A]">Website & Core MLM Parameters</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Site Name</label>
                    <input
                      type="text"
                      value={settingsDraft.siteName}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, siteName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Support Email</label>
                    <input
                      type="email"
                      value={settingsDraft.supportEmail}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, supportEmail: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Contact Phone</label>
                    <input
                      type="text"
                      value={settingsDraft.contactPhone}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, contactPhone: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Monthly ROI Rate (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={Number((settingsDraft.monthlyRoiRate * 100).toFixed(2))}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, monthlyRoiRate: Number(e.target.value) / 100 })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Investor Cap Multiplier (X)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={settingsDraft.investorCapMultiplier}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, investorCapMultiplier: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Participant Cap Multiplier (X)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={settingsDraft.participantCapMultiplier}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, participantCapMultiplier: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Max IDs per User (0 = Unlimited)</label>
                    <input
                      type="number"
                      min="0"
                      value={settingsDraft.maxIdsPerUser}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, maxIdsPerUser: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Flash Accounting Destination Label</label>
                    <input
                      type="text"
                      value={settingsDraft.flashTreatmentLabel}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, flashTreatmentLabel: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {/* 10-Level Direct Referral Rates */}
                <div>
                  <h3 className="text-xs font-bold text-[#0B172A]">Direct Referral Commission Rates (Levels 1–10, %)</h3>
                  <div className="mt-2 grid grid-cols-5 gap-2 sm:grid-cols-10">
                    {settingsDraft.directReferralRates.map((rate, i) => (
                      <div key={`dr-${i}`}>
                        <label className="block text-[10px] font-mono text-slate-500">L{i + 1}</label>
                        <input
                          type="number"
                          step="0.1"
                          value={rate}
                          onChange={(e) => {
                            const next = [...settingsDraft.directReferralRates];
                            next[i] = Number(e.target.value);
                            setSettingsDraft({ ...settingsDraft, directReferralRates: next });
                          }}
                          className="w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* 10-Level ROI-Based Commission Rates */}
                <div>
                  <h3 className="text-xs font-bold text-[#0B172A]">ROI-Based Level Income Rates (Levels 1–10, % of ROI)</h3>
                  <div className="mt-2 grid grid-cols-5 gap-2 sm:grid-cols-10">
                    {settingsDraft.roiLevelRates.map((rate, i) => (
                      <div key={`rr-${i}`}>
                        <label className="block text-[10px] font-mono text-slate-500">L{i + 1}</label>
                        <input
                          type="number"
                          step="0.1"
                          value={rate}
                          onChange={(e) => {
                            const next = [...settingsDraft.roiLevelRates];
                            next[i] = Number(e.target.value);
                            setSettingsDraft({ ...settingsDraft, roiLevelRates: next });
                          }}
                          className="w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => saveSettings()}
                  className="rounded-lg bg-emerald-700 px-6 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Save All Plan & Website Settings
                </button>
              </div>
            </div>
          )}

          {/* 21. NOTIFICATIONS */}
          {mod === 'notifications' && (
            <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
              {data.notifications.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No admin notifications yet.</p>
              ) : (
                data.notifications.map((n) => (
                  <div key={n.id} className="p-4 text-xs">
                    <div className="font-bold text-[#0B172A]">{n.title}</div>
                    <p className="mt-0.5 text-slate-600">{n.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 22. SUPPORT TICKETS & CONTACT INQUIRIES */}
          {mod === 'support' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Member Support Tickets</h2>
                {data.supportTickets.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">No tickets open.</p>
                ) : (
                  data.supportTickets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="font-bold text-[#0B172A]">{t.subject} ({t.memberCode})</span>
                        <span className="font-semibold text-emerald-700">{statusLabel(t.status)}</span>
                      </div>
                      <p className="text-xs text-slate-600">{t.message}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={replyText[t.id] || ''}
                          onChange={(e) => setReplyText((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          placeholder="Write reply..."
                          className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleTicketReply(t.id, 'answered')}
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTicketReply(t.id, 'closed')}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-3">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Public Contact Inquiries ({data.contactInquiries.length})</h2>
                {data.contactInquiries.map((inq) => (
                  <div key={inq.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                    <div className="font-bold text-[#0B172A]">{inq.subject} — {inq.fullName} ({inq.email})</div>
                    <p className="mt-1 text-slate-600">{inq.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 23. ADMIN ROLES */}
          {mod === 'roles' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Create Administrator Role</h2>
                <form onSubmit={handleAddRole} className="mt-4 space-y-3">
                  <input
                    type="text"
                    required
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    required
                    value={roleEmail}
                    onChange={(e) => setRoleEmail(e.target.value)}
                    placeholder="Admin Email"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={rolePass}
                    onChange={(e) => setRolePass(e.target.value)}
                    placeholder="Password (min 10 chars)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={roleType}
                    onChange={(e) => setRoleType(e.target.value as 'super_admin' | 'finance_admin' | 'support_admin')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="finance_admin">Finance Admin</option>
                    <option value="support_admin">Support Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                  <button type="submit" className="w-full rounded-lg bg-[#0B172A] px-4 py-2 text-xs font-semibold text-white">
                    Add Administrator
                  </button>
                </form>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
                <h2 className="font-display text-base font-bold text-[#0B172A]">Active Administrators ({data.admins.length})</h2>
                <div className="mt-4 divide-y divide-slate-100 text-xs">
                  {data.admins.map((a) => (
                    <div key={a.id} className="flex items-center justify-between py-3">
                      <div>
                        <div className="font-semibold text-[#0B172A]">{a.fullName}</div>
                        <div className="text-slate-500">{a.email}</div>
                      </div>
                      <span className="font-mono font-semibold text-emerald-700">{a.role}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 24. AUDIT LOGS */}
          {mod === 'audit' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-[#0B172A]">System Audit Logs ({data.auditLogs.length})</h2>
              </div>
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                      <td className="px-4 py-3 font-mono">{log.actorLabel}</td>
                      <td className="px-4 py-3 font-semibold text-[#0B172A]">{log.action}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{log.targetId}</td>
                      <td className="px-4 py-3 text-slate-600">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>

      {/* Reject Payment Reason Modal */}
      {withdrawRejectId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleRejectWithdrawal} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-[#0B172A]">Reject Withdrawal</h2>
            <label className="mt-4 block text-xs font-semibold text-slate-600">Reason (required)
              <textarea required maxLength={300} value={withdrawRejectReason} onChange={(e) => setWithdrawRejectReason(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" rows={3} />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setWithdrawRejectId(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white">Confirm Rejection</button>
            </div>
          </form>
        </div>
      )}

      {rejectModalId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050B16]/70 p-4">
          <form onSubmit={handleRejectPayment} className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#0B172A]">Reject BEP20 Payment</h3>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="State rejection reason (e.g., hash not found on BSCScan, mismatched amount)..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalId(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Screenshot Preview Modal */}
      {previewImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050B16]/85 p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-auto rounded-xl bg-white p-3">
            <button
              type="button"
              onClick={() => setPreviewImg(null)}
              className="absolute right-3 top-3 rounded-full bg-black/70 p-1.5 text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <img src={previewImg} alt="BEP20 payment screenshot" className="max-h-[82vh] w-auto rounded-lg object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
