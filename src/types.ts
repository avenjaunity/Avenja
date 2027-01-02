export interface PackageItem {
  id: string;
  order: number;
  name: string;
  amount: number;
  monthlyRoiRate: number;
  active: boolean;
  description: string;
}

export interface LevelUnlockTier {
  label: string;
  incrementalRequired: number;
  cumulativeRequired: number;
  levels: number[];
  achieved?: boolean;
}

export interface RankRule {
  rank: 'SILVER' | 'GOLD' | 'PLATINUM' | 'DIAMOND' | 'ROYAL DIAMOND';
  teamBusinessRequired: number;
  tokenReward: number;
}

export interface PlatformSettings {
  siteName: string;
  tagline: string;
  supportEmail: string;
  contactPhone: string;
  companyAddress: string;
  monthlyRoiRate: number;
  investorCapMultiplier: number;
  participantCapMultiplier: number;
  allowMultipleIds: boolean;
  maxIdsPerUser: number;
  directReferralRates: number[];
  roiLevelRates: number[];
  levelUnlockTiers: LevelUnlockTier[];
  ranks: RankRule[];
  bep20WalletAddress: string;
  bep20AssetLabel: string;
  bep20QrDataUrl: string | null;
  paymentInstructions: string;
  paymentConfirmationRules: string;
  flashTreatmentLabel: string;
}

export interface PublicBootstrap {
  packages: PackageItem[];
  settings: PlatformSettings;
  platformMetrics: {
    totalMembers: number;
    activeIds: number;
    totalRanks: number;
    totalPackages: number;
  };
  adminSetupRequired: boolean;
  storageMode: string;
}

export interface MemberUser {
  id: string;
  memberCode: string;
  referralNumber: string;
  fullName: string;
  mobile: string;
  email: string;
  address?: string;
  panNumber?: string;
  profileImageDataUrl?: string;
  walletAddress?: string;
  walletQrImageDataUrl?: string;
  sponsorUserId: string | null;
  sponsorMemberCode: string | null;
  sponsorIdCode: string | null;
  role: 'member';
  status: 'active' | 'inactive' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: 'super_admin' | 'finance_admin' | 'support_admin';
  active: boolean;
  createdAt?: string;
}

export interface MemberIdRecord {
  id: string;
  idCode: string;
  sequence: number;
  userId: string;
  memberCode: string;
  memberName: string;
  packageId: string;
  packageName: string;
  investmentAmount: number;
  parentIdCode: string | null;
  sponsorIdCode: string | null;
  activationStatus: 'pending_payment' | 'active' | 'capped' | 'inactive';
  activatedAt: string | null;
  cycleNumber: number;
  investorCapMultiplier: number;
  participantCapMultiplier: number;
  investorCapAmount: number;
  participantCapAmount: number;
  isBusinessParticipant: boolean;
  activeCapAmount: number;
  totalRoiPaid: number;
  totalCommissionPaidTowardsCap: number;
  totalPaidTowardsCap: number;
  remainingCap: number;
  capReached: boolean;
  directBusinessVolume: number;
  teamBusinessVolume: number;
  qualifyingNewBusiness: number;
  unlockedLevels: number[];
  lastRoiPeriod: string | null;
  expectedMonthlyRoi?: number;
  unlockStatus?: {
    unlockedLevels: number[];
    completedBusinessVolume: number;
    nextTargetLabel: string;
    nextTargetVolume: number;
    remainingVolume: number;
    tiers: LevelUnlockTier[];
  };
  upgradeHistory: Array<{
    cycleNumber: number;
    previousPackageName: string;
    newPackageName: string;
    amount: number;
    paymentId: string;
    upgradedAt: string;
  }>;
  createdAt: string;
}

export interface GenealogyNode {
  idCode: string;
  memberCode: string;
  memberName: string;
  packageName: string;
  investmentAmount: number;
  activationStatus: 'pending_payment' | 'active' | 'capped' | 'inactive';
  joiningDate: string;
  directCount: number;
  totalBusiness: number;
  unlockedLevels: number[];
  parentIdCode: string | null;
  remainingCap: number;
  activeCapAmount: number;
  children: GenealogyNode[];
}

export interface PaymentRecord {
  id: string;
  paymentReference: string;
  userId: string;
  memberCode: string;
  memberName: string;
  userIdRecordId: string;
  idCode: string;
  purpose: 'new_id' | 'upgrade';
  packageId: string;
  packageName: string;
  amount: number;
  asset: string;
  walletAddressUsed: string;
  txHash: string;
  screenshotDataUrl: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface WalletRecord {
  id?: string;
  userId?: string;
  memberCode?: string;
  roiBalance: number;
  directIncomeBalance: number;
  levelIncomeBalance: number;
  tokenBalance: number;
  availableBalance: number;
  pendingBalance: number;
  totalCredited: number;
  totalDebited: number;
}

export interface WithdrawalRecord {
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

export interface WalletTransaction {
  id: string;
  transactionId: string;
  userId: string;
  memberCode: string;
  idCode: string | null;
  walletSection: string;
  incomeType: string;
  direction: 'credit' | 'debit' | 'info';
  amount: number;
  unit: 'USD' | 'TOKEN';
  referenceId: string;
  status: 'completed' | 'pending' | 'rejected';
  description: string;
  createdAt: string;
}

export interface SupportTicket {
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

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  referenceId: string | null;
  read: boolean;
  createdAt: string;
}

export interface MemberDashboardData {
  user: MemberUser;
  kpis: {
    totalInvestment: number;
    totalIds: number;
    activeIds: number;
    totalTeam: number;
    directReferrals: number;
    monthlyRoi: number;
    totalRoiReceived: number;
    directReferralIncome: number;
    levelIncome: number;
    totalEarnings: number;
    availableWalletBalance: number;
    pendingBalance: number;
    currentRank: string;
    totalTokens: number;
  };
  teamBusiness: number;
  nextRank: RankRule | null;
  wallet: WalletRecord;
  myIds: MemberIdRecord[];
  packages: PackageItem[];
  settings: PlatformSettings;
  directReferrals: Array<{
    id: string;
    sponsorIdCode: string;
    referredMemberCode: string;
    referredIdCode: string;
    createdAt: string;
  }>;
  teamMembers: MemberIdRecord[];
  directIncomeLedger: Array<{
    id: string;
    fromIdCode: string;
    toIdCode: string;
    level: number;
    packageAmount: number;
    percentage: number;
    amount: number;
    createdAt: string;
  }>;
  levelIncomeLedger: Array<{
    id: string;
    periodKey: string;
    fromIdCode: string;
    toIdCode: string;
    level: number;
    roiAmount: number;
    percentage: number;
    amount: number;
    createdAt: string;
  }>;
  roiLedger: Array<{
    id: string;
    idCode: string;
    cycleNumber: number;
    periodKey: string;
    payoutDate: string;
    investmentAmount: number;
    roiRate: number;
    calculatedRoi: number;
    creditedRoi: number;
    capLimitUsed: number;
    capRemainingAfter: number;
    capType: string;
    status: string;
    createdAt: string;
  }>;
  levelQualifications: Array<{
    id: string;
    idCode: string;
    tierLabel: string;
    unlockedLevels: number[];
    businessVolumeAtUnlock: number;
    achievedAt: string;
  }>;
  rankAchievements: Array<{
    id: string;
    rank: string;
    teamBusinessRequired: number;
    teamBusinessAtAchievement: number;
    tokenReward: number;
    achievedAt: string;
  }>;
  tokensLedger: Array<{
    id: string;
    type: string;
    tokens: number;
    referenceId: string;
    description: string;
    createdAt: string;
  }>;
  payments: PaymentRecord[];
  walletTransactions: WalletTransaction[];
  withdrawalRequests: WithdrawalRecord[];
  notifications: NotificationItem[];
  supportTickets: SupportTicket[];
  earningsChart: Array<{ period: string; roi: number; direct: number; level: number }>;
}

export interface AdminDashboardData {
  stats: {
    totalRegisteredUsers: number;
    totalActiveUsers: number;
    totalInvestmentIds: number;
    totalActiveIds: number;
    totalBusiness: number;
    totalPayments: number;
    pendingPayments: number;
    approvedPayments: number;
    rejectedPayments: number;
    totalRoiDistributed: number;
    totalDirectIncome: number;
    totalLevelIncome: number;
    totalTokensDistributed: number;
    totalDirectFlash: number;
    totalRoiFlash: number;
  };
  users: MemberUser[];
  userIds: MemberIdRecord[];
  packages: PackageItem[];
  payments: PaymentRecord[];
  referrals: Array<{
    id: string;
    sponsorMemberCode: string;
    sponsorIdCode: string;
    referredMemberCode: string;
    referredIdCode: string;
    createdAt: string;
  }>;
  roiLedger: Array<{
    id: string;
    idCode: string;
    memberCode: string;
    cycleNumber: number;
    periodKey: string;
    payoutDate: string;
    investmentAmount: number;
    roiRate: number;
    calculatedRoi: number;
    creditedRoi: number;
    capLimitUsed: number;
    capRemainingAfter: number;
    capType: string;
    status: string;
    createdAt: string;
  }>;
  commissionLedger: Array<{
    id: string;
    sourceType: 'direct_referral' | 'roi_level';
    entryType: 'credit' | 'flash' | 'locked_missed';
    periodKey: string | null;
    fromIdCode: string;
    toIdCode: string | null;
    level: number;
    baseAmount: number;
    percentage: number;
    commissionAmount: number;
    accountingDestination: string;
    note: string;
    createdAt: string;
  }>;
  directIncome: Array<{
    id: string;
    fromIdCode: string;
    toIdCode: string;
    level: number;
    packageAmount: number;
    percentage: number;
    amount: number;
    createdAt: string;
  }>;
  levelIncome: Array<{
    id: string;
    periodKey: string;
    fromIdCode: string;
    toIdCode: string;
    level: number;
    roiAmount: number;
    percentage: number;
    amount: number;
    createdAt: string;
  }>;
  levelQualifications: Array<{
    id: string;
    idCode: string;
    memberCode: string;
    tierLabel: string;
    unlockedLevels: number[];
    businessVolumeAtUnlock: number;
    achievedAt: string;
  }>;
  rankAchievements: Array<{
    id: string;
    memberCode: string;
    rank: string;
    teamBusinessRequired: number;
    teamBusinessAtAchievement: number;
    tokenReward: number;
    achievedAt: string;
  }>;
  tokens: Array<{
    id: string;
    memberCode: string;
    type: string;
    tokens: number;
    referenceId: string;
    description: string;
    createdAt: string;
  }>;
  wallets: WalletRecord[];
  walletTransactions: WalletTransaction[];
  withdrawalRequests: WithdrawalRecord[];
  notifications: NotificationItem[];
  supportTickets: SupportTicket[];
  contactInquiries: Array<{
    id: string;
    fullName: string;
    email: string;
    subject: string;
    message: string;
    createdAt: string;
  }>;
  admins: AdminUser[];
  auditLogs: Array<{
    id: string;
    actorRole: string;
    actorLabel: string;
    action: string;
    targetType: string;
    targetId: string;
    details: string;
    createdAt: string;
  }>;
  settings: PlatformSettings;
  mongoCollections: Array<{ name: string; indexes: string[] }>;
  storageMode: string;
}
