import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  UserPlus,
  X,
  ZoomIn,
  ZoomOut,
  ArrowUp,
} from 'lucide-react';
import type { GenealogyNode, PackageItem } from '../types.ts';
import { formatDate, formatUsd, formatUsdPrecise, statusLabel } from '../lib/format.ts';
import { apiFetch } from '../lib/api.ts';

interface GenealogyTreeProps {
  tree: GenealogyNode | null;
  ownIds?: string[];
  currentRoot?: string;
  upline?: Array<{
    idCode: string;
    memberCode: string;
    memberName: string;
    packageName: string;
    activationStatus: string;
  }>;
  packages: PackageItem[];
  onSelectRoot: (idCode: string) => void;
  onRefresh: () => void;
  mode: 'member' | 'admin';
}

function collectAllIds(node: GenealogyNode | null, out: string[] = []): string[] {
  if (!node) return out;
  out.push(node.idCode);
  for (const child of node.children) collectAllIds(child, out);
  return out;
}

export function GenealogyTree({
  tree,
  ownIds = [],
  currentRoot,
  upline = [],
  packages,
  onSelectRoot,
  onRefresh,
  mode,
}: GenealogyTreeProps) {
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProfile, setSelectedProfile] = useState<GenealogyNode | null>(null);
  const [addParentCode, setAddParentCode] = useState<string | null>(null);

  // Add member modal form (opens when clicking any empty position!)
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [packageId, setPackageId] = useState(packages[4]?.id || packages[0]?.id || 'pkg_gold');
  const [busy, setBusy] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const allNodeIds = useMemo(() => collectAllIds(tree, []), [tree]);

  function toggleCollapse(idCode: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(idCode)) next.delete(idCode);
      else next.add(idCode);
      return next;
    });
  }

  function expandAll() {
    setCollapsed(new Set());
  }

  function collapseAll() {
    setCollapsed(new Set(allNodeIds.filter((id) => id !== tree?.idCode)));
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!addParentCode) return;
    setFormMsg(null);
    if (password !== confirmPassword) {
      setFormMsg({ type: 'err', text: 'Passwords do not match.' });
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ user: { memberCode: string; fullName: string }; primaryId: { idCode: string } }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            mobile,
            email,
            password,
            confirmPassword,
            referralNumber: addParentCode,
            packageId,
          }),
        }
      );
      setFormMsg({
        type: 'ok',
        text: `Registered ${res.user.fullName} (${res.primaryId.idCode}) under ${addParentCode}. Payment submission required for activation.`,
      });
      setFullName('');
      setMobile('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      onRefresh();
    } catch (err) {
      setFormMsg({ type: 'err', text: err instanceof Error ? err.message : 'Registration failed.' });
    } finally {
      setBusy(false);
    }
  }

  const normalizedQuery = searchTerm.trim().toLowerCase();

  function renderNode(node: GenealogyNode, depth: number) {
    const isCollapsed = collapsed.has(node.idCode);
    const matchesSearch =
      normalizedQuery.length > 0 &&
      (node.idCode.toLowerCase().includes(normalizedQuery) ||
        node.memberName.toLowerCase().includes(normalizedQuery) ||
        node.memberCode.toLowerCase().includes(normalizedQuery));

    const isActive = node.activationStatus === 'active';
    const isCapped = node.activationStatus === 'capped';

    return (
      <div key={node.idCode} className="flex flex-col items-center">
        {/* Node Card */}
        <div
          className={`relative w-[228px] rounded-xl border bg-white p-3.5 text-left transition ${
            matchesSearch
              ? 'border-emerald-600 ring-2 ring-emerald-500/30'
              : depth === 0
              ? 'border-[#0B172A] shadow-sm'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-[#0B172A] truncate">
                {node.idCode}
              </div>
              <div className="mt-0.5 text-sm font-bold text-[#0B172A] truncate">
                {node.memberName}
              </div>
            </div>
            <span
              className={`shrink-0 text-[11px] font-semibold ${
                isActive
                  ? 'text-emerald-700'
                  : isCapped
                  ? 'text-[#A67F28]'
                  : 'text-slate-500'
              }`}
            >
              {statusLabel(node.activationStatus)}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1 border-t border-slate-100 pt-2 text-[11px]">
            <div>
              <span className="text-slate-400">Package</span>
              <div className="font-semibold text-slate-800 truncate">{node.packageName}</div>
            </div>
            <div className="text-right">
              <span className="text-slate-400">Business</span>
              <div className="font-mono font-semibold text-emerald-700 tabular-nums">
                {formatUsd(node.totalBusiness, 0)}
              </div>
            </div>
            <div>
              <span className="text-slate-400">Joined</span>
              <div className="text-slate-600">{formatDate(node.joiningDate)}</div>
            </div>
            <div className="text-right">
              <span className="text-slate-400">Directs</span>
              <div className="font-mono text-slate-700 tabular-nums">{node.directCount}</div>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => setSelectedProfile(node)}
              className="rounded px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              Profile
            </button>
            <button
              type="button"
              onClick={() => onSelectRoot(node.idCode)}
              className="rounded px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              Downline
            </button>
            <button
              type="button"
              onClick={() => toggleCollapse(node.idCode)}
              className="inline-flex items-center rounded p-1 text-slate-500 hover:bg-slate-100"
              aria-label={isCollapsed ? 'Expand branch' : 'Collapse branch'}
            >
              {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Connector + Children + Compulsory Clickable Empty Position */}
        {!isCollapsed && (
          <>
            <div className="h-6 w-px bg-slate-300" />
            <div className="relative flex items-start justify-center gap-5 pt-4">
              {/* Horizontal bridge line across children + Add Member slot */}
              {node.children.length > 0 && (
                <div className="pointer-events-none absolute top-0 left-12 right-12 h-px bg-slate-300" />
              )}

              {node.children.map((child) => (
                <div key={child.idCode} className="relative flex flex-col items-center">
                  <div className="absolute -top-4 h-4 w-px bg-slate-300" />
                  {renderNode(child, depth + 1)}
                </div>
              ))}

              {/* Compulsory Clickable Empty Position */}
              <div className="relative flex flex-col items-center">
                {node.children.length > 0 && (
                  <div className="absolute -top-4 h-4 w-px bg-slate-300" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFormMsg(null);
                    setAddParentCode(node.idCode);
                  }}
                  className="group flex h-[118px] w-[176px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-3 text-center transition hover:border-emerald-600 hover:bg-emerald-50"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 transition group-hover:border-emerald-600 group-hover:bg-emerald-600 group-hover:text-white">
                    <Plus className="h-4 w-4" />
                  </span>
                  <span className="mt-2 text-xs font-semibold text-slate-700 group-hover:text-emerald-800">
                    Add Member
                  </span>
                  <span className="mt-0.5 font-mono text-[10px] text-slate-400 group-hover:text-emerald-700">
                    Under {node.idCode}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search ID or name..."
              className="w-48 rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-emerald-600"
            />
          </div>

          {ownIds.length > 1 && (
            <select
              value={currentRoot || ownIds[0]}
              onChange={(e) => onSelectRoot(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-600"
            >
              {ownIds.map((id) => (
                <option key={id} value={id}>
                  Root: {id}
                </option>
              ))}
            </select>
          )}

          {upline.length > 0 && mode === 'member' && (
            <button
              type="button"
              onClick={() => onSelectRoot(upline[0].idCode)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Upline ({upline[0].idCode})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.12).toFixed(2))))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ZoomOut className="h-3.5 w-3.5" />
            Zoom Out
          </button>
          <span className="min-w-[44px] text-center font-mono text-xs text-slate-600 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.35, Number((z + 0.12).toFixed(2))))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            Zoom In
          </button>
          <button
            type="button"
            onClick={expandAll}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Expand
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            Collapse
          </button>
        </div>
      </div>

      {/* Upline Trail */}
      {upline.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-semibold text-slate-700">Upline Path:</span>
          {[...upline].reverse().map((u) => (
            <button
              key={u.idCode}
              type="button"
              onClick={() => onSelectRoot(u.idCode)}
              className="font-mono text-emerald-700 underline-offset-2 hover:underline"
            >
              {u.idCode} ({u.memberName})
            </button>
          ))}
        </div>
      )}

      {/* Interactive Scrollable Canvas */}
      <div className="min-h-[460px] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-8">
        {!tree ? (
          <div className="flex h-80 flex-col items-center justify-center text-center">
            <p className="text-sm font-semibold text-slate-700">No genealogy records yet</p>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Once members register, the interactive referral hierarchy will render here with clickable empty placement slots.
            </p>
          </div>
        ) : (
          <div
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
            className="inline-flex min-w-full justify-center pb-12 transition-transform duration-150"
          >
            {renderNode(tree, 0)}
          </div>
        )}
      </div>

      {/* Member Profile Modal */}
      {selectedProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050B16]/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#0B172A]">{selectedProfile.memberName}</h3>
                <p className="font-mono text-xs text-slate-500">{selectedProfile.idCode}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Member Code</span>
                <span className="font-mono font-semibold text-[#0B172A]">{selectedProfile.memberCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Package</span>
                <span className="font-semibold text-[#0B172A]">
                  {selectedProfile.packageName} ({formatUsdPrecise(selectedProfile.investmentAmount)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-semibold text-emerald-700">{statusLabel(selectedProfile.activationStatus)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Joining Date</span>
                <span>{formatDate(selectedProfile.joiningDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Business</span>
                <span className="font-mono font-semibold tabular-nums">{formatUsd(selectedProfile.totalBusiness)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payout Cap Remaining</span>
                <span className="font-mono tabular-nums">
                  {formatUsdPrecise(selectedProfile.remainingCap)} / {formatUsdPrecise(selectedProfile.activeCapAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Unlocked Levels</span>
                <span className="font-mono text-emerald-700">
                  {selectedProfile.unlockedLevels.length > 0
                    ? selectedProfile.unlockedLevels.map((l) => `L${l}`).join(', ')
                    : 'None yet'}
                </span>
              </div>
            </div>
            <div className="flex gap-2 border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  onSelectRoot(selectedProfile.idCode);
                  setSelectedProfile(null);
                }}
                className="flex-1 rounded-lg bg-[#0B172A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#11223D]"
              >
                View Downline
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddParentCode(selectedProfile.idCode);
                  setSelectedProfile(null);
                }}
                className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Add Member Below
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register New Member From Empty Tree Position Modal */}
      {addParentCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050B16]/70 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#07101F] px-5 py-4 text-white">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-emerald-400" />
                <span className="font-display text-sm font-bold">Register Under {addParentCode}</span>
              </div>
              <button
                type="button"
                onClick={() => setAddParentCode(null)}
                className="rounded p-1 text-slate-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddMember} className="space-y-3.5 p-5">
              {formMsg && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    formMsg.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {formMsg.text}
                </div>
              )}
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Selected Sponsor / Parent Position:{' '}
                <strong className="font-mono text-[#0B172A]">{addParentCode}</strong>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                />
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="Mobile Number"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                />
              </div>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min. 8)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm Password"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Initial Package</label>
                <select
                  value={packageId}
                  onChange={(e) => setPackageId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                >
                  {packages.filter((p) => p.active).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatUsdPrecise(p.amount)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddParentCode(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {busy ? 'Registering...' : 'Register Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
