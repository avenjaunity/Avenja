import type {
  AuditLogEntity,
  CommissionLedgerEntity,
  DatabaseState,
  NotificationType,
  PaymentEntity,
  RankRule,
  ROILedgerEntity,
  UserIdEntity,
  WalletEntity,
} from './types.ts';
import { generateId, getLastCalendarDateOfMonth, roundMoney } from './security.ts';

export function nextMemberCode(draft: DatabaseState): string {
  // New member codes are random and collision-checked. Existing codes are never rewritten.
  // 64 bits of randomness makes accidental collisions extremely unlikely; the state check
  // also prevents reuse of any code already present in the current transaction snapshot.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = `AVJ${generateId('member').slice('member_'.length).toUpperCase()}`;
    const userExists = draft.users.some((user) => user.memberCode.toUpperCase() === candidate);
    const idExists = draft.userIds.some((node) => node.memberCode.toUpperCase() === candidate);
    if (!userExists && !idExists) return candidate;
  }
  throw new Error('Could not generate a unique Member ID. Please try again.');
}

export function nextPaymentReference(draft: DatabaseState): string {
  draft.counters.paymentSeq += 1;
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `PAY-${datePart}-${String(draft.counters.paymentSeq).padStart(6, '0')}`;
}

export function nextTransactionId(draft: DatabaseState): string {
  draft.counters.txnSeq += 1;
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `TXN-${datePart}-${String(draft.counters.txnSeq).padStart(6, '0')}`;
}

export function nextTicketCode(draft: DatabaseState): string {
  draft.counters.ticketSeq += 1;
  return `TKT-${String(draft.counters.ticketSeq).padStart(5, '0')}`;
}

export function pushNotification(
  draft: DatabaseState,
  userId: string | 'ADMIN',
  type: NotificationType,
  title: string,
  message: string,
  referenceId: string | null = null
) {
  draft.notifications.unshift({
    id: generateId('ntf'),
    userId,
    type,
    title,
    message,
    referenceId,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

export function pushAudit(
  draft: DatabaseState,
  actorRole: AuditLogEntity['actorRole'],
  actorId: string,
  actorLabel: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string
) {
  draft.auditLogs.unshift({
    id: generateId('aud'),
    actorRole,
    actorId,
    actorLabel,
    action,
    targetType,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  });
}

export function ensureWallet(draft: DatabaseState, userId: string, memberCode: string): WalletEntity {
  let wallet = draft.wallets.find((w) => w.userId === userId);
  if (!wallet) {
    wallet = {
      id: generateId('wal'),
      userId,
      memberCode,
      roiBalance: 0,
      directIncomeBalance: 0,
      levelIncomeBalance: 0,
      tokenBalance: 0,
      availableBalance: 0,
      pendingBalance: 0,
      totalCredited: 0,
      totalDebited: 0,
      updatedAt: new Date().toISOString(),
    };
    draft.wallets.push(wallet);
  }
  return wallet;
}

export function refreshCapMetrics(node: UserIdEntity) {
  node.investorCapAmount = roundMoney(node.investmentAmount * node.investorCapMultiplier);
  node.participantCapAmount = roundMoney(node.investmentAmount * node.participantCapMultiplier);
  node.activeCapAmount = node.isBusinessParticipant
    ? node.participantCapAmount
    : node.investorCapAmount;
  node.totalPaidTowardsCap = roundMoney(node.totalRoiPaid + node.totalCommissionPaidTowardsCap);
  node.remainingCap = roundMoney(Math.max(0, node.activeCapAmount - node.totalPaidTowardsCap));
  node.capReached = node.activationStatus === 'active' && node.remainingCap <= 0.0001;
  if (node.capReached) {
    node.activationStatus = 'capped';
  }
}

/**
 * Returns actual upline UserIdEntity chain from Level 1 (direct parent/sponsor) up to maxLevels.
 */
export function getUplineChain(draft: DatabaseState, startIdCode: string, maxLevels = 10): UserIdEntity[] {
  const chain: UserIdEntity[] = [];
  const visited = new Set<string>([startIdCode]);
  let current = draft.userIds.find((u) => u.idCode === startIdCode);

  while (current && chain.length < maxLevels) {
    const parentCode = current.parentIdCode;
    if (!parentCode || visited.has(parentCode)) break;
    visited.add(parentCode);
    const parent = draft.userIds.find((u) => u.idCode === parentCode);
    if (!parent) break;
    chain.push(parent);
    current = parent;
  }
  return chain;
}

/**
 * Returns all descendant UserIdEntity records under rootIdCode.
 */
export function getDescendants(draft: DatabaseState, rootIdCode: string): UserIdEntity[] {
  const result: UserIdEntity[] = [];
  const queue: string[] = [rootIdCode];
  const visited = new Set<string>([rootIdCode]);

  while (queue.length > 0) {
    const parentCode = queue.shift()!;
    const children = draft.userIds.filter((u) => u.parentIdCode === parentCode);
    for (const child of children) {
      if (!visited.has(child.idCode)) {
        visited.add(child.idCode);
        result.push(child);
        queue.push(child.idCode);
      }
    }
  }
  return result;
}

export function evaluateLevelUnlocks(
  draft: DatabaseState,
  node: UserIdEntity,
  sourcePaymentId: string | null
) {
  if (node.activationStatus !== 'active' && node.activationStatus !== 'capped') return;
  const tiers = draft.settings.levelUnlockTiers;
  const currentUnlocked = new Set<number>(node.unlockedLevels || []);

  for (const tier of tiers) {
    if (node.qualifyingNewBusiness + 0.0001 >= tier.cumulativeRequired) {
      const newlyUnlocked = tier.levels.filter((lv) => !currentUnlocked.has(lv));
      if (newlyUnlocked.length > 0) {
        for (const lv of newlyUnlocked) currentUnlocked.add(lv);
        const alreadyLogged = draft.levelQualifications.some(
          (q) => q.idCode === node.idCode && q.tierLabel === tier.label
        );
        if (!alreadyLogged) {
          draft.levelQualifications.unshift({
            id: generateId('lvlq'),
            userId: node.userId,
            memberCode: node.memberCode,
            userIdRecordId: node.id,
            idCode: node.idCode,
            tierLabel: tier.label,
            unlockedLevels: [...tier.levels],
            requiredCumulativeVolume: tier.cumulativeRequired,
            businessVolumeAtUnlock: node.qualifyingNewBusiness,
            sourcePaymentId,
            achievedAt: new Date().toISOString(),
          });
          pushNotification(
            draft,
            node.userId,
            'level_unlocked',
            `Levels Unlocked (${node.idCode})`,
            `${tier.label} reached. Level${newlyUnlocked.length > 1 ? 's' : ''} ${newlyUnlocked.join(', ')} are now unlocked.`,
            sourcePaymentId
          );
        }
      }
    }
  }

  node.unlockedLevels = Array.from(currentUnlocked).sort((a, b) => a - b);
  node.updatedAt = new Date().toISOString();
}

export function getHighestRank(draft: DatabaseState, userId: string): RankRule | null {
  const achieved = draft.rankAchievements.filter((r) => r.userId === userId);
  if (achieved.length === 0) return null;
  const sorted = [...achieved].sort((a, b) => b.teamBusinessRequired - a.teamBusinessRequired);
  const top = sorted[0];
  return (
    draft.settings.ranks.find((r) => r.rank === top.rank) || {
      rank: top.rank,
      teamBusinessRequired: top.teamBusinessRequired,
      tokenReward: top.tokenReward,
    }
  );
}

export function getUserTotalTeamBusiness(draft: DatabaseState, userId: string): number {
  const ownedIds = draft.userIds.filter((u) => u.userId === userId);
  const seenDescendants = new Set<string>();
  let total = 0;

  for (const owned of ownedIds) {
    for (const desc of getDescendants(draft, owned.idCode)) {
      if (desc.userId !== userId && (desc.activationStatus === 'active' || desc.activationStatus === 'capped')) {
        if (!seenDescendants.has(desc.idCode)) {
          seenDescendants.add(desc.idCode);
          total += desc.investmentAmount;
        }
      }
    }
  }
  return roundMoney(total);
}

export function evaluateRanksAndTokens(draft: DatabaseState, userId: string, anchorIdCode: string) {
  const user = draft.users.find((u) => u.id === userId);
  if (!user) return;
  const anchorNode = draft.userIds.find((u) => u.idCode === anchorIdCode);
  const teamBusiness = getUserTotalTeamBusiness(draft, userId);

  const sortedRanks = [...draft.settings.ranks].sort((a, b) => a.teamBusinessRequired - b.teamBusinessRequired);
  const wallet = ensureWallet(draft, userId, user.memberCode);

  for (const rule of sortedRanks) {
    if (teamBusiness + 0.0001 >= rule.teamBusinessRequired) {
      const alreadyAchieved = draft.rankAchievements.some(
        (r) => r.userId === userId && r.rank === rule.rank
      );
      if (!alreadyAchieved) {
        const achId = generateId('rnk');
        draft.rankAchievements.unshift({
          id: achId,
          userId,
          memberCode: user.memberCode,
          userIdRecordId: anchorNode ? anchorNode.id : '',
          rank: rule.rank,
          teamBusinessRequired: rule.teamBusinessRequired,
          teamBusinessAtAchievement: teamBusiness,
          tokenReward: rule.tokenReward,
          achievedAt: new Date().toISOString(),
        });

        // Automatic one-time token credit
        draft.tokens.unshift({
          id: generateId('tok'),
          userId,
          memberCode: user.memberCode,
          type: 'rank_reward',
          tokens: rule.tokenReward,
          referenceId: achId,
          description: `${rule.rank} rank achievement reward ($${rule.teamBusinessRequired.toLocaleString()} team business)`,
          createdAt: new Date().toISOString(),
        });

        wallet.tokenBalance = roundMoney(wallet.tokenBalance + rule.tokenReward);
        wallet.updatedAt = new Date().toISOString();

        draft.walletTransactions.unshift({
          id: generateId('wtx'),
          transactionId: nextTransactionId(draft),
          userId,
          memberCode: user.memberCode,
          idCode: anchorIdCode,
          walletSection: 'token',
          incomeType: 'rank_token_reward',
          direction: 'credit',
          amount: rule.tokenReward,
          unit: 'TOKEN',
          referenceId: achId,
          status: 'completed',
          description: `${rule.rank} rank bonus (${rule.tokenReward.toLocaleString()} Tokens)`,
          createdAt: new Date().toISOString(),
        });

        pushNotification(
          draft,
          userId,
          'rank_achieved',
          `Rank Achieved: ${rule.rank}`,
          `Congratulations! You achieved ${rule.rank} with $${teamBusiness.toLocaleString()} qualifying team business.`,
          achId
        );
        pushNotification(
          draft,
          userId,
          'tokens_received',
          `${rule.tokenReward.toLocaleString()} Reward Tokens Credited`,
          `Automatic one-time reward for achieving ${rule.rank}.`,
          achId
        );
      }
    }
  }
}

/**
 * Approves a pending BEP20 payment, activates/upgrades the ID, updates pending/available wallets,
 * propagates qualifying business volume, triggers one-time 10-level Direct Referral Income + Flash accounting,
 * evaluates Level Unlocks, and evaluates Rank Achievements + Token rewards.
 */
export function approvePaymentAndActivate(
  draft: DatabaseState,
  payment: PaymentEntity,
  adminId: string,
  adminLabel: string
) {
  if (payment.status !== 'pending') {
    throw new Error('This payment has already been reviewed and cannot be approved again.');
  }

  const node = draft.userIds.find((u) => u.id === payment.userIdRecordId);
  if (!node) {
    throw new Error('Associated membership ID record was not found.');
  }
  const user = draft.users.find((u) => u.id === payment.userId);
  if (!user) {
    throw new Error('Associated user account was not found.');
  }

  const pkg = draft.packages.find((p) => p.id === payment.packageId);
  if (!pkg) {
    throw new Error('Associated package configuration was not found.');
  }

  const now = new Date().toISOString();

  // Duplicate commission protection
  const alreadyCommissioned = draft.commissionLedger.some(
    (c) => c.sourceType === 'direct_referral' && c.sourcePaymentId === payment.id
  );
  if (alreadyCommissioned) {
    throw new Error('Direct referral commissions were already generated for this payment.');
  }

  // Mark payment approved
  payment.status = 'approved';
  payment.reviewedByAdminId = adminId;
  payment.reviewedAt = now;
  payment.updatedAt = now;

  // Update member pending balance
  const memberWallet = ensureWallet(draft, user.id, user.memberCode);
  memberWallet.pendingBalance = roundMoney(Math.max(0, memberWallet.pendingBalance - payment.amount));
  memberWallet.updatedAt = now;

  // Activate or upgrade node with a fresh cycle
  const previousPackageName = node.packageName;
  if (payment.purpose === 'upgrade') {
    node.cycleNumber += 1;
    node.upgradeHistory.unshift({
      cycleNumber: node.cycleNumber,
      previousPackageName,
      newPackageName: pkg.name,
      amount: payment.amount,
      paymentId: payment.id,
      upgradedAt: now,
    });
    // Start a fresh investment cycle for cap & ROI tracking
    node.packageId = pkg.id;
    node.packageName = pkg.name;
    node.investmentAmount = payment.amount;
    node.totalRoiPaid = 0;
    node.totalCommissionPaidTowardsCap = 0;
    node.totalPaidTowardsCap = 0;
    node.capReached = false;
    node.lastRoiPeriod = null;
  } else {
    node.packageId = pkg.id;
    node.packageName = pkg.name;
    node.investmentAmount = payment.amount;
    node.cycleNumber = Math.max(1, node.cycleNumber);
  }

  node.investorCapMultiplier = draft.settings.investorCapMultiplier;
  node.participantCapMultiplier = draft.settings.participantCapMultiplier;
  node.activationStatus = 'active';
  node.activatedAt = node.activatedAt || now;
  node.updatedAt = now;
  refreshCapMetrics(node);

  // Ensure initial Level 1 unlock for the activated ID
  evaluateLevelUnlocks(draft, node, payment.id);

  // Record wallet transaction for payment approval
  draft.walletTransactions.unshift({
    id: generateId('wtx'),
    transactionId: nextTransactionId(draft),
    userId: user.id,
    memberCode: user.memberCode,
    idCode: node.idCode,
    walletSection: 'main',
    incomeType: 'package_payment_approved',
    direction: 'info',
    amount: payment.amount,
    unit: 'USD',
    referenceId: payment.paymentReference,
    status: 'completed',
    description: `${payment.purpose === 'upgrade' ? 'ID upgraded' : 'New ID activated'}: ${node.idCode} (${pkg.name})`,
    createdAt: now,
  });

  // Update user status to active
  user.status = 'active';
  user.updatedAt = now;

  // Propagate qualifying team business volume through actual full upline chain
  const fullAncestors: UserIdEntity[] = [];
  const visitedAnc = new Set<string>([node.idCode]);
  let cursor: UserIdEntity | undefined = node;
  while (cursor && cursor.parentIdCode && !visitedAnc.has(cursor.parentIdCode)) {
    visitedAnc.add(cursor.parentIdCode);
    const parent = draft.userIds.find((u) => u.idCode === cursor!.parentIdCode);
    if (!parent) break;
    fullAncestors.push(parent);
    cursor = parent;
  }

  fullAncestors.forEach((anc, idx) => {
    anc.teamBusinessVolume = roundMoney(anc.teamBusinessVolume + payment.amount);
    anc.qualifyingNewBusiness = roundMoney(anc.qualifyingNewBusiness + payment.amount);
    if (idx === 0) {
      anc.directBusinessVolume = roundMoney(anc.directBusinessVolume + payment.amount);
    }
    // Elevate cap from 2X investor limit to 3X business-generating participant limit
    if (!anc.isBusinessParticipant && (anc.activationStatus === 'active' || anc.activationStatus === 'capped')) {
      anc.isBusinessParticipant = true;
      refreshCapMetrics(anc);
      if (anc.activationStatus === 'capped' && anc.remainingCap > 0.0001) {
        anc.activationStatus = 'active';
        anc.capReached = false;
      }
    }
    anc.updatedAt = now;
    evaluateLevelUnlocks(draft, anc, payment.id);
    evaluateRanksAndTokens(draft, anc.userId, anc.idCode);
  });

  // Distribute ONE-TIME 10-Level Direct Referral Income + Special Flash Rule
  const rates = draft.settings.directReferralRates;
  const uplineTen = getUplineChain(draft, node.idCode, rates.length);
  let totalDirectDistributed = 0;
  let totalFlashAmount = 0;

  for (let i = 0; i < rates.length; i++) {
    const level = i + 1;
    const percentage = rates[i];
    const rawCommission = roundMoney((payment.amount * percentage) / 100);
    const recipient = uplineTen[i];

    if (!recipient) {
      // SPECIAL FLASH RULE: Missing upper level recorded separately as Flash
      totalFlashAmount = roundMoney(totalFlashAmount + rawCommission);
      draft.commissionLedger.unshift({
        id: generateId('cmd'),
        sourceType: 'direct_referral',
        entryType: 'flash',
        sourcePaymentId: payment.id,
        sourceRoiLedgerId: null,
        periodKey: null,
        fromUserId: user.id,
        fromMemberCode: user.memberCode,
        fromIdCode: node.idCode,
        toUserId: null,
        toMemberCode: null,
        toIdCode: null,
        level,
        baseAmount: payment.amount,
        percentage,
        commissionAmount: rawCommission,
        accountingDestination: draft.settings.flashTreatmentLabel,
        note: `Missing upline at Level ${level} for ${node.idCode}; routed to Flash accounting.`,
        createdAt: now,
      });
      continue;
    }

    // Recipient exists: check if active/eligible and cap-clamped
    if (recipient.activationStatus !== 'active' && recipient.activationStatus !== 'capped') {
      totalFlashAmount = roundMoney(totalFlashAmount + rawCommission);
      draft.commissionLedger.unshift({
        id: generateId('cmd'),
        sourceType: 'direct_referral',
        entryType: 'flash',
        sourcePaymentId: payment.id,
        sourceRoiLedgerId: null,
        periodKey: null,
        fromUserId: user.id,
        fromMemberCode: user.memberCode,
        fromIdCode: node.idCode,
        toUserId: recipient.userId,
        toMemberCode: recipient.memberCode,
        toIdCode: recipient.idCode,
        level,
        baseAmount: payment.amount,
        percentage,
        commissionAmount: rawCommission,
        accountingDestination: draft.settings.flashTreatmentLabel,
        note: `Upline ${recipient.idCode} not active at Level ${level}; recorded as Flash.`,
        createdAt: now,
      });
      continue;
    }

    // Respect recipient's 3X/2X cap strictly
    refreshCapMetrics(recipient);
    const creditable = roundMoney(Math.min(rawCommission, recipient.remainingCap));

    if (creditable <= 0) {
      totalFlashAmount = roundMoney(totalFlashAmount + rawCommission);
      draft.commissionLedger.unshift({
        id: generateId('cmd'),
        sourceType: 'direct_referral',
        entryType: 'flash',
        sourcePaymentId: payment.id,
        sourceRoiLedgerId: null,
        periodKey: null,
        fromUserId: user.id,
        fromMemberCode: user.memberCode,
        fromIdCode: node.idCode,
        toUserId: recipient.userId,
        toMemberCode: recipient.memberCode,
        toIdCode: recipient.idCode,
        level,
        baseAmount: payment.amount,
        percentage,
        commissionAmount: rawCommission,
        accountingDestination: draft.settings.flashTreatmentLabel,
        note: `Recipient ${recipient.idCode} reached payout cap; overflow recorded as Flash.`,
        createdAt: now,
      });
      continue;
    }

    const overflow = roundMoney(rawCommission - creditable);
    const ledgerId = generateId('cmd');
    draft.commissionLedger.unshift({
      id: ledgerId,
      sourceType: 'direct_referral',
      entryType: 'credit',
      sourcePaymentId: payment.id,
      sourceRoiLedgerId: null,
      periodKey: null,
      fromUserId: user.id,
      fromMemberCode: user.memberCode,
      fromIdCode: node.idCode,
      toUserId: recipient.userId,
      toMemberCode: recipient.memberCode,
      toIdCode: recipient.idCode,
      level,
      baseAmount: payment.amount,
      percentage,
      commissionAmount: creditable,
      accountingDestination: 'member_wallet_direct',
      note: `Direct referral Level ${level} (${percentage}%) from ${node.idCode} package ${pkg.name}.`,
      createdAt: now,
    });

    if (overflow > 0) {
      totalFlashAmount = roundMoney(totalFlashAmount + overflow);
      draft.commissionLedger.unshift({
        id: generateId('cmd'),
        sourceType: 'direct_referral',
        entryType: 'flash',
        sourcePaymentId: payment.id,
        sourceRoiLedgerId: null,
        periodKey: null,
        fromUserId: user.id,
        fromMemberCode: user.memberCode,
        fromIdCode: node.idCode,
        toUserId: recipient.userId,
        toMemberCode: recipient.memberCode,
        toIdCode: recipient.idCode,
        level,
        baseAmount: payment.amount,
        percentage,
        commissionAmount: overflow,
        accountingDestination: draft.settings.flashTreatmentLabel,
        note: `Cap overflow at Level ${level} for ${recipient.idCode}; routed to Flash.`,
        createdAt: now,
      });
    }

    draft.directIncome.unshift({
      id: generateId('din'),
      commissionLedgerId: ledgerId,
      paymentId: payment.id,
      fromIdCode: node.idCode,
      fromMemberCode: user.memberCode,
      toUserId: recipient.userId,
      toMemberCode: recipient.memberCode,
      toIdCode: recipient.idCode,
      level,
      packageAmount: payment.amount,
      percentage,
      amount: creditable,
      createdAt: now,
    });

    recipient.totalCommissionPaidTowardsCap = roundMoney(recipient.totalCommissionPaidTowardsCap + creditable);
    refreshCapMetrics(recipient);

    const recWallet = ensureWallet(draft, recipient.userId, recipient.memberCode);
    recWallet.directIncomeBalance = roundMoney(recWallet.directIncomeBalance + creditable);
    recWallet.availableBalance = roundMoney(recWallet.availableBalance + creditable);
    recWallet.totalCredited = roundMoney(recWallet.totalCredited + creditable);
    recWallet.updatedAt = now;

    draft.walletTransactions.unshift({
      id: generateId('wtx'),
      transactionId: nextTransactionId(draft),
      userId: recipient.userId,
      memberCode: recipient.memberCode,
      idCode: recipient.idCode,
      walletSection: 'direct',
      incomeType: 'direct_referral',
      direction: 'credit',
      amount: creditable,
      unit: 'USD',
      referenceId: payment.paymentReference,
      status: 'completed',
      description: `Level ${level} direct referral (${percentage}%) from ${node.idCode}`,
      createdAt: now,
    });

    pushNotification(
      draft,
      recipient.userId,
      'referral_income_credited',
      `Direct Referral Income: $${creditable.toFixed(4)}`,
      `Level ${level} (${percentage}%) credited to ${recipient.idCode} from ${node.idCode} (${pkg.name}).`,
      payment.paymentReference
    );

    totalDirectDistributed = roundMoney(totalDirectDistributed + creditable);
  }

  // Notifications for member
  pushNotification(
    draft,
    user.id,
    payment.purpose === 'upgrade' ? 'id_upgraded' : 'payment_approved',
    payment.purpose === 'upgrade' ? `ID Upgraded: ${node.idCode}` : `Payment Approved: ${node.idCode}`,
    `${pkg.name} ($${payment.amount.toLocaleString()}) verified. Your ID is now active with ${node.investorCapMultiplier}X investor / ${node.participantCapMultiplier}X participant cap tracking.`,
    payment.paymentReference
  );

  pushAudit(
    draft,
    'super_admin',
    adminId,
    adminLabel,
    payment.purpose === 'upgrade' ? 'APPROVE_UPGRADE_PAYMENT' : 'APPROVE_NEW_ID_PAYMENT',
    'Payment',
    payment.paymentReference,
    `Activated ${node.idCode} (${pkg.name} $${payment.amount}). Direct distributed: $${totalDirectDistributed.toFixed(4)}. Flash: $${totalFlashAmount.toFixed(4)}.`
  );

  return {
    node,
    totalDirectDistributed,
    totalFlashAmount,
  };
}

/**
 * Executes Monthly ROI (8% default) for all active IDs on the last calendar date of periodKey (YYYY-MM).
 * Also distributes ROI-based Level Income across 10 upline levels (percentage OF ROI, unlocked levels only).
 */
export function runMonthlyRoiBatch(
  draft: DatabaseState,
  periodKey: string,
  adminId: string,
  adminLabel: string
) {
  const payoutDate = getLastCalendarDateOfMonth(periodKey);
  const now = new Date().toISOString();
  const roiRate = draft.settings.monthlyRoiRate;
  const levelRates = draft.settings.roiLevelRates;

  const activeNodes = draft.userIds.filter((n) => n.activationStatus === 'active');
  let processedIds = 0;
  let skippedDuplicate = 0;
  let cappedIds = 0;
  let totalRoiCredited = 0;
  let totalLevelIncomeCredited = 0;
  let totalLevelFlash = 0;
  let totalLockedMissed = 0;

  for (const node of activeNodes) {
    // Prevent duplicate monthly ROI for same idCode + periodKey + cycleNumber
    const duplicate = draft.roiLedger.some(
      (r) => r.idCode === node.idCode && r.periodKey === periodKey && r.cycleNumber === node.cycleNumber
    );
    if (duplicate) {
      skippedDuplicate += 1;
      continue;
    }

    refreshCapMetrics(node);
    const calculatedRoi = roundMoney(node.investmentAmount * roiRate);
    const capType: ROILedgerEntity['capType'] = node.isBusinessParticipant
      ? '3X_PARTICIPANT'
      : '2X_INVESTOR';

    if (node.remainingCap <= 0.0001) {
      node.capReached = true;
      node.activationStatus = 'capped';
      cappedIds += 1;
      draft.roiLedger.unshift({
        id: generateId('roi'),
        userId: node.userId,
        memberCode: node.memberCode,
        userIdRecordId: node.id,
        idCode: node.idCode,
        cycleNumber: node.cycleNumber,
        periodKey,
        payoutDate,
        investmentAmount: node.investmentAmount,
        roiRate,
        calculatedRoi,
        creditedRoi: 0,
        capLimitUsed: node.activeCapAmount,
        capRemainingAfter: 0,
        capType,
        capReachedAfter: true,
        status: 'skipped_cap_reached',
        createdAt: now,
      });
      continue;
    }

    const creditedRoi = roundMoney(Math.min(calculatedRoi, node.remainingCap));
    const status: ROILedgerEntity['status'] =
      creditedRoi + 0.0001 < calculatedRoi ? 'capped_partial' : 'credited';

    node.totalRoiPaid = roundMoney(node.totalRoiPaid + creditedRoi);
    node.lastRoiPeriod = periodKey;
    refreshCapMetrics(node);
    node.updatedAt = now;

    if (node.capReached) {
      cappedIds += 1;
    }

    const roiId = generateId('roi');
    draft.roiLedger.unshift({
      id: roiId,
      userId: node.userId,
      memberCode: node.memberCode,
      userIdRecordId: node.id,
      idCode: node.idCode,
      cycleNumber: node.cycleNumber,
      periodKey,
      payoutDate,
      investmentAmount: node.investmentAmount,
      roiRate,
      calculatedRoi,
      creditedRoi,
      capLimitUsed: node.activeCapAmount,
      capRemainingAfter: node.remainingCap,
      capType,
      capReachedAfter: node.capReached,
      status,
      createdAt: now,
    });

    const wallet = ensureWallet(draft, node.userId, node.memberCode);
    wallet.roiBalance = roundMoney(wallet.roiBalance + creditedRoi);
    wallet.availableBalance = roundMoney(wallet.availableBalance + creditedRoi);
    wallet.totalCredited = roundMoney(wallet.totalCredited + creditedRoi);
    wallet.updatedAt = now;

    draft.walletTransactions.unshift({
      id: generateId('wtx'),
      transactionId: nextTransactionId(draft),
      userId: node.userId,
      memberCode: node.memberCode,
      idCode: node.idCode,
      walletSection: 'roi',
      incomeType: 'monthly_roi',
      direction: 'credit',
      amount: creditedRoi,
      unit: 'USD',
      referenceId: `${periodKey}-${node.idCode}`,
      status: 'completed',
      description: `Monthly ROI (${(roiRate * 100).toFixed(2)}%) for ${periodKey} paid on ${payoutDate}${status === 'capped_partial' ? ' (clamped to cap)' : ''}`,
      createdAt: now,
    });

    pushNotification(
      draft,
      node.userId,
      'roi_credited',
      `Monthly ROI Credited: $${creditedRoi.toFixed(4)}`,
      `${node.idCode} received ${periodKey} ROI (${payoutDate}). Remaining cap: $${node.remainingCap.toFixed(2)}.`,
      roiId
    );

    totalRoiCredited = roundMoney(totalRoiCredited + creditedRoi);
    processedIds += 1;

    // ROI-BASED LEVEL INCOME (percentage OF creditedRoi, NOT original investment)
    const uplineTen = getUplineChain(draft, node.idCode, levelRates.length);
    for (let i = 0; i < levelRates.length; i++) {
      const level = i + 1;
      const percentage = levelRates[i];
      const rawLevelIncome = roundMoney((creditedRoi * percentage) / 100);
      const recipient = uplineTen[i];

      if (!recipient) {
        totalLevelFlash = roundMoney(totalLevelFlash + rawLevelIncome);
        draft.commissionLedger.unshift({
          id: generateId('cmd'),
          sourceType: 'roi_level',
          entryType: 'flash',
          sourcePaymentId: null,
          sourceRoiLedgerId: roiId,
          periodKey,
          fromUserId: node.userId,
          fromMemberCode: node.memberCode,
          fromIdCode: node.idCode,
          toUserId: null,
          toMemberCode: null,
          toIdCode: null,
          level,
          baseAmount: creditedRoi,
          percentage,
          commissionAmount: rawLevelIncome,
          accountingDestination: draft.settings.flashTreatmentLabel,
          note: `No upline node at Level ${level} for ROI ${periodKey} (${node.idCode}).`,
          createdAt: now,
        });
        continue;
      }

      // Check qualification / unlocked level
      const isUnlocked = (recipient.unlockedLevels || []).includes(level);
      if (!isUnlocked) {
        totalLockedMissed = roundMoney(totalLockedMissed + rawLevelIncome);
        draft.commissionLedger.unshift({
          id: generateId('cmd'),
          sourceType: 'roi_level',
          entryType: 'locked_missed',
          sourcePaymentId: null,
          sourceRoiLedgerId: roiId,
          periodKey,
          fromUserId: node.userId,
          fromMemberCode: node.memberCode,
          fromIdCode: node.idCode,
          toUserId: recipient.userId,
          toMemberCode: recipient.memberCode,
          toIdCode: recipient.idCode,
          level,
          baseAmount: creditedRoi,
          percentage,
          commissionAmount: rawLevelIncome,
          accountingDestination: draft.settings.flashTreatmentLabel,
          note: `Level ${level} is locked for ${recipient.idCode}; ROI level income withheld.`,
          createdAt: now,
        });
        continue;
      }

      // Prevent duplicate ROI level income entry
      const dupLvl = draft.levelIncome.some(
        (li) => li.roiLedgerId === roiId && li.level === level && li.toIdCode === recipient.idCode
      );
      if (dupLvl) continue;

      refreshCapMetrics(recipient);
      if (recipient.activationStatus !== 'active' || recipient.remainingCap <= 0.0001) {
        totalLevelFlash = roundMoney(totalLevelFlash + rawLevelIncome);
        draft.commissionLedger.unshift({
          id: generateId('cmd'),
          sourceType: 'roi_level',
          entryType: 'flash',
          sourcePaymentId: null,
          sourceRoiLedgerId: roiId,
          periodKey,
          fromUserId: node.userId,
          fromMemberCode: node.memberCode,
          fromIdCode: node.idCode,
          toUserId: recipient.userId,
          toMemberCode: recipient.memberCode,
          toIdCode: recipient.idCode,
          level,
          baseAmount: creditedRoi,
          percentage,
          commissionAmount: rawLevelIncome,
          accountingDestination: draft.settings.flashTreatmentLabel,
          note: `Recipient ${recipient.idCode} inactive or capped; ROI level commission routed to Flash.`,
          createdAt: now,
        });
        continue;
      }

      const creditable = roundMoney(Math.min(rawLevelIncome, recipient.remainingCap));
      const cmdId = generateId('cmd');
      draft.commissionLedger.unshift({
        id: cmdId,
        sourceType: 'roi_level',
        entryType: 'credit',
        sourcePaymentId: null,
        sourceRoiLedgerId: roiId,
        periodKey,
        fromUserId: node.userId,
        fromMemberCode: node.memberCode,
        fromIdCode: node.idCode,
        toUserId: recipient.userId,
        toMemberCode: recipient.memberCode,
        toIdCode: recipient.idCode,
        level,
        baseAmount: creditedRoi,
        percentage,
        commissionAmount: creditable,
        accountingDestination: 'member_wallet_level',
        note: `ROI Level ${level} (${percentage}% of $${creditedRoi.toFixed(4)} ROI) for ${periodKey}.`,
        createdAt: now,
      });

      draft.levelIncome.unshift({
        id: generateId('lin'),
        commissionLedgerId: cmdId,
        roiLedgerId: roiId,
        periodKey,
        fromIdCode: node.idCode,
        fromMemberCode: node.memberCode,
        toUserId: recipient.userId,
        toMemberCode: recipient.memberCode,
        toIdCode: recipient.idCode,
        level,
        roiAmount: creditedRoi,
        percentage,
        amount: creditable,
        createdAt: now,
      });

      recipient.totalCommissionPaidTowardsCap = roundMoney(recipient.totalCommissionPaidTowardsCap + creditable);
      refreshCapMetrics(recipient);

      const recWallet = ensureWallet(draft, recipient.userId, recipient.memberCode);
      recWallet.levelIncomeBalance = roundMoney(recWallet.levelIncomeBalance + creditable);
      recWallet.availableBalance = roundMoney(recWallet.availableBalance + creditable);
      recWallet.totalCredited = roundMoney(recWallet.totalCredited + creditable);
      recWallet.updatedAt = now;

      draft.walletTransactions.unshift({
        id: generateId('wtx'),
        transactionId: nextTransactionId(draft),
        userId: recipient.userId,
        memberCode: recipient.memberCode,
        idCode: recipient.idCode,
        walletSection: 'level',
        incomeType: 'roi_level_income',
        direction: 'credit',
        amount: creditable,
        unit: 'USD',
        referenceId: `${periodKey}-L${level}-${node.idCode}`,
        status: 'completed',
        description: `ROI Level ${level} (${percentage}% of $${creditedRoi.toFixed(4)} ROI) from ${node.idCode}`,
        createdAt: now,
      });

      pushNotification(
        draft,
        recipient.userId,
        'level_income_credited',
        `ROI Level Income: $${creditable.toFixed(4)}`,
        `Level ${level} (${percentage}% of ROI) from ${node.idCode} for ${periodKey}.`,
        roiId
      );

      totalLevelIncomeCredited = roundMoney(totalLevelIncomeCredited + creditable);
    }
  }

  pushAudit(
    draft,
    'super_admin',
    adminId,
    adminLabel,
    'RUN_MONTHLY_ROI_BATCH',
    'ROILedger',
    periodKey,
    `Processed ${processedIds} IDs (date ${payoutDate}). Skipped duplicates: ${skippedDuplicate}. Capped: ${cappedIds}. ROI credited: $${totalRoiCredited.toFixed(4)}. Level income: $${totalLevelIncomeCredited.toFixed(4)}. Flash: $${totalLevelFlash.toFixed(4)}. Locked missed: $${totalLockedMissed.toFixed(4)}.`
  );

  return {
    periodKey,
    payoutDate,
    processedIds,
    skippedDuplicate,
    cappedIds,
    totalRoiCredited,
    totalLevelIncomeCredited,
    totalLevelFlash,
    totalLockedMissed,
  };
}

export interface GenealogyTreeNode {
  idCode: string;
  memberCode: string;
  memberName: string;
  packageName: string;
  investmentAmount: number;
  activationStatus: UserIdEntity['activationStatus'];
  joiningDate: string;
  directCount: number;
  totalBusiness: number;
  unlockedLevels: number[];
  parentIdCode: string | null;
  remainingCap: number;
  activeCapAmount: number;
  children: GenealogyTreeNode[];
}

export function buildGenealogyTree(
  draft: DatabaseState,
  rootIdCode: string,
  maxDepth = 10
): GenealogyTreeNode | null {
  const root = draft.userIds.find((u) => u.idCode === rootIdCode);
  if (!root) return null;

  const visit = (node: UserIdEntity, depth: number, seen: Set<string>): GenealogyTreeNode => {
    seen.add(node.idCode);
    const directChildren = draft.userIds
      .filter((u) => u.parentIdCode === node.idCode && !seen.has(u.idCode))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    return {
      idCode: node.idCode,
      memberCode: node.memberCode,
      memberName: node.memberName,
      packageName: node.packageName,
      investmentAmount: node.investmentAmount,
      activationStatus: node.activationStatus,
      joiningDate: node.createdAt,
      directCount: directChildren.length,
      totalBusiness: roundMoney(node.teamBusinessVolume + (node.activationStatus === 'active' || node.activationStatus === 'capped' ? node.investmentAmount : 0)),
      unlockedLevels: node.unlockedLevels,
      parentIdCode: node.parentIdCode,
      remainingCap: node.remainingCap,
      activeCapAmount: node.activeCapAmount,
      children: depth < maxDepth ? directChildren.map((child) => visit(child, depth + 1, new Set(seen))) : [],
    };
  };

  return visit(root, 0, new Set());
}

export function computeLevelUnlockStatus(draft: DatabaseState, node: UserIdEntity) {
  const tiers = draft.settings.levelUnlockTiers;
  const vol = node.qualifyingNewBusiness;
  const unlockedSet = new Set(node.unlockedLevels || []);

  const nextTier = tiers.find((t) => vol + 0.0001 < t.cumulativeRequired) || null;
  const remainingToNext = nextTier ? roundMoney(Math.max(0, nextTier.cumulativeRequired - vol)) : 0;

  return {
    unlockedLevels: Array.from(unlockedSet).sort((a, b) => a - b),
    completedBusinessVolume: roundMoney(vol),
    nextTargetLabel: nextTier ? nextTier.label : 'All 10 Levels Unlocked',
    nextTargetVolume: nextTier ? nextTier.cumulativeRequired : 3500,
    remainingVolume: remainingToNext,
    tiers: tiers.map((t) => ({
      ...t,
      achieved: vol + 0.0001 >= t.cumulativeRequired && (node.activationStatus === 'active' || node.activationStatus === 'capped' || t.cumulativeRequired > 0),
    })),
  };
}
