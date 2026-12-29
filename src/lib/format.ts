export function formatUsd(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: Math.max(decimals, 2),
  }).format(safe);
}

export function formatUsdPrecise(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasSubCents = Math.abs(safe * 100 - Math.round(safe * 100)) > 0.001;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: hasSubCents ? 4 : 2,
  }).format(safe);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(Number.isFinite(n) ? n : 0);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function currentPeriodKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'pending_payment':
      return 'Pending Payment';
    case 'pending':
      return 'Pending';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'capped':
      return 'Cap Reached';
    case 'inactive':
      return 'Inactive';
    case 'suspended':
      return 'Suspended';
    case 'credited':
      return 'Credited';
    case 'capped_partial':
      return 'Credited (Cap Final)';
    case 'skipped_cap_reached':
      return 'Skipped (Cap)';
    case 'completed':
      return 'Completed';
    case 'open':
      return 'Open';
    case 'answered':
      return 'Answered';
    case 'closed':
      return 'Closed';
    default:
      return status.replace(/_/g, ' ');
  }
}

export function incomeTypeLabel(type: string): string {
  switch (type) {
    case 'monthly_roi':
      return 'Monthly ROI (8%)';
    case 'direct_referral':
      return 'Direct Referral';
    case 'roi_level_income':
      return 'ROI Level Income';
    case 'rank_token_reward':
      return 'Rank Token Bonus';
    case 'package_payment_pending':
      return 'Package Payment (Pending)';
    case 'package_payment_approved':
      return 'Package Activation';
    case 'package_payment_rejected':
      return 'Payment Rejected';
    case 'admin_credit':
      return 'Admin Credit';
    case 'admin_debit':
      return 'Admin Debit';
    default:
      return type.replace(/_/g, ' ');
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file.'));
      }
    };
    reader.onerror = () => reject(new Error('File read failed.'));
    reader.readAsDataURL(file);
  });
}
