/**
 * AVENJAUNITY Production MongoDB Atlas Collection Specifications
 *
 * Defines all 19 exact collections with unique indexes required when deploying
 * the Express API against MongoDB Atlas (MONGODB_URI) on Render / Vercel.
 *
 * Usage:
 *   npm install mongoose
 *   Import and bind these schemas in your Mongo repository adapter.
 */

export const MONGO_COLLECTIONS = [
  { name: 'Users', indexes: ['email (unique)', 'memberCode (unique)', 'referralNumber (unique)'] },
  { name: 'UserIDs', indexes: ['idCode (unique)', 'userId', 'parentIdCode', 'sponsorIdCode', 'activationStatus'] },
  { name: 'Packages', indexes: ['order (unique)', 'name (unique)'] },
  { name: 'Referrals', indexes: ['referredIdCode (unique)', 'sponsorIdCode', 'sponsorUserId'] },
  { name: 'Genealogy', indexes: ['nodeIdCode (unique)', 'parentIdCode', 'path'] },
  { name: 'Payments', indexes: ['paymentReference (unique)', 'txHash (unique)', 'status', 'userId'] },
  { name: 'ROILedger', indexes: ['idCode + periodKey + cycleNumber (unique)', 'userId', 'periodKey'] },
  { name: 'CommissionLedger', indexes: ['sourceType', 'entryType', 'sourcePaymentId', 'sourceRoiLedgerId', 'toIdCode', 'periodKey'] },
  { name: 'DirectIncome', indexes: ['paymentId + level + toIdCode (unique)', 'toUserId'] },
  { name: 'LevelIncome', indexes: ['roiLedgerId + level + toIdCode (unique)', 'toUserId', 'periodKey'] },
  { name: 'LevelQualifications', indexes: ['idCode + tierLabel (unique)', 'userId'] },
  { name: 'RankAchievements', indexes: ['userId + rank (unique)', 'achievedAt'] },
  { name: 'Tokens', indexes: ['userId', 'referenceId', 'type'] },
  { name: 'Wallets', indexes: ['userId (unique)', 'memberCode (unique)'] },
  { name: 'WalletTransactions', indexes: ['transactionId (unique)', 'userId', 'referenceId', 'createdAt'] },
  { name: 'Notifications', indexes: ['userId', 'read', 'createdAt'] },
  { name: 'Admins', indexes: ['email (unique)'] },
  { name: 'Settings', indexes: ['id (unique: "global")'] },
  { name: 'AuditLogs', indexes: ['actorId', 'action', 'targetType', 'createdAt'] },
] as const;

export const MONGO_SCHEMA_NOTES = {
  financialSafety: 'Wrap payment approval, ROI payout batching, direct referral distribution, ROI level income distribution, and wallet credits inside MongoDB multi-document sessions/transactions (session.withTransaction).',
  capAccounting: 'Track investorCapAmount (2X) and participantCapAmount (3X) separately on every UserID document; enforce remainingCap >= 0 atomically before crediting.',
  flashAccounting: 'Record missing upper levels (levels with no eligible upline node) in CommissionLedger with entryType="flash" and accountingDestination set to settings.flashTreatmentLabel.',
};
