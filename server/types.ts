export type UserRole = 'member' | 'admin' | 'super_admin';

export interface PackageEntity {
  id: string;
  order: number;
  name: string;
  amount: number;
  monthlyRoiRate: number; // 0.08 default
  active: boolean;
  description: string;
}

export interface UserEntity {
  id: string;
  memberCode: string; // e.g. AVJ100001
  referralNumber: string; // e.g. AVJ100001
  fullName: string;
  mobile: string;
  email: string;
  address?: string;
  panNumber?: string;
  profileImageDataUrl?: string;
  walletAddress?: string;
  walletQrImageDataUrl?: string;
  termsAcceptedAt?: string;
  authenticatorSecretEncrypted?: string;
  withdrawalBlockedUntil?: string;
  passwordHash: string;
  passwordSalt: string;
  sponsorUserId: string | null;
  sponsorMemberCode: string | null;
  sponsorIdCode: string | null; // specific UserID node code if registered from tree position
  role: 'member';
  status: 'active' | 'inactive' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface UserIdEntity {
  id: string;
  idCode: string; // e.g. AVJ100001-01
  sequence: number;
  userId: string;
  memberCode: string;
  memberName: string;
  packageId: string;
  packageName: string;
  investmentAmount: number;
  parentIdCode: string | null; // genealogy parent UserID
  parentUserId: string | null;
  sponsorIdCode: string | null; // direct sponsor UserID
  sponsorUserId: string | null;
  positionIndex: number;
  activationStatus: 'pending_payment' | 'active' | 'capped' | 'inactive';
  activatedAt: string | null;
  cycleNumber: number;
  // Separate cap accounting
  investorCapMultiplier: number; // 2
  participantCapMultiplier: number; // 3
  investorCapAmount: number; // 2X investment
  participantCapAmount: number; // 3X investment
  isBusinessParticipant: boolean; // becomes true when generating qualifying referral/team business
  activeCapAmount: number; // 2X or 3X based on qualification
  totalRoiPaid: number;
  totalCommissionPaidTowardsCap: number;
  totalPaidTowardsCap: number;
  remainingCap: number;
  capReached: boolean;
  // Business metrics
  directBusinessVolume: number;
  teamBusinessVolume: number;
  qualifyingNewBusiness: number; // drives level unlocking
  unlockedLevels: number[]; // starts with [1] once activated
  lastRoiPeriod: string | null; // YYYY-MM
  upgradeHistory: Array<{
    cycleNumber: number;
    previousPackageName: string;
    newPackageName: string;
    amount: number;
    paymentId: string;
    upgradedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralEntity {
  id: string;
  sponsorUserId: string;
  sponsorMemberCode: string;
  sponsorIdCode: string;
  referredUserId: string;
  referredMemberCode: string;
  referredIdCode: string;
  createdAt: string;
}

export interface GenealogyEntity {
  id: string;
  nodeIdCode: string;
  userId: string;
  parentIdCode: string | null;
  sponsorIdCode: string | null;
  depth: number;
  path: string[]; // ancestor idCodes from root down
  createdAt: string;
}

export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type PaymentPurpose = 'new_id' | 'upgrade';

export interface PaymentEntity {
  id: string;
  paymentReference: string; // PAY-YYYYMMDD-XXXXXX
  userId: string;
  memberCode: string;
  memberName: string;
  userIdRecordId: string;
  idCode: string;
  purpose: PaymentPurpose;
  packageId: string;
  packageName: string;
  amount: number;
  asset: string; // e.g. USDT (BEP20)
  walletAddressUsed: string;
  txHash: string;
  screenshotDataUrl: string | null;
  status: PaymentStatus;
  rejectionReason: string | null;
  reviewedByAdminId: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ROILedgerEntity {
  id: string;
  userId: string;
  memberCode: string;
  userIdRecordId: string;
  idCode: string;
  cycleNumber: number;
  periodKey: string; // YYYY-MM
  payoutDate: string; // Last calendar date of month YYYY-MM-DD
  investmentAmount: number;
  roiRate: number;
  calculatedRoi: number;
  creditedRoi: number; // clamped to remaining cap
  capLimitUsed: number;
  capRemainingAfter: number;
  capType: '2X_INVESTOR' | '3X_PARTICIPANT';
  capReachedAfter: boolean;
  status: 'credited' | 'capped_partial' | 'skipped_cap_reached';
  createdAt: string;
}

export interface CommissionLedgerEntity {
  id: string;
  sourceType: 'direct_referral' | 'roi_level';
  entryType: 'credit' | 'flash' | 'locked_missed';
  sourcePaymentId: string | null;
  sourceRoiLedgerId: string | null;
  periodKey: string | null;
  fromUserId: string;
  fromMemberCode: string;
  fromIdCode: string;
  toUserId: string | null;
  toMemberCode: string | null;
  toIdCode: string | null;
  level: number;
  baseAmount: number;
  percentage: number;
  commissionAmount: number;
  accountingDestination: string; // member_wallet or flash_reserve label
  note: string;
  createdAt: string;
}

export interface DirectIncomeEntity {
  id: string;
  commissionLedgerId: string;
  paymentId: string;
  fromIdCode: string;
  fromMemberCode: string;
  toUserId: string;
  toMemberCode: string;
  toIdCode: string;
  level: number;
  packageAmount: number;
  percentage: number;
  amount: number;
  createdAt: string;
}

export interface LevelIncomeEntity {
  id: string;
  commissionLedgerId: string;
  roiLedgerId: string;
  periodKey: string;
  fromIdCode: string;
  fromMemberCode: string;
  toUserId: string;
  toMemberCode: string;
  toIdCode: string;
  level: number;
  roiAmount: number;
  percentage: number;
  amount: number;
  createdAt: string;
}

export interface LevelQualificationEntity {
  id: string;
  userId: string;
  memberCode: string;
  userIdRecordId: string;
  idCode: string;
  tierLabel: string;
  unlockedLevels: number[];
  requiredCumulativeVolume: number;
  businessVolumeAtUnlock: number;
  sourcePaymentId: string | null;
  achievedAt: string;
}

export interface RankRule {
  rank: 'SILVER' | 'GOLD' | 'PLATINUM' | 'DIAMOND' | 'ROYAL DIAMOND';
  teamBusinessRequired: number;
  tokenReward: number;
}

export interface RankAchievementEntity {
  id: string;
  userId: string;
  memberCode: string;
  userIdRecordId: string;
  rank: RankRule['rank'];
  teamBusinessRequired: number;
  teamBusinessAtAchievement: number;
  tokenReward: number;
  achievedAt: string;
}

export interface TokenLedgerEntity {
  id: string;
  userId: string;
  memberCode: string;
  type: 'rank_reward' | 'admin_adjustment';
  tokens: number;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface WalletEntity {
  id: string;
  userId: string;
  memberCode: string;
  roiBalance: number;
  directIncomeBalance: number;
  levelIncomeBalance: number;
  tokenBalance: number;
  availableBalance: number;
  pendingBalance: number;
  totalCredited: number;
  totalDebited: number;
  updatedAt: string;
}

export interface WalletTransactionEntity {
  id: string;
  transactionId: string; // TXN-YYYYMMDD-XXXXXX
  userId: string;
  memberCode: string;
  idCode: string | null;
  walletSection: 'roi' | 'direct' | 'level' | 'token' | 'main';
  incomeType:
    | 'monthly_roi'
    | 'direct_referral'
    | 'roi_level_income'
    | 'rank_token_reward'
    | 'package_payment_pending'
    | 'package_payment_approved'
    | 'package_payment_rejected'
    | 'admin_credit'
    | 'admin_debit'
    | 'withdrawal_request'
    | 'withdrawal_refund';
  direction: 'credit' | 'debit' | 'info';
  amount: number;
  unit: 'USD' | 'TOKEN';
  referenceId: string;
  status: 'completed' | 'pending' | 'rejected';
  description: string;
  createdAt: string;
}

export interface WithdrawalRequestEntity {
  id: string;
  userId: string;
  memberCode: string;
  amount: number;
  adminCharge?: number;
  netAmount?: number;
  adminChargePercent?: number;
  availableBalanceAtRequest?: number;
  payoutMethod: string;
  payoutAddress: string;
  walletQrImageDataUrl?: string;
  memberNote: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string | null;
  reviewedByAdminId: string | null;
  reviewedAt: string | null;
  walletTransactionId: string;
  createdAt: string;
}

export type NotificationType =
  | 'registration'
  | 'new_referral'
  | 'new_id_purchase'
  | 'payment_submitted'
  | 'payment_approved'
  | 'payment_rejected'
  | 'roi_credited'
  | 'referral_income_credited'
  | 'level_income_credited'
  | 'level_unlocked'
  | 'rank_achieved'
  | 'tokens_received'
  | 'id_upgraded'
  | 'support_reply'
  | 'withdrawal_request'
  | 'withdrawal_approved'
  | 'withdrawal_rejected';

export interface NotificationEntity {
  id: string;
  userId: string | 'ADMIN';
  type: NotificationType;
  title: string;
  message: string;
  referenceId: string | null;
  read: boolean;
  createdAt: string;
}

export interface AdminEntity {
  id: string;
  email: string;
  fullName: string;
  role: 'super_admin' | 'finance_admin' | 'support_admin';
  passwordHash: string;
  passwordSalt: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketEntity {
  id: string;
  ticketCode: string;
  userId: string;
  memberCode: string;
  memberName: string;
  subject: string;
  message: string;
  status: 'open' | 'answered' | 'closed';
  replies: Array<{
    id: string;
    senderRole: 'member' | 'admin';
    senderName: string;
    body: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface LevelUnlockTier {
  label: string;
  incrementalRequired: number;
  cumulativeRequired: number;
  levels: number[];
}

export interface SettingsEntity {
  id: 'global';
  siteName: string;
  tagline: string;
  supportEmail: string;
  contactPhone: string;
  companyAddress: string;
  // MLM rules (configurable in Super Admin Panel)
  monthlyRoiRate: number; // 0.08 (8%)
  investorCapMultiplier: number; // 2
  participantCapMultiplier: number; // 3
  allowMultipleIds: boolean;
  maxIdsPerUser: number; // 0 = unlimited
  directReferralRates: number[]; // length 10: [5, 4, 3, 2, 1, 0.5, 0.4, 0.3, 0.2, 0.1]
  roiLevelRates: number[]; // length 10: [5, 4, 3, 2, 1, 0.5, 0.4, 0.3, 0.2, 0.1]
  flashTreatmentLabel: string;
  levelUnlockTiers: LevelUnlockTier[];
  ranks: RankRule[];
  // BEP20 payment settings
  bep20WalletAddress: string;
  bep20AssetLabel: string;
  bep20QrDataUrl: string | null;
  paymentInstructions: string;
  paymentConfirmationRules: string;
  updatedAt: string;
}

export interface AuditLogEntity {
  id: string;
  actorRole: 'super_admin' | 'finance_admin' | 'support_admin' | 'member' | 'system';
  actorId: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface ContactInquiryEntity {
  id: string;
  fullName: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface AuthenticatorFactorEntity {
  accountId: string;
  role: 'super_admin' | 'finance_admin' | 'support_admin';
  secretEncrypted: string;
  enabledAt: string;
}


export interface DatabaseState {
  version: number;
  counters: {
    memberSeq: number;
    paymentSeq: number;
    txnSeq: number;
    ticketSeq: number;
  };
  packages: PackageEntity[];
  users: UserEntity[];
  userIds: UserIdEntity[];
  referrals: ReferralEntity[];
  genealogy: GenealogyEntity[];
  payments: PaymentEntity[];
  roiLedger: ROILedgerEntity[];
  commissionLedger: CommissionLedgerEntity[];
  directIncome: DirectIncomeEntity[];
  levelIncome: LevelIncomeEntity[];
  levelQualifications: LevelQualificationEntity[];
  rankAchievements: RankAchievementEntity[];
  tokens: TokenLedgerEntity[];
  wallets: WalletEntity[];
  walletTransactions: WalletTransactionEntity[];
  withdrawalRequests: WithdrawalRequestEntity[];
  notifications: NotificationEntity[];
  admins: AdminEntity[];
  authenticatorFactors: AuthenticatorFactorEntity[];
  supportTickets: SupportTicketEntity[];
  contactInquiries: ContactInquiryEntity[];
  settings: SettingsEntity;
  auditLogs: AuditLogEntity[];
}
