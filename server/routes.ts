import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { readDb, withTransaction, isMongoConfigured, getStorageMode, consumeAuthRateLimit, revokeSessionToken, isSessionTokenRevoked } from './db.ts';
import {
  generateId,
  generateAuthenticatorSecret,
  encryptAuthenticatorSecret,
  decryptAuthenticatorSecret,
  verifyAuthenticatorCode,
  hashPassword,
  isValidEmail,
  isValidImageDataUrl,
  isValidPhone,
  isValidTxHash,
  roundMoney,
  safeCsvCell,
  sanitizeString,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from './security.ts';
import {
  approvePaymentAndActivate,
  buildGenealogyTree,
  computeLevelUnlockStatus,
  ensureWallet,
  getDescendants,
  getHighestRank,
  getUplineChain,
  getUserTotalTeamBusiness,
  nextMemberCode,
  nextPaymentReference,
  nextTicketCode,
  nextTransactionId,
  pushAudit,
  pushNotification,
  runMonthlyRoiBatch,
} from './mlmEngine.ts';
import { MONGO_COLLECTIONS } from './mongoModels.ts';
import type { DatabaseState, UserIdEntity } from './types.ts';

declare global {
  namespace Express {
    interface Request {
      session?: SessionPayload;
    }
  }
}

function stripUser(user: DatabaseState['users'][number]) {
  const { passwordHash: _ph, passwordSalt: _ps, authenticatorSecretEncrypted: _totp, ...safe } = user;
  return safe;
}

function stripAdmin(admin: DatabaseState['admins'][number]) {
  const { passwordHash: _ph, passwordSalt: _ps, ...safe } = admin;
  return safe;
}

function stripFinanceUser(user: DatabaseState['users'][number]) {
  const {
    address: _address,
    panNumber: _pan,
    profileImageDataUrl: _photo,
    walletAddress: _walletAddress,
    walletQrImageDataUrl: _walletQr,
    ...safe
  } = stripUser(user);
  return safe;
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith('avenja_session='));
  return cookie ? decodeURIComponent(cookie.slice('avenja_session='.length)) : null;
}

function setSessionCookie(res: Response, token: string) {
  res.cookie('avenja_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

const authenticatorAttempts = new Map<string, { startedAt: number; count: number }>();

function authRateLimit(scope: string, limit: number, windowMs: number, identity: (req: Request) => string = (req) => '') {
  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const identityValue = identity(req).trim().toLowerCase();
    const key = crypto.createHash('sha256').update([scope, ip, identityValue].join('|')).digest('hex');
    try {
      const result = await consumeAuthRateLimit(key, limit, windowMs);
      res.setHeader('RateLimit-Limit', String(limit));
      res.setHeader('RateLimit-Remaining', String(result.remaining));
      res.setHeader('RateLimit-Reset', String(Math.ceil(Date.now() / 1000) + result.retryAfterSeconds));
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
        return;
      }
      next();
    } catch (error) {
      console.error('[AUTH] Shared rate limiter unavailable:', error);
      res.status(503).json({ error: 'Authentication is temporarily unavailable. Please try again shortly.' });
    }
  };
}

const memberLoginRateLimit = authRateLimit('member-login', 12, 15 * 60 * 1000, (req) => String(req.body?.email || ''));
const adminLoginRateLimit = authRateLimit('admin-login', 8, 15 * 60 * 1000, (req) => String(req.body?.email || ''));
const registrationRateLimit = authRateLimit('registration', 5, 60 * 60 * 1000);
const publicContactRateLimit = authRateLimit('public-contact', 5, 60 * 60 * 1000);
const securitySetupConfirmRateLimit = authRateLimit('security-setup-confirm', 6, 10 * 60 * 1000, (req) => {
  const token = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
  return verifySessionToken(token)?.sub || 'invalid-challenge';
});
const memberOtpRateLimit = authRateLimit('member-authenticator', 6, 10 * 60 * 1000, (req) => {
  const token = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
  return verifySessionToken(token)?.sub || 'invalid-challenge';
});
const adminOtpRateLimit = authRateLimit('admin-authenticator', 6, 10 * 60 * 1000, (req) => {
  const token = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
  return verifySessionToken(token)?.sub || 'invalid-challenge';
});
const memberAuthenticatorDisableRateLimit = authRateLimit('member-authenticator-disable', 6, 10 * 60 * 1000, (req) => req.session?.sub || 'unknown-member');

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const rawToken = extractBearer(req);
  const payload = verifySessionToken(rawToken);
  if (!payload) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  try {
    if (rawToken && await isSessionTokenRevoked(rawToken)) {
      res.status(401).json({ error: 'This session has been signed out. Please sign in again.' });
      return;
    }
  } catch (error) {
    console.error('[AUTH] Session revocation check unavailable:', error);
    res.status(503).json({ error: 'Authentication is temporarily unavailable. Please try again shortly.' });
    return;
  }
  const db = readDb();
  if (payload.sub === 'env_company_master') {
    const masterEmail = (process.env.COMPANY_MASTER_EMAIL || '').trim().toLowerCase();
    if (!isCompanyMasterConfigured() || payload.role !== 'super_admin' || payload.email !== masterEmail) {
      res.status(401).json({ error: 'Company Master credentials are no longer valid. Please sign in again.' });
      return;
    }
  } else if (payload.role === 'member') {
    const user = db.users.find((entry) => entry.id === payload.sub);
    if (!user || user.status === 'suspended') {
      res.status(401).json({ error: 'This account is unavailable. Please sign in again or contact support.' });
      return;
    }
    if (payload.sub !== COMPANY_MASTER_USER_ID && !user.termsAcceptedAt) {
      res.status(401).json({ error: 'Please accept the Terms & Conditions and sign in again.' });
      return;
    }
  } else if (payload.sub !== 'env_super_admin') {
    const admin = db.admins.find((entry) => entry.id === payload.sub);
    if (!admin || !admin.active || admin.role !== payload.role) {
      res.status(401).json({ error: 'Administrator account is inactive or no longer valid. Please sign in again.' });
      return;
    }
  }
  req.session = payload;
  next();
}

function requireMember(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.session?.role !== 'member') {
      res.status(403).json({ error: 'Member account access required.' });
      return;
    }
    next();
  });
}

function requireAdminRoles(...allowed: Array<SessionPayload['role']>) {
  return (req: Request, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      if (!allowed.includes(req.session!.role)) {
        res.status(403).json({ error: 'Your administrator role does not have permission for this action.' });
        return;
      }
      next();
    });
  };
}

function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length >= 8);
}

function publicSettings(db: DatabaseState) {
  const s = db.settings;
  return {
    siteName: s.siteName,
    tagline: s.tagline,
    supportEmail: s.supportEmail,
    contactPhone: s.contactPhone,
    companyAddress: s.companyAddress,
    monthlyRoiRate: s.monthlyRoiRate,
    investorCapMultiplier: s.investorCapMultiplier,
    participantCapMultiplier: s.participantCapMultiplier,
    allowMultipleIds: s.allowMultipleIds,
    maxIdsPerUser: s.maxIdsPerUser,
    directReferralRates: s.directReferralRates,
    roiLevelRates: s.roiLevelRates,
    levelUnlockTiers: s.levelUnlockTiers,
    ranks: s.ranks,
    bep20WalletAddress: s.bep20WalletAddress,
    bep20AssetLabel: s.bep20AssetLabel,
    bep20QrDataUrl: s.bep20QrDataUrl,
    paymentInstructions: s.paymentInstructions,
    paymentConfirmationRules: s.paymentConfirmationRules,
    flashTreatmentLabel: s.flashTreatmentLabel,
  };
}

function isCompanyMasterConfigured(): boolean {
  const email = (process.env.COMPANY_MASTER_EMAIL || '').trim().toLowerCase();
  const password = process.env.COMPANY_MASTER_PASSWORD || '';
  return isValidEmail(email) && password.length >= 12;
}

const COMPANY_MASTER_USER_ID = 'company_master_root';
const COMPANY_MASTER_MEMBER_CODE = 'AVJ100000';
const COMPANY_MASTER_ID_CODE = 'AVJ100000-01';

function ensureCompanyMasterRoot(draft: DatabaseState): UserIdEntity {
  const existingUser = draft.users.find((user) => user.id === COMPANY_MASTER_USER_ID || user.memberCode === COMPANY_MASTER_MEMBER_CODE);
  const existingNode = draft.userIds.find((node) => node.idCode === COMPANY_MASTER_ID_CODE);
  if (existingUser || existingNode) {
    if (!existingUser || !existingNode || existingNode.userId !== COMPANY_MASTER_USER_ID || existingUser.id !== COMPANY_MASTER_USER_ID) {
      throw new Error('Company Master root ID No. 1 conflicts with existing records. No records were changed; manual review is required.');
    }
    return existingNode;
  }

  const email = (process.env.COMPANY_MASTER_EMAIL || '').trim().toLowerCase();
  const pkg = draft.packages.find((item) => item.id === 'pkg_starter') || draft.packages[0];
  if (!pkg) throw new Error('Cannot create Company Master root: no membership package exists.');

  const now = new Date().toISOString();
  const disabledCredential = hashPassword(generateId('disabled_master_login'));
  const user: DatabaseState['users'][number] = {
    id: COMPANY_MASTER_USER_ID,
    memberCode: COMPANY_MASTER_MEMBER_CODE,
    referralNumber: COMPANY_MASTER_MEMBER_CODE,
    fullName: 'AVENJAUNITY Company Master',
    mobile: '',
    email,
    passwordHash: disabledCredential.hash,
    passwordSalt: disabledCredential.salt,
    sponsorUserId: null,
    sponsorMemberCode: null,
    sponsorIdCode: null,
    role: 'member',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  draft.users.push(user);

  const root: UserIdEntity = {
    id: 'company_master_root_id',
    idCode: COMPANY_MASTER_ID_CODE,
    sequence: 1,
    userId: COMPANY_MASTER_USER_ID,
    memberCode: COMPANY_MASTER_MEMBER_CODE,
    memberName: 'AVENJAUNITY Company Master',
    packageId: pkg.id,
    packageName: 'Company Master Root',
    investmentAmount: 0,
    parentIdCode: null,
    parentUserId: null,
    sponsorIdCode: null,
    sponsorUserId: null,
    positionIndex: 1,
    activationStatus: 'active',
    activatedAt: now,
    cycleNumber: 1,
    investorCapMultiplier: draft.settings.investorCapMultiplier,
    participantCapMultiplier: draft.settings.participantCapMultiplier,
    investorCapAmount: 0,
    participantCapAmount: 0,
    isBusinessParticipant: false,
    activeCapAmount: 0,
    totalRoiPaid: 0,
    totalCommissionPaidTowardsCap: 0,
    totalPaidTowardsCap: 0,
    remainingCap: 0,
    capReached: true,
    directBusinessVolume: 0,
    teamBusinessVolume: 0,
    qualifyingNewBusiness: 0,
    unlockedLevels: [],
    lastRoiPeriod: null,
    upgradeHistory: [],
    createdAt: now,
    updatedAt: now,
  };
  draft.userIds.push(root);
  draft.genealogy.push({
    id: 'company_master_root_genealogy',
    nodeIdCode: COMPANY_MASTER_ID_CODE,
    userId: COMPANY_MASTER_USER_ID,
    parentIdCode: null,
    sponsorIdCode: null,
    depth: 0,
    path: [],
    createdAt: now,
  });
  ensureWallet(draft, COMPANY_MASTER_USER_ID, COMPANY_MASTER_MEMBER_CODE);
  return root;
}


async function verifyTurnstileToken(token: unknown, _remoteIp?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    console.error('[TURNSTILE] TURNSTILE_SECRET_KEY is missing or empty.');
    return false;
  }
  if (typeof token !== 'string' || !token.trim()) {
    console.error('[TURNSTILE] Request did not contain a verification token.');
    return false;
  }
  try {
    // Do not send req.ip here: behind Render's proxy it may not be the visitor IP.
    // Cloudflare treats remoteip as optional, and omitting it avoids false rejections.
    const body = new URLSearchParams({ secret, response: token.trim() });
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) {
      console.error('[TURNSTILE] Cloudflare Siteverify HTTP failure:', response.status);
      return false;
    }
    const result = await response.json() as { success?: boolean; ['error-codes']?: string[]; hostname?: string };
    if (result.success !== true) {
      console.error('[TURNSTILE] Cloudflare rejected verification:', result['error-codes'] ?? ['unknown-error'], 'hostname:', result.hostname ?? 'unavailable');
      return false;
    }
    // Cloudflare already binds a successful token to the hostname allowed by
    // the Turnstile widget configuration. Keep an optional server-side allowlist
    // for deployments that need one, rather than hard-coding a single frontend
    // host (the same API is served from Vercel and Render).
    const allowedHostnames = (process.env.TURNSTILE_ALLOWED_HOSTNAMES || '')
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean);
    const verifiedHostname = (result.hostname || '').trim().toLowerCase();
    if (allowedHostnames.length > 0 && (!verifiedHostname || !allowedHostnames.includes(verifiedHostname))) {
      console.error('[TURNSTILE] Unexpected verification hostname:', verifiedHostname || 'unavailable');
      return false;
    }
    console.info('[TURNSTILE] Verification succeeded for hostname:', verifiedHostname || 'unavailable');
    return true;
  } catch (error) {
    console.error('[TURNSTILE] Siteverify request failed:', error instanceof Error ? error.message : 'unknown error');
    return false;
  }
}

export function createApiRouter() {
  const router = express.Router();

  // ================= PUBLIC ROUTES =================
  router.get('/public/bootstrap', (_req, res) => {
    const db = readDb();
    res.json({
      packages: [...db.packages].sort((a, b) => a.order - b.order),
      settings: publicSettings(db),
      platformMetrics: {
        totalMembers: db.users.length,
        activeIds: db.userIds.filter((i) => i.activationStatus === 'active').length,
        totalRanks: db.settings.ranks.length,
        totalPackages: db.packages.filter((p) => p.active).length,
      },
      adminSetupRequired: db.admins.length === 0 && !isEnvAdminConfigured() && !isCompanyMasterConfigured(),
      storageMode: getStorageMode(),
    });
  });

  router.post('/public/contact', publicContactRateLimit, async (req, res) => {
    try {
      const fullName = sanitizeString(req.body?.fullName, 120);
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const subject = sanitizeString(req.body?.subject, 160);
      const message = sanitizeString(req.body?.message, 2000);

      if (!fullName || !isValidEmail(email) || !subject || message.length < 10) {
        res.status(400).json({ error: 'Please complete all contact fields with a valid email and message.' });
        return;
      }

      await withTransaction((draft) => {
        draft.contactInquiries.unshift({
          id: generateId('inq'),
          fullName,
          email,
          subject,
          message,
          createdAt: new Date().toISOString(),
        });
        pushNotification(
          draft,
          'ADMIN',
          'new_id_purchase',
          `New Contact Inquiry: ${subject}`,
          `From ${fullName} (${email})`,
          null
        );
      });

      res.json({ ok: true, message: 'Inquiry submitted. Our support team will respond shortly.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to submit inquiry.' });
    }
  });

  // Lookup sponsor name safely for registration form UX
  router.get('/public/sponsor/:code', (req, res) => {
    const code = sanitizeString(req.params.code, 40).toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Sponsor code required.' });
      return;
    }
    const db = readDb();
    const byIdCode = db.userIds.find((u) => u.idCode.toUpperCase() === code);
    if (byIdCode) {
      res.json({
        found: true,
        sponsorMemberCode: byIdCode.memberCode,
        sponsorIdCode: byIdCode.idCode,
        sponsorName: byIdCode.memberName,
      });
      return;
    }
    const byMember = db.users.find((u) => u.memberCode.toUpperCase() === code || u.referralNumber.toUpperCase() === code);
    if (byMember) {
      const firstId = db.userIds.find((i) => i.userId === byMember.id);
      res.json({
        found: true,
        sponsorMemberCode: byMember.memberCode,
        sponsorIdCode: firstId?.idCode || `${byMember.memberCode}-01`,
        sponsorName: byMember.fullName,
      });
      return;
    }
    res.json({ found: false });
  });

  // ================= AUTHENTICATION =================
  router.post('/auth/register', registrationRateLimit, async (req, res) => {
    try {
      if (!(await verifyTurnstileToken(req.body?.turnstileToken, req.ip))) {
        res.status(403).json({ error: 'Human verification failed. Please try again.' });
        return;
      }
      const fullName = sanitizeString(req.body?.fullName, 120);
      const mobile = sanitizeString(req.body?.mobile, 30);
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
      const referralInput = sanitizeString(req.body?.referralNumber, 40).toUpperCase();
      const initialPackageId = sanitizeString(req.body?.packageId, 60) || 'pkg_gold';

      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (!isValidPhone(mobile)) {
        res.status(400).json({ error: 'Enter a valid mobile number.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      if (confirmPassword !== password) {
        res.status(400).json({ error: 'Passwords do not match.' });
        return;
      }
      if (req.body?.acceptedTerms !== true) {
        res.status(400).json({ error: 'Please accept the Terms & Conditions to create your account.' });
        return;
      }

      const result = await withTransaction((draft) => {
        const companyRoot = isCompanyMasterConfigured() ? ensureCompanyMasterRoot(draft) : null;
        if (draft.users.some((u) => u.email.toLowerCase() === email)) {
          throw new Error('An account with this email address already exists.');
        }

        const pkg = draft.packages.find((p) => p.id === initialPackageId && p.active) || draft.packages[0];
        if (!pkg) {
          throw new Error('No active membership package available.');
        }

        let sponsorUserId: string | null = null;
        let sponsorMemberCode: string | null = null;
        let sponsorIdCode: string | null = null;

        if (referralInput) {
          const matchedNode = draft.userIds.find((i) => i.idCode.toUpperCase() === referralInput);
          if (matchedNode) {
            sponsorUserId = matchedNode.userId;
            sponsorMemberCode = matchedNode.memberCode;
            sponsorIdCode = matchedNode.idCode;
          } else {
            const matchedUser = draft.users.find(
              (u) => u.referralNumber.toUpperCase() === referralInput || u.memberCode.toUpperCase() === referralInput
            );
            if (!matchedUser) {
              throw new Error(`Referral number "${referralInput}" was not found.`);
            }
            const firstNode = draft.userIds.find((i) => i.userId === matchedUser.id);
            sponsorUserId = matchedUser.id;
            sponsorMemberCode = matchedUser.memberCode;
            sponsorIdCode = firstNode ? firstNode.idCode : null;
          }
        } else if (companyRoot) {
          sponsorUserId = COMPANY_MASTER_USER_ID;
          sponsorMemberCode = COMPANY_MASTER_MEMBER_CODE;
          sponsorIdCode = companyRoot.idCode;
        }

        const memberCode = nextMemberCode(draft);
        const userId = generateId('usr');
        const { hash, salt } = hashPassword(password);
        const now = new Date().toISOString();

        const user = {
          id: userId,
          memberCode,
          referralNumber: memberCode,
          fullName,
          mobile,
          email,
          passwordHash: hash,
          passwordSalt: salt,
          sponsorUserId,
          sponsorMemberCode,
          sponsorIdCode,
          role: 'member' as const,
          status: 'inactive' as const,
          termsAcceptedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        draft.users.push(user);

        // Create primary UserID (-01) awaiting BEP20 payment verification
        const idCode = `${memberCode}-01`;
        const parentNode = sponsorIdCode ? draft.userIds.find((i) => i.idCode === sponsorIdCode) : null;
        const siblingsCount = parentNode
          ? draft.userIds.filter((i) => i.parentIdCode === parentNode.idCode).length
          : draft.userIds.filter((i) => i.parentIdCode === null).length;

        const userIdRecord: UserIdEntity = {
          id: generateId('uid'),
          idCode,
          sequence: 1,
          userId,
          memberCode,
          memberName: fullName,
          packageId: pkg.id,
          packageName: pkg.name,
          investmentAmount: pkg.amount,
          parentIdCode: parentNode ? parentNode.idCode : null,
          parentUserId: parentNode ? parentNode.userId : null,
          sponsorIdCode: parentNode ? parentNode.idCode : null,
          sponsorUserId: parentNode ? parentNode.userId : null,
          positionIndex: siblingsCount + 1,
          activationStatus: 'pending_payment',
          activatedAt: null,
          cycleNumber: 1,
          investorCapMultiplier: draft.settings.investorCapMultiplier,
          participantCapMultiplier: draft.settings.participantCapMultiplier,
          investorCapAmount: roundMoney(pkg.amount * draft.settings.investorCapMultiplier),
          participantCapAmount: roundMoney(pkg.amount * draft.settings.participantCapMultiplier),
          isBusinessParticipant: false,
          activeCapAmount: roundMoney(pkg.amount * draft.settings.investorCapMultiplier),
          totalRoiPaid: 0,
          totalCommissionPaidTowardsCap: 0,
          totalPaidTowardsCap: 0,
          remainingCap: roundMoney(pkg.amount * draft.settings.investorCapMultiplier),
          capReached: false,
          directBusinessVolume: 0,
          teamBusinessVolume: 0,
          qualifyingNewBusiness: 0,
          unlockedLevels: [],
          lastRoiPeriod: null,
          upgradeHistory: [],
          createdAt: now,
          updatedAt: now,
        };
        draft.userIds.push(userIdRecord);

        // Genealogy record
        const parentGeo = parentNode
          ? draft.genealogy.find((g) => g.nodeIdCode === parentNode.idCode)
          : null;
        draft.genealogy.push({
          id: generateId('geo'),
          nodeIdCode: idCode,
          userId,
          parentIdCode: parentNode ? parentNode.idCode : null,
          sponsorIdCode: parentNode ? parentNode.idCode : null,
          depth: parentGeo ? parentGeo.depth + 1 : 0,
          path: parentGeo ? [...parentGeo.path, parentNode!.idCode] : [],
          createdAt: now,
        });

        // Referral record
        if (parentNode && sponsorUserId && sponsorMemberCode) {
          draft.referrals.unshift({
            id: generateId('ref'),
            sponsorUserId,
            sponsorMemberCode,
            sponsorIdCode: parentNode.idCode,
            referredUserId: userId,
            referredMemberCode: memberCode,
            referredIdCode: idCode,
            createdAt: now,
          });
          pushNotification(
            draft,
            sponsorUserId,
            'new_referral',
            `New Referral Joined: ${memberCode}`,
            `${fullName} registered under ${parentNode.idCode}.`,
            idCode
          );
        }

        ensureWallet(draft, userId, memberCode);

        pushNotification(
          draft,
          userId,
          'registration',
          `Welcome to ${draft.settings.siteName}`,
          `Your member ID is ${memberCode} and primary position is ${idCode}. Submit your BEP20 payment to activate.`,
          idCode
        );

        pushAudit(
          draft,
          'member',
          userId,
          memberCode,
          'MEMBER_REGISTER',
          'User',
          memberCode,
          `Registered ${email} with primary ID ${idCode} (sponsor: ${sponsorIdCode || 'ROOT'}).`
        );

        return { user: stripUser(user), primaryId: userIdRecord };
      });

      const token = signSessionToken({ sub: result.user.id, role: 'member', email: result.user.email, name: result.user.fullName, memberCode: result.user.memberCode });
      setSessionCookie(res, token);
      res.status(201).json({ ...result, token });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  router.post('/auth/login', memberLoginRateLimit, async (req, res) => {
    if (!(await verifyTurnstileToken(req.body?.turnstileToken, req.ip))) {
      res.status(403).json({ error: 'Human verification failed. Please try again.' });
      return;
    }
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    if (isCompanyMasterConfigured()) {
      const masterEmail = (process.env.COMPANY_MASTER_EMAIL || '').trim().toLowerCase();
      const masterPassword = process.env.COMPANY_MASTER_PASSWORD || '';
      if (email === masterEmail) {
        const candidate = hashPassword(masterPassword);
        if (verifyPassword(password, candidate.hash, candidate.salt)) {
          try {
            await withTransaction((draft) => { ensureCompanyMasterRoot(draft); });
          } catch (err) {
            res.status(503).json({ error: err instanceof Error ? err.message : 'Company Master root setup failed.' });
            return;
          }
          const masterPayload = { sub: 'env_company_master', role: 'super_admin' as const, email: masterEmail, name: 'AVENJAUNITY Company Master', memberCode: COMPANY_MASTER_MEMBER_CODE };
          const token = signSessionToken(masterPayload);
          setSessionCookie(res, token);
          const admin = { id: masterPayload.sub, email: masterPayload.email, fullName: masterPayload.name, role: masterPayload.role, active: true };
          res.json({ token, admin });
          return;
        }
      }
    }

    let db = readDb();
    let user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended. Contact support.' });
      return;
    }
    if (!user.termsAcceptedAt) {
      if (req.body?.acceptedTerms !== true) {
        res.status(428).json({ termsAcceptanceRequired: true, error: 'Please accept the Terms & Conditions once to continue.' });
        return;
      }
      await withTransaction((draft) => {
        const current = draft.users.find((entry) => entry.id === user!.id);
        if (current && !current.termsAcceptedAt) current.termsAcceptedAt = new Date().toISOString();
      });
      db = readDb();
      user = db.users.find((u) => u.id === email || u.email.toLowerCase() === email) || user;
    }

    const token = signSessionToken({ sub: user.id, role: 'member', email: user.email, name: user.fullName, memberCode: user.memberCode });
    setSessionCookie(res, token);
    res.json({ token, user: stripUser(user) });
  });


  router.post('/auth/verify-authenticator', memberOtpRateLimit, async (req, res) => {
    const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
    const code = sanitizeString(req.body?.code, 6);
    const challenge = verifySessionToken(challengeToken);
    if (!challenge || challenge.role !== 'member' || !['authenticator_setup', 'authenticator_verify'].includes(challenge.purpose || '')) {
      res.status(401).json({ error: 'Authenticator setup expired. Please sign in again.' });
      return;
    }
    const db = readDb();
    const user = db.users.find((entry) => entry.id === challenge.sub);
    if (!user || user.status === 'suspended') {
      res.status(401).json({ error: 'This member account is unavailable.' });
      return;
    }
    const attemptNow = Date.now();
    const attempts = authenticatorAttempts.get(challenge.sub);
    if (attempts && attemptNow - attempts.startedAt < 10 * 60 * 1000 && attempts.count >= 5) {
      res.status(429).json({ error: 'Too many incorrect authenticator codes. Please wait 10 minutes and try again.' });
      return;
    }
    try {
      const secret = challenge.purpose === 'authenticator_setup'
        ? challenge.totpSecret || ''
        : user.authenticatorSecretEncrypted ? decryptAuthenticatorSecret(user.authenticatorSecretEncrypted) : '';
      if (!secret || !verifyAuthenticatorCode(secret, code)) {
        const current = authenticatorAttempts.get(challenge.sub);
        if (!current || attemptNow - current.startedAt >= 10 * 60 * 1000) authenticatorAttempts.set(challenge.sub, { startedAt: attemptNow, count: 1 });
        else current.count += 1;
        res.status(401).json({ error: 'Invalid authenticator code. Check your app and try again.' });
        return;
      }
      authenticatorAttempts.delete(challenge.sub);
      if (challenge.purpose === 'authenticator_setup') {
        await withTransaction((draft) => {
          const current = draft.users.find((entry) => entry.id === challenge.sub);
          if (!current) throw new Error('Member account was not found.');
          if (current.authenticatorSecretEncrypted) throw new Error('Authenticator is already configured for this account.');
          current.authenticatorSecretEncrypted = encryptAuthenticatorSecret(secret);
        });
      }
      const token = signSessionToken({ sub: user.id, role: 'member', email: user.email, name: user.fullName, memberCode: user.memberCode, authenticatorVerified: true });
      setSessionCookie(res, token);
      const refreshed = readDb().users.find((entry) => entry.id === user.id) || user;
      res.json({ token, user: stripUser(refreshed) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Authenticator verification failed.' });
    }
  });

  router.post('/auth/verify-admin-authenticator', adminOtpRateLimit, async (req, res) => {
    const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
    const code = sanitizeString(req.body?.code, 6);
    const challenge = verifySessionToken(challengeToken);
    if (!challenge || challenge.role === 'member' || !['security_setup', 'security_verify'].includes(challenge.purpose || '')) {
      res.status(401).json({ error: 'Administrator authenticator challenge expired. Please sign in again.' });
      return;
    }
    const key = `admin:${challenge.sub}`;
    const now = Date.now();
    const attempts = authenticatorAttempts.get(key);
    if (attempts && now - attempts.startedAt < 10 * 60 * 1000 && attempts.count >= 5) {
      res.status(429).json({ error: 'Too many incorrect codes. Please wait 10 minutes and try again.' });
      return;
    }
    try {
      const db = readDb();
      const factor = db.authenticatorFactors.find((entry) => entry.accountId === challenge.sub && entry.role === challenge.role);
      let secret = '';
      if (challenge.purpose === 'security_setup') {
        if (factor || !challenge.totpSecret) throw new Error('Authenticator state changed. Sign in again.');
        secret = challenge.totpSecret;
      } else {
        if (!factor) throw new Error('Authenticator is not linked. Sign in again to set it up.');
        secret = decryptAuthenticatorSecret(factor.secretEncrypted);
      }
      if (!verifyAuthenticatorCode(secret, code)) {
        if (!attempts || now - attempts.startedAt >= 10 * 60 * 1000) authenticatorAttempts.set(key, { startedAt: now, count: 1 });
        else attempts.count += 1;
        res.status(401).json({ error: 'Invalid authenticator code. Check your app and try again.' });
        return;
      }
      if (challenge.purpose === 'security_setup') {
        await withTransaction((draft) => {
          if (draft.authenticatorFactors.some((entry) => entry.accountId === challenge.sub && entry.role === challenge.role)) {
            throw new Error('Authenticator is already linked. Existing security settings were preserved.');
          }
          draft.authenticatorFactors.push({
            accountId: challenge.sub,
            role: challenge.role as 'super_admin' | 'finance_admin' | 'support_admin',
            secretEncrypted: encryptAuthenticatorSecret(secret),
            enabledAt: new Date().toISOString(),
          });
          pushAudit(draft, challenge.role as 'super_admin' | 'finance_admin' | 'support_admin', challenge.sub, challenge.email, 'ADMIN_AUTHENTICATOR_ENABLED', 'AdminSecurity', challenge.sub, 'Administrator authenticator enrolled.');
        });
      }
      authenticatorAttempts.delete(key);
      const token = signSessionToken({
        sub: challenge.sub, role: challenge.role, email: challenge.email, name: challenge.name,
        memberCode: challenge.memberCode, authenticatorVerified: true,
      });
      setSessionCookie(res, token);
      const admin = challenge.sub === 'env_super_admin' || challenge.sub === 'env_company_master'
        ? { id: challenge.sub, email: challenge.email, fullName: challenge.name, role: challenge.role, active: true }
        : (() => {
            const current = readDb().admins.find((entry) => entry.id === challenge.sub);
            return current ? stripAdmin(current) : null;
          })();
      if (!admin) {
        res.status(401).json({ error: 'Administrator account is no longer available.' });
        return;
      }
      res.json({ token, admin });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Authenticator verification failed.' });
    }
  });

  // Super Admin controlled authenticator reset. The target must enroll again at next sign-in.
  router.post('/admin/security/authenticator/reset', requireAdminRoles('super_admin'), async (req, res) => {
    const accountType = req.body?.accountType === 'admin' ? 'admin' : req.body?.accountType === 'member' ? 'member' : '';
    const identifier = sanitizeString(req.body?.identifier, 160).trim();
    if (!accountType || !identifier) {
      res.status(400).json({ error: 'Choose an account type and enter its account ID, member code, or email.' });
      return;
    }
    try {
      const result = await withTransaction((draft) => {
        if (accountType === 'member') {
          const user = draft.users.find((entry) => entry.id === identifier || entry.memberCode.toLowerCase() === identifier.toLowerCase() || entry.email.toLowerCase() === identifier.toLowerCase());
          if (!user) throw new Error('Member account not found.');
          if (!user.authenticatorSecretEncrypted) throw new Error('This member has no linked authenticator to reset.');
          delete user.authenticatorSecretEncrypted;
          const changedAt = new Date();
          user.withdrawalBlockedUntil = new Date(changedAt.getTime() + 24 * 60 * 60 * 1000).toISOString();
          pushNotification(draft, user.id, 'withdrawal_rejected', 'Withdrawal temporarily locked for security', 'Your authenticator was reset by an administrator. Withdrawals are blocked for 24 hours from this security change. Other account features remain available.');
          pushAudit(draft, 'super_admin', req.session!.sub, req.session!.email, 'MEMBER_AUTHENTICATOR_RESET', 'MemberSecurity', user.memberCode, `Authenticator reset by Super Admin; withdrawal locked until ${user.withdrawalBlockedUntil}.`);
          return { account: user.memberCode, type: 'member', withdrawalBlockedUntil: user.withdrawalBlockedUntil };
        }
        const normalizedIdentifier = identifier.toLowerCase();
        const admin = draft.admins.find((entry) => entry.id.toLowerCase() === normalizedIdentifier || entry.email.toLowerCase() === normalizedIdentifier);
        const companyMasterEmail = (process.env.COMPANY_MASTER_EMAIL || '').trim().toLowerCase();
        const envSuperAdminEmail = (process.env.ADMIN_EMAIL || 'admin@avenjaunity.com').trim().toLowerCase();
        const envAccountId = identifier === 'env_super_admin' || (envSuperAdminEmail && normalizedIdentifier === envSuperAdminEmail)
          ? 'env_super_admin'
          : identifier === 'env_company_master' || (companyMasterEmail && normalizedIdentifier === companyMasterEmail)
            ? 'env_company_master'
            : '';
        const accountId = admin?.id || envAccountId;
        if (!accountId) throw new Error('Administrator account not found. Enter the administrator email or account ID.');
        const accountRole = admin?.role || 'super_admin';
        const index = draft.authenticatorFactors.findIndex((factor) => factor.accountId === accountId && factor.role === accountRole);
        if (index < 0) throw new Error('This administrator has no linked authenticator to reset.');
        draft.authenticatorFactors.splice(index, 1);
        const accountLabel = admin?.email || (accountId === 'env_company_master' ? companyMasterEmail : envSuperAdminEmail) || accountId;
        pushAudit(draft, 'super_admin', req.session!.sub, req.session!.email, 'ADMIN_AUTHENTICATOR_RESET', 'AdminSecurity', accountLabel, 'Authenticator reset by Super Admin; administrator may enable a new authenticator from Security settings.');
        return { account: accountLabel, type: 'admin' };
      });
      res.json({ ok: true, ...result, message: 'Authenticator reset. The account can enable a new authenticator from Security settings.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Authenticator reset failed.' });
    }
  });

  router.get('/auth/security/status', requireAuth, (req, res) => {
    const db = readDb();
    const session = req.session!;
    const member = session.role === 'member' ? db.users.find((u) => u.id === session.sub) : undefined;
    const enabled = session.role === 'member'
      ? Boolean(member?.authenticatorSecretEncrypted)
      : Boolean(db.authenticatorFactors.find((factor) => factor.accountId === session.sub && factor.role === session.role));
    const withdrawalBlockedUntil = member?.withdrawalBlockedUntil && new Date(member.withdrawalBlockedUntil).getTime() > Date.now() ? member.withdrawalBlockedUntil : null;
    res.json({ enabled, role: session.role, accountId: session.sub, method: 'totp', withdrawalBlockedUntil });
  });

  router.post('/auth/security/setup', requireAuth, async (req, res) => {
    try {
      const session = req.session!;
      const db = readDb();
      const existing = session.role === 'member'
        ? db.users.find((u) => u.id === session.sub)?.authenticatorSecretEncrypted
        : db.authenticatorFactors.find((factor) => factor.accountId === session.sub && factor.role === session.role)?.secretEncrypted;
      if (existing) {
        res.status(409).json({ error: 'Authenticator is already linked. No existing security setting was changed.' });
        return;
      }
      const secret = generateAuthenticatorSecret();
      const challengeToken = signSessionToken({
        sub: session.sub, role: session.role, email: session.email, name: session.name,
        memberCode: session.memberCode, purpose: 'security_setup', totpSecret: secret,
      }, 10 * 60 * 1000);
      const otpAuthUrl = `otpauth://totp/AVENJAUNITY:${encodeURIComponent(session.email)}?secret=${secret}&issuer=AVENJAUNITY&algorithm=SHA1&digits=6&period=30`;
      const authenticatorQrCode = await QRCode.toDataURL(otpAuthUrl, { width: 240, margin: 1 });
      res.json({ challengeToken, authenticatorQrCode, authenticatorSecret: secret, expiresInSeconds: 600 });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to start authenticator setup.' });
    }
  });

  router.post('/auth/security/confirm', requireAuth, securitySetupConfirmRateLimit, async (req, res) => {
    const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
    const code = sanitizeString(req.body?.code, 6);
    const challenge = verifySessionToken(challengeToken);
    const session = req.session!;
    if (!challenge || challenge.purpose !== 'security_setup' || challenge.sub !== session.sub || challenge.role !== session.role || !challenge.totpSecret) {
      res.status(401).json({ error: 'Security setup expired or does not match this account. Start again.' });
      return;
    }
    const attemptKey = `security:${session.sub}`;
    const now = Date.now();
    const attempts = authenticatorAttempts.get(attemptKey);
    if (attempts && now - attempts.startedAt < 10 * 60 * 1000 && attempts.count >= 5) {
      res.status(429).json({ error: 'Too many incorrect codes. Please wait 10 minutes and try again.' });
      return;
    }
    if (!verifyAuthenticatorCode(challenge.totpSecret, code)) {
      if (!attempts || now - attempts.startedAt >= 10 * 60 * 1000) authenticatorAttempts.set(attemptKey, { startedAt: now, count: 1 });
      else attempts.count += 1;
      res.status(401).json({ error: 'Invalid code. Check the authenticator app and try again.' });
      return;
    }
    try {
      await withTransaction((draft) => {
        if (session.role === 'member') {
          const user = draft.users.find((u) => u.id === session.sub);
          if (!user) throw new Error('Account not found.');
          if (user.authenticatorSecretEncrypted) throw new Error('Authenticator is already linked. Existing security settings were preserved.');
          user.authenticatorSecretEncrypted = encryptAuthenticatorSecret(challenge.totpSecret!);
          const changedAt = new Date();
          user.withdrawalBlockedUntil = new Date(changedAt.getTime() + 24 * 60 * 60 * 1000).toISOString();
          pushNotification(draft, user.id, 'withdrawal_rejected', '24-hour withdrawal security lock', 'Your Google Authenticator was changed or newly linked. For your protection, withdrawals are blocked for 24 hours from this change. You can continue using other account features.');
        } else {
          const existing = draft.authenticatorFactors.find((factor) => factor.accountId === session.sub && factor.role === session.role);
          if (existing) throw new Error('Authenticator is already linked. Existing security settings were preserved.');
          draft.authenticatorFactors.push({
            accountId: session.sub, role: session.role as 'super_admin' | 'finance_admin' | 'support_admin',
            secretEncrypted: encryptAuthenticatorSecret(challenge.totpSecret!), enabledAt: new Date().toISOString(),
          });
        }
      });
      authenticatorAttempts.delete(attemptKey);
      res.json({ ok: true, enabled: true, message: session.role === 'member' ? 'Authenticator linked. Withdrawals are locked for 24 hours for security.' : 'Authenticator linked successfully.', withdrawalBlockedUntil: session.role === 'member' ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : null });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to save authenticator.' });
    }
  });

  router.post('/auth/security/disable', requireAuth, memberAuthenticatorDisableRateLimit, async (req, res) => {
    const code = sanitizeString(req.body?.code, 6);
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter the current 6-digit authenticator code.' });
      return;
    }
    const session = req.session!;
    try {
      if (session.role === 'member') {
        const user = readDb().users.find((entry) => entry.id === session.sub);
        if (!user?.authenticatorSecretEncrypted) {
          res.status(409).json({ error: 'No authenticator is currently enabled.' });
          return;
        }
        if (!verifyAuthenticatorCode(decryptAuthenticatorSecret(user.authenticatorSecretEncrypted), code)) {
          res.status(401).json({ error: 'Invalid authenticator code. Authenticator was not disabled.' });
          return;
        }
        await withTransaction((draft) => {
          const current = draft.users.find((entry) => entry.id === session.sub);
          if (!current?.authenticatorSecretEncrypted) throw new Error('Authenticator state changed. Refresh and try again.');
          delete current.authenticatorSecretEncrypted;
          const changedAt = new Date();
          current.withdrawalBlockedUntil = new Date(changedAt.getTime() + 24 * 60 * 60 * 1000).toISOString();
          pushNotification(draft, current.id, 'withdrawal_rejected', '24-hour withdrawal security lock', 'Your Google Authenticator was disabled. Withdrawals are blocked for 24 hours from this security change. Link and verify your new authenticator to use withdrawal after the security hold expires.');
          pushAudit(draft, 'member', current.id, current.memberCode, 'AUTHENTICATOR_DISABLED', 'Security', current.id, `Member disabled authenticator; withdrawal locked until ${current.withdrawalBlockedUntil}.`);
        });
        res.json({ ok: true, enabled: false, message: 'Authenticator disabled. Withdrawals are now locked for 24 hours for security.', withdrawalBlockedUntil: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() });
        return;
      }

      const factor = readDb().authenticatorFactors.find((entry) => entry.accountId === session.sub && entry.role === session.role);
      if (!factor?.secretEncrypted) {
        res.status(409).json({ error: 'No authenticator is currently enabled.' });
        return;
      }
      if (!verifyAuthenticatorCode(decryptAuthenticatorSecret(factor.secretEncrypted), code)) {
        res.status(401).json({ error: 'Invalid authenticator code. Authenticator was not disabled.' });
        return;
      }
      await withTransaction((draft) => {
        const index = draft.authenticatorFactors.findIndex((entry) => entry.accountId === session.sub && entry.role === session.role);
        if (index < 0) throw new Error('Authenticator state changed. Refresh and try again.');
        draft.authenticatorFactors.splice(index, 1);
        pushAudit(draft, session.role, session.sub, session.email, 'AUTHENTICATOR_DISABLED', 'Security', session.sub, 'Administrator disabled authenticator after code verification; re-enrollment is required at next sign-in.');
      });
      res.json({ ok: true, enabled: false, message: 'Authenticator disabled successfully.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to disable authenticator.' });
    }
  });

  router.post('/auth/logout', async (req, res) => {
    const rawToken = extractBearer(req);
    if (rawToken) {
      const payload = verifySessionToken(rawToken);
      if (payload) {
        try {
          await revokeSessionToken(rawToken, payload.exp);
        } catch (error) {
          console.error('[AUTH] Session revocation failed:', error);
          res.status(503).json({ error: 'Unable to securely end this session right now. Please try again.' });
          return;
        }
      }
    }
    res.clearCookie('avenja_session', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
    res.json({ ok: true });
  });

  // Company Master only: issue a member-scoped session for its own permanent root account.
  // This does not change database records or grant this mode to ordinary administrators.
  router.post('/admin/company-master/member-session', requireAuth, (req, res) => {
    // Accept the authenticated Company Master admin session and its own root-member
    // session. The root-member identity is a fixed server-side ID, never supplied by
    // the request, so ordinary members/admins cannot use this switch.
    const isMasterAdminSession = req.session?.sub === 'env_company_master'
      && req.session.role === 'super_admin'
      && isCompanyMasterConfigured()
      && req.session.email === (process.env.COMPANY_MASTER_EMAIL || '').trim().toLowerCase();
    const isMasterRootMemberSession = req.session?.sub === COMPANY_MASTER_USER_ID
      && req.session.role === 'member'
      && isCompanyMasterConfigured();
    if (!isMasterAdminSession && !isMasterRootMemberSession) {
      res.status(403).json({ error: 'Only the authenticated Company Master can enter member mode. Sign in to the Company Master account first.' });
      return;
    }
    const db = readDb();
    const user = db.users.find((entry) => entry.id === COMPANY_MASTER_USER_ID && entry.memberCode === COMPANY_MASTER_MEMBER_CODE);
    if (!user || user.status !== 'active') {
      res.status(403).json({ error: 'Company Master member account is unavailable.' });
      return;
    }
    const token = signSessionToken({
      sub: user.id,
      role: 'member',
      email: user.email,
      name: user.fullName,
      memberCode: user.memberCode,
    });
    setSessionCookie(res, token);
    res.json({ token, user: stripUser(user) });
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    const db = readDb();
    if (req.session!.role === 'member') {
      const user = db.users.find((u) => u.id === req.session!.sub);
      if (!user) {
        res.status(401).json({ error: 'Session user not found.' });
        return;
      }
      res.json({ role: 'member', user: stripUser(user) });
      return;
    }
    if (req.session!.sub === 'env_company_master') {
      res.json({
        role: 'super_admin',
        admin: {
          id: 'env_company_master',
          email: req.session!.email,
          fullName: 'AVENJAUNITY Company Master',
          role: 'super_admin',
          active: true,
        },
      });
      return;
    }
    if (req.session!.sub === 'env_super_admin') {
      res.json({
        role: 'super_admin',
        admin: {
          id: 'env_super_admin',
          email: req.session!.email,
          fullName: 'Super Administrator',
          role: 'super_admin',
          active: true,
        },
      });
      return;
    }
    const admin = db.admins.find((a) => a.id === req.session!.sub);
    if (!admin) {
      res.status(401).json({ error: 'Admin session not found.' });
      return;
    }
    res.json({ role: admin.role, admin: stripAdmin(admin) });
  });

  // ================= ADMIN SETUP & LOGIN =================
  router.get('/admin/status', (_req, res) => {
    const db = readDb();
    res.json({
      hasAdmin: db.admins.length > 0,
      envAdminConfigured: isEnvAdminConfigured(),
      setupRequired: db.admins.length === 0 && !isEnvAdminConfigured() && !isCompanyMasterConfigured(),
    });
  });

  // First-run one-time Super Admin claim (locks permanently once claimed or when ADMIN_PASSWORD env var is set)
  router.post('/admin/setup', async (req, res) => {
    try {
      if (!(await verifyTurnstileToken(req.body?.turnstileToken, req.ip))) {
        res.status(403).json({ error: 'Human verification failed. Please try again.' });
        return;
      }
      if (isEnvAdminConfigured() || isCompanyMasterConfigured()) {
        res.status(403).json({ error: 'Administrator credentials are managed via secure environment variables.' });
        return;
      }
      const fullName = sanitizeString(req.body?.fullName, 120) || 'Super Administrator';
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Provide a valid administrator email address.' });
        return;
      }
      if (password.length < 10) {
        res.status(400).json({ error: 'Administrator password must be at least 10 characters.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Passwords do not match.' });
        return;
      }

      const result = await withTransaction((draft) => {
        if (draft.admins.length > 0) {
          throw new Error('Super Admin account has already been initialized.');
        }
        const { hash, salt } = hashPassword(password);
        const now = new Date().toISOString();
        const admin = {
          id: generateId('adm'),
          email,
          fullName,
          role: 'super_admin' as const,
          passwordHash: hash,
          passwordSalt: salt,
          active: true,
          createdAt: now,
          updatedAt: now,
        };
        draft.admins.push(admin);
        pushAudit(draft, 'super_admin', admin.id, admin.email, 'INITIAL_ADMIN_SETUP', 'Admin', admin.id, 'First-run Super Admin claimed.');
        return { admin: stripAdmin(admin) };
      });

      const secret = generateAuthenticatorSecret();
      const challengeToken = signSessionToken({
        sub: result.admin.id, role: 'super_admin', email: result.admin.email, name: result.admin.fullName,
        purpose: 'security_setup', totpSecret: secret,
      }, 10 * 60 * 1000);
      const authenticatorQrCode = await QRCode.toDataURL(
        `otpauth://totp/AVENJAUNITY:${encodeURIComponent(result.admin.email)}?secret=${secret}&issuer=AVENJAUNITY&algorithm=SHA1&digits=6&period=30`,
        { width: 240, margin: 1 }
      );
      res.status(201).json({ requiresAdminAuthenticator: true, challengeToken, authenticatorQrCode, authenticatorSecret: secret });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  router.post('/admin/login', adminLoginRateLimit, async (req, res) => {
    if (!(await verifyTurnstileToken(req.body?.turnstileToken, req.ip))) {
      res.status(403).json({ error: 'Human verification failed. Please try again.' });
      return;
    }
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    let adminPayload: SessionPayload | null = null;
    if (isEnvAdminConfigured()) {
      const envEmail = (process.env.ADMIN_EMAIL || 'admin@avenjaunity.com').trim().toLowerCase();
      const envPassword = process.env.ADMIN_PASSWORD!.trim();
      if (email === envEmail) {
        const hashedEnv = hashPassword(envPassword);
        if (verifyPassword(password, hashedEnv.hash, hashedEnv.salt)) {
          adminPayload = { sub: 'env_super_admin', role: 'super_admin', email: envEmail, name: 'Super Administrator', exp: Date.now() + 10 * 60 * 1000 };
        }
      }
    }
    if (!adminPayload) {
      const admin = readDb().admins.find((entry) => entry.email.toLowerCase() === email && entry.active);
      if (!admin || !verifyPassword(password, admin.passwordHash, admin.passwordSalt)) {
        res.status(401).json({ error: 'Invalid administrator credentials.' });
        return;
      }
      adminPayload = { sub: admin.id, role: admin.role, email: admin.email, name: admin.fullName, exp: Date.now() + 10 * 60 * 1000 };
    }
    const token = signSessionToken({
      sub: adminPayload.sub, role: adminPayload.role, email: adminPayload.email, name: adminPayload.name,
    });
    setSessionCookie(res, token);
    const admin = adminPayload.sub === 'env_super_admin'
      ? { id: adminPayload.sub, email: adminPayload.email, fullName: adminPayload.name, role: adminPayload.role, active: true }
      : (() => {
          const current = readDb().admins.find((entry) => entry.id === adminPayload!.sub);
          return current ? stripAdmin(current) : null;
        })();
    if (!admin) {
      res.status(401).json({ error: 'Administrator account is no longer available.' });
      return;
    }
    res.json({ token, admin });
  });

  // ================= MEMBER ROUTES =================
  router.get('/member/dashboard', requireMember, (req, res) => {
    const db = readDb();
    const userId = req.session!.sub;
    const user = db.users.find((u) => u.id === userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const wallet = db.wallets.find((w) => w.userId === userId) || {
      roiBalance: 0,
      directIncomeBalance: 0,
      levelIncomeBalance: 0,
      tokenBalance: 0,
      availableBalance: 0,
      pendingBalance: 0,
      totalCredited: 0,
      totalDebited: 0,
    };

    const myIds = db.userIds.filter((i) => i.userId === userId).sort((a, b) => a.sequence - b.sequence);
    const activeIds = myIds.filter((i) => i.activationStatus === 'active');
    const totalInvestment = roundMoney(
      myIds
        .filter((i) => i.activationStatus === 'active' || i.activationStatus === 'capped')
        .reduce((acc, i) => acc + i.investmentAmount, 0)
    );
    const monthlyRoi = roundMoney(
      activeIds.reduce((acc, i) => acc + i.investmentAmount * db.settings.monthlyRoiRate, 0)
    );

    const directReferralsList = db.referrals.filter((r) => r.sponsorUserId === userId);
    const teamSet = new Set<string>();
    for (const idRec of myIds) {
      for (const d of getDescendants(db, idRec.idCode)) {
        if (d.userId !== userId) teamSet.add(d.idCode);
      }
    }

    const totalRoiReceived = roundMoney(
      db.roiLedger.filter((r) => r.userId === userId).reduce((s, r) => s + r.creditedRoi, 0)
    );
    const directReferralIncome = roundMoney(
      db.directIncome.filter((d) => d.toUserId === userId).reduce((s, d) => s + d.amount, 0)
    );
    const levelIncomeTotal = roundMoney(
      db.levelIncome.filter((l) => l.toUserId === userId).reduce((s, l) => s + l.amount, 0)
    );
    const totalEarnings = roundMoney(totalRoiReceived + directReferralIncome + levelIncomeTotal);
    const teamBusiness = getUserTotalTeamBusiness(db, userId);
    const highestRank = getHighestRank(db, userId);
    const nextRank = [...db.settings.ranks]
      .sort((a, b) => a.teamBusinessRequired - b.teamBusinessRequired)
      .find((r) => teamBusiness < r.teamBusinessRequired) || null;

    const myIdsEnriched = myIds.map((idRec) => ({
      ...idRec,
      expectedMonthlyRoi: roundMoney(idRec.investmentAmount * db.settings.monthlyRoiRate),
      unlockStatus: computeLevelUnlockStatus(db, idRec),
    }));

    // Real monthly earnings series built strictly from actual DB records
    const monthlyMap = new Map<string, { period: string; roi: number; direct: number; level: number }>();
    for (const r of db.roiLedger.filter((x) => x.userId === userId)) {
      const cur = monthlyMap.get(r.periodKey) || { period: r.periodKey, roi: 0, direct: 0, level: 0 };
      cur.roi = roundMoney(cur.roi + r.creditedRoi);
      monthlyMap.set(r.periodKey, cur);
    }
    for (const l of db.levelIncome.filter((x) => x.toUserId === userId)) {
      const cur = monthlyMap.get(l.periodKey) || { period: l.periodKey, roi: 0, direct: 0, level: 0 };
      cur.level = roundMoney(cur.level + l.amount);
      monthlyMap.set(l.periodKey, cur);
    }
    for (const d of db.directIncome.filter((x) => x.toUserId === userId)) {
      const p = d.createdAt.slice(0, 7);
      const cur = monthlyMap.get(p) || { period: p, roi: 0, direct: 0, level: 0 };
      cur.direct = roundMoney(cur.direct + d.amount);
      monthlyMap.set(p, cur);
    }

    res.json({
      user: stripUser(user),
      kpis: {
        totalInvestment,
        totalIds: myIds.length,
        activeIds: activeIds.length,
        totalTeam: teamSet.size,
        directReferrals: directReferralsList.length,
        monthlyRoi,
        totalRoiReceived,
        directReferralIncome,
        levelIncome: levelIncomeTotal,
        totalEarnings,
        availableWalletBalance: wallet.availableBalance,
        pendingBalance: wallet.pendingBalance,
        currentRank: highestRank ? highestRank.rank : 'Unranked',
        totalTokens: wallet.tokenBalance,
      },
      teamBusiness,
      nextRank,
      wallet,
      myIds: myIdsEnriched,
      packages: [...db.packages].sort((a, b) => a.order - b.order),
      settings: publicSettings(db),
      directReferrals: directReferralsList,
      teamMembers: Array.from(teamSet)
        .map((code) => db.userIds.find((u) => u.idCode === code))
        .filter((x): x is UserIdEntity => Boolean(x)),
      directIncomeLedger: db.directIncome.filter((d) => d.toUserId === userId),
      levelIncomeLedger: db.levelIncome.filter((l) => l.toUserId === userId),
      roiLedger: db.roiLedger.filter((r) => r.userId === userId),
      levelQualifications: db.levelQualifications.filter((q) => q.userId === userId),
      rankAchievements: db.rankAchievements.filter((r) => r.userId === userId),
      tokensLedger: db.tokens.filter((t) => t.userId === userId),
      payments: db.payments.filter((p) => p.userId === userId),
      walletTransactions: db.walletTransactions.filter((t) => t.userId === userId),
      withdrawalRequests: (db.withdrawalRequests || []).filter((w) => w.userId === userId),
      notifications: db.notifications.filter((n) => n.userId === userId).slice(0, 60),
      supportTickets: db.supportTickets.filter((t) => t.userId === userId),
      earningsChart: Array.from(monthlyMap.values()).sort((a, b) => a.period.localeCompare(b.period)),
    });
  });

  router.put('/member/wallet-address', requireMember, async (req, res) => {
    try {
      const walletAddress = sanitizeString(req.body?.walletAddress, 240);
      const payoutMethod = sanitizeString(req.body?.payoutMethod, 60) || 'USDT BEP20';
      const walletQrImageDataUrl = typeof req.body?.walletQrImageDataUrl === 'string' ? req.body.walletQrImageDataUrl : '';
      if (!walletAddress) throw new Error('Enter your receiving wallet address.');
      if (walletQrImageDataUrl && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(walletQrImageDataUrl) || walletQrImageDataUrl.length > 1400000)) throw new Error('Upload a valid PNG, JPG or WEBP wallet QR screenshot under 1 MB.');
      if (payoutMethod === 'USDT BEP20' && !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
        throw new Error('Enter a valid BEP20 (EVM) wallet address beginning with 0x.');
      }
      const updated = await withTransaction((draft) => {
        const user = draft.users.find((u) => u.id === req.session!.sub);
        if (!user || user.status !== 'active') throw new Error('Active member account required.');
        const hasPending = (draft.withdrawalRequests || []).some((w) => w.userId === user.id && w.status === 'pending');
        if (hasPending) throw new Error('Wallet address cannot be changed while a withdrawal request is pending.');
        if (user.walletQrImageDataUrl) throw new Error('Your withdrawal wallet address and QR are already saved. Contact support if they need correction.');
        if (user.walletAddress && user.walletAddress !== walletAddress) throw new Error('Your previously saved wallet address is locked. Enter the exact same address to add its missing QR screenshot.');
        if (!walletQrImageDataUrl) throw new Error('Upload your wallet QR screenshot before saving your withdrawal wallet.');
        if (!user.walletAddress) user.walletAddress = walletAddress;
        user.walletQrImageDataUrl = walletQrImageDataUrl;
        user.updatedAt = new Date().toISOString();
        pushAudit(draft, 'member', user.id, user.memberCode, 'UPDATE_WITHDRAWAL_WALLET', 'Wallet Address', user.id, user.walletAddress === walletAddress ? 'Saved withdrawal wallet QR screenshot; existing wallet address was preserved when present.' : 'Saved withdrawal wallet address and QR screenshot.');
        return { walletAddress: user.walletAddress, walletQrImageDataUrl: user.walletQrImageDataUrl || null };
      });
      res.json({ user: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save wallet address.' });
    }
  });

  router.post('/member/withdrawals', requireMember, async (req, res) => {
    try {
      const amount = roundMoney(Number(req.body?.amount));
      const adminCharge = roundMoney(amount * 0.05);
      const netAmount = roundMoney(amount - adminCharge);
      const payoutMethod = sanitizeString(req.body?.payoutMethod, 60);
      const memberNote = sanitizeString(req.body?.note, 300);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid withdrawal amount greater than zero.');
      if (netAmount <= 0) throw new Error('Withdrawal amount is too small after the 5% admin charge.');
      if (!payoutMethod) throw new Error('Payout method is required.');
      const request = await withTransaction((draft) => {
        const user = draft.users.find((u) => u.id === req.session!.sub);
        if (!user || user.status !== 'active') throw new Error('Only active member accounts can request withdrawals.');
        if (!user.authenticatorSecretEncrypted) throw new Error('Enable an authenticator in Security Center before requesting a withdrawal.');
        if (user.withdrawalBlockedUntil && new Date(user.withdrawalBlockedUntil).getTime() > Date.now()) {
          const unlockAt = new Date(user.withdrawalBlockedUntil).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
          throw new Error(`Withdrawal is temporarily locked for security after an authenticator change. Try again after ${unlockAt} IST.`);
        }
        const payoutAddress = sanitizeString(user.walletAddress, 240);
        if (!user.walletQrImageDataUrl) throw new Error('Upload and save your wallet QR screenshot before submitting a withdrawal request.');
        if (!payoutAddress) throw new Error('Save your withdrawal wallet address before submitting a request.');
        if (payoutMethod === 'USDT BEP20' && !/^0x[a-fA-F0-9]{40}$/.test(payoutAddress)) throw new Error('Your saved BEP20 wallet address is invalid. Update it before requesting withdrawal.');
        const wallet = ensureWallet(draft, user.id, user.memberCode);
        if (amount > wallet.availableBalance + 0.000001) throw new Error('Withdrawal amount exceeds your available wallet balance.');
        const duplicatePending = (draft.withdrawalRequests || []).some((w) => w.userId === user.id && w.status === 'pending');
        if (duplicatePending) throw new Error('You already have a pending withdrawal request. Wait for admin review before submitting another.');
        const now = new Date().toISOString();
        const id = generateId('wd');
        const transactionId = generateId('wtx');
        const walletTx = {
          id: transactionId,
          transactionId: nextTransactionId(draft),
          userId: user.id,
          memberCode: user.memberCode,
          idCode: null,
          walletSection: 'main' as const,
          incomeType: 'withdrawal_request' as const,
          direction: 'debit' as const,
          amount,
          unit: 'USD' as const,
          referenceId: id,
          status: 'pending' as const,
          description: `Withdrawal request ${amount.toFixed(2)} USD; 5% admin charge ${adminCharge.toFixed(2)} USD; net payout ${netAmount.toFixed(2)} USD to ${payoutMethod}: ${payoutAddress}`,
          createdAt: now,
        };
        wallet.availableBalance = roundMoney(wallet.availableBalance - amount);
        wallet.updatedAt = now;
        draft.walletTransactions.unshift(walletTx);
        const record = {
          id,
          userId: user.id,
          memberCode: user.memberCode,
          amount,
          adminCharge,
          netAmount,
          adminChargePercent: 5,
          availableBalanceAtRequest: wallet.availableBalance,
          payoutMethod,
          payoutAddress,
          walletQrImageDataUrl: user.walletQrImageDataUrl,
          memberNote,
          status: 'pending' as const,
          adminNote: null,
          reviewedByAdminId: null,
          reviewedAt: null,
          walletTransactionId: transactionId,
          createdAt: now,
        };
        draft.withdrawalRequests = draft.withdrawalRequests || [];
        draft.withdrawalRequests.unshift(record);
        pushNotification(draft, 'ADMIN', 'withdrawal_request', `Withdrawal request: ${user.memberCode}`, `${user.fullName} requested ${amount.toFixed(2)} USD via ${payoutMethod}.`, id);
        pushNotification(draft, user.id, 'withdrawal_request', 'Withdrawal request submitted — 5% admin charge', `Your requested amount is ${amount.toFixed(2)} USD. A 5% admin charge (${adminCharge.toFixed(2)} USD) applies, so your estimated payout is ${netAmount.toFixed(2)} USD after approval. The full requested amount is reserved while admin reviews your request.`, id);
        pushAudit(draft, 'member', user.id, user.memberCode, 'WITHDRAWAL_REQUEST', 'Withdrawal', id, `Requested ${amount.toFixed(2)} USD via ${payoutMethod}.`);
        return record;
      });
      res.status(201).json({ withdrawal: request });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Withdrawal request failed.' });
    }
  });

  router.put('/member/profile', requireMember, async (req, res) => {
    try {
      const fullName = sanitizeString(req.body?.fullName, 120);
      const mobile = sanitizeString(req.body?.mobile, 30);
      const email = sanitizeString(req.body?.email, 254).toLowerCase();
      const address = sanitizeString(req.body?.address, 300);
      const panNumber = sanitizeString(req.body?.panNumber, 10).toUpperCase();
      const profileImageDataUrl = req.body?.profileImageDataUrl === null ? null : req.body?.profileImageDataUrl;
      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (!isValidPhone(mobile)) {
        res.status(400).json({ error: 'Enter a valid mobile number.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (panNumber && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber)) {
        res.status(400).json({ error: 'Enter a valid 10-character PAN number.' });
        return;
      }
      if (profileImageDataUrl !== null && profileImageDataUrl !== undefined && !isValidImageDataUrl(profileImageDataUrl, 2 * 1024 * 1024)) {
        res.status(400).json({ error: 'Profile photo must be PNG, JPG or WEBP and under 2 MB.' });
        return;
      }

      const updated = await withTransaction((draft) => {
        const user = draft.users.find((u) => u.id === req.session!.sub);
        if (!user) throw new Error('User not found.');
        const emailOwner = draft.users.find((u) => u.id !== user.id && u.email.toLowerCase() === email)
          || draft.admins.find((a) => a.email.toLowerCase() === email);
        if (emailOwner) throw new Error('This email address is already registered to another account.');
        user.fullName = fullName;
        user.mobile = mobile;
        user.email = email;
        user.address = address;
        user.panNumber = panNumber;
        if (profileImageDataUrl !== undefined) user.profileImageDataUrl = profileImageDataUrl || undefined;
        user.updatedAt = new Date().toISOString();
        for (const node of draft.userIds.filter((i) => i.userId === user.id)) {
          node.memberName = fullName;
          node.updatedAt = user.updatedAt;
        }
        return stripUser(user);
      });
      const refreshedToken = signSessionToken({
        sub: req.session!.sub, role: 'member', email: updated.email, name: updated.fullName,
        memberCode: updated.memberCode,
      });
      setSessionCookie(res, refreshedToken);
      res.json({ user: updated, token: refreshedToken });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Profile update failed.' });
    }
  });

  // Create another ID under the member's own account
  router.post('/member/ids', requireMember, async (req, res) => {
    try {
      const packageId = sanitizeString(req.body?.packageId, 60);
      const parentIdCodeInput = sanitizeString(req.body?.parentIdCode, 40).toUpperCase();

      const created = await withTransaction((draft) => {
        const user = draft.users.find((u) => u.id === req.session!.sub);
        if (!user) throw new Error('User not found.');
        if (!draft.settings.allowMultipleIds) {
          throw new Error('Multiple ID purchases are currently disabled by administration.');
        }
        const ownedIds = draft.userIds.filter((i) => i.userId === user.id);
        if (draft.settings.maxIdsPerUser > 0 && ownedIds.length >= draft.settings.maxIdsPerUser) {
          throw new Error(`Maximum ID limit (${draft.settings.maxIdsPerUser}) reached for your account.`);
        }
        const pkg = draft.packages.find((p) => p.id === packageId && p.active);
        if (!pkg) throw new Error('Selected package is invalid or inactive.');

        // Default placement under member's own primary ID or specified valid parent in their downline
        let parentNode: UserIdEntity | undefined;
        if (parentIdCodeInput) {
          parentNode = draft.userIds.find((i) => i.idCode.toUpperCase() === parentIdCodeInput);
          if (!parentNode) {
            throw new Error(`Parent ID "${parentIdCodeInput}" not found.`);
          }
          const allowedParentIds = new Set(ownedIds.map((id) => id.idCode));
          for (const owned of ownedIds) {
            for (const descendant of getDescendants(draft, owned.idCode)) {
              allowedParentIds.add(descendant.idCode);
            }
          }
          if (!allowedParentIds.has(parentNode.idCode)) {
            throw new Error('Additional IDs can only be placed under your own IDs or your existing downline.');
          }
        } else {
          parentNode = ownedIds[0];
        }

        const seq = ownedIds.length + 1;
        const idCode = `${user.memberCode}-${String(seq).padStart(2, '0')}`;
        const now = new Date().toISOString();
        const siblingsCount = parentNode
          ? draft.userIds.filter((i) => i.parentIdCode === parentNode!.idCode).length
          : 0;

        const newIdRec: UserIdEntity = {
          id: generateId('uid'),
          idCode,
          sequence: seq,
          userId: user.id,
          memberCode: user.memberCode,
          memberName: user.fullName,
          packageId: pkg.id,
          packageName: pkg.name,
          investmentAmount: pkg.amount,
          parentIdCode: parentNode ? parentNode.idCode : null,
          parentUserId: parentNode ? parentNode.userId : null,
          sponsorIdCode: parentNode ? parentNode.idCode : null,
          sponsorUserId: parentNode ? parentNode.userId : null,
          positionIndex: siblingsCount + 1,
          activationStatus: 'pending_payment',
          activatedAt: null,
          cycleNumber: 1,
          investorCapMultiplier: draft.settings.investorCapMultiplier,
          participantCapMultiplier: draft.settings.participantCapMultiplier,
          investorCapAmount: roundMoney(pkg.amount * draft.settings.investorCapMultiplier),
          participantCapAmount: roundMoney(pkg.amount * draft.settings.participantCapMultiplier),
          isBusinessParticipant: false,
          activeCapAmount: roundMoney(pkg.amount * draft.settings.investorCapMultiplier),
          totalRoiPaid: 0,
          totalCommissionPaidTowardsCap: 0,
          totalPaidTowardsCap: 0,
          remainingCap: roundMoney(pkg.amount * draft.settings.investorCapMultiplier),
          capReached: false,
          directBusinessVolume: 0,
          teamBusinessVolume: 0,
          qualifyingNewBusiness: 0,
          unlockedLevels: [],
          lastRoiPeriod: null,
          upgradeHistory: [],
          createdAt: now,
          updatedAt: now,
        };
        draft.userIds.push(newIdRec);

        const parentGeo = parentNode
          ? draft.genealogy.find((g) => g.nodeIdCode === parentNode!.idCode)
          : null;
        draft.genealogy.push({
          id: generateId('geo'),
          nodeIdCode: idCode,
          userId: user.id,
          parentIdCode: parentNode ? parentNode.idCode : null,
          sponsorIdCode: parentNode ? parentNode.idCode : null,
          depth: parentGeo ? parentGeo.depth + 1 : 0,
          path: parentGeo ? [...parentGeo.path, parentNode!.idCode] : [],
          createdAt: now,
        });

        pushNotification(
          draft,
          user.id,
          'new_id_purchase',
          `New ID Created: ${idCode}`,
          `Created ${pkg.name} ($${pkg.amount}) position under ${parentNode?.idCode || 'root'}. Submit BEP20 payment to activate.`,
          idCode
        );

        pushAudit(
          draft,
          'member',
          user.id,
          user.memberCode,
          'CREATE_ADDITIONAL_ID',
          'UserID',
          idCode,
          `Created ${idCode} (${pkg.name} $${pkg.amount}) under ${parentNode?.idCode || 'root'}.`
        );

        return newIdRec;
      });

      res.status(201).json({ userIdRecord: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create new ID.' });
    }
  });

  // Submit BEP20 payment for new ID activation or upgrade (same or higher package amount)
  router.post('/member/payments', requireMember, async (req, res) => {
    try {
      const userIdRecordId = sanitizeString(req.body?.userIdRecordId, 80);
      const packageId = sanitizeString(req.body?.packageId, 60);
      const purpose = req.body?.purpose === 'upgrade' ? 'upgrade' : 'new_id';
      const txHash = sanitizeString(req.body?.txHash, 140);
      const screenshotDataUrl = req.body?.screenshotDataUrl;

      if (!isValidTxHash(txHash)) {
        res.status(400).json({ error: 'Enter a valid BEP20 transaction hash (0x... 64 hex chars or valid hash).' });
        return;
      }
      if (screenshotDataUrl !== null && screenshotDataUrl !== undefined && screenshotDataUrl !== '') {
        if (!isValidImageDataUrl(screenshotDataUrl, 3 * 1024 * 1024)) {
          res.status(400).json({ error: 'Payment screenshot must be a PNG, JPEG, or WebP image under 3 MB.' });
          return;
        }
      }

      const payment = await withTransaction((draft) => {
        const user = draft.users.find((u) => u.id === req.session!.sub);
        if (!user) throw new Error('User not found.');
        const node = draft.userIds.find((i) => i.id === userIdRecordId && i.userId === user.id);
        if (!node) throw new Error('Membership ID not found under your account.');
        const pkg = draft.packages.find((p) => p.id === packageId && p.active);
        if (!pkg) throw new Error('Selected package is invalid.');

        if (!draft.settings.bep20WalletAddress) {
          throw new Error('BEP20 receiving wallet address has not been configured yet. Please contact the administrator.');
        }

        // Prevent duplicate transaction hashes strictly
        const dupHash = draft.payments.some((p) => p.txHash.toLowerCase() === txHash.toLowerCase());
        if (dupHash) {
          throw new Error('This transaction hash has already been submitted. Duplicate hashes are rejected.');
        }

        // Prevent duplicate pending payment on same ID
        const alreadyPending = draft.payments.some(
          (p) => p.userIdRecordId === node.id && p.status === 'pending'
        );
        if (alreadyPending) {
          throw new Error(`ID ${node.idCode} already has a pending payment awaiting admin verification.`);
        }

        if (purpose === 'upgrade') {
          if (node.activationStatus !== 'active' && node.activationStatus !== 'capped') {
            throw new Error('Only active or capped IDs can be upgraded.');
          }
          if (pkg.amount < node.investmentAmount) {
            throw new Error('Upgrade package must be the same amount or higher than the current package.');
          }
        } else {
          if (node.activationStatus !== 'pending_payment') {
            throw new Error(`ID ${node.idCode} is already activated. Use Upgrade ID to start a new cycle.`);
          }
        }

        const now = new Date().toISOString();
        const paymentReference = nextPaymentReference(draft);
        const rec = {
          id: generateId('pay'),
          paymentReference,
          userId: user.id,
          memberCode: user.memberCode,
          memberName: user.fullName,
          userIdRecordId: node.id,
          idCode: node.idCode,
          purpose: purpose as 'new_id' | 'upgrade',
          packageId: pkg.id,
          packageName: pkg.name,
          amount: pkg.amount,
          asset: draft.settings.bep20AssetLabel,
          walletAddressUsed: draft.settings.bep20WalletAddress,
          txHash,
          screenshotDataUrl: screenshotDataUrl ? String(screenshotDataUrl) : null,
          status: 'pending' as const,
          rejectionReason: null,
          reviewedByAdminId: null,
          reviewedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        draft.payments.unshift(rec);

        const wallet = ensureWallet(draft, user.id, user.memberCode);
        wallet.pendingBalance = roundMoney(wallet.pendingBalance + pkg.amount);
        wallet.updatedAt = now;

        draft.walletTransactions.unshift({
          id: generateId('wtx'),
          transactionId: nextTransactionId(draft),
          userId: user.id,
          memberCode: user.memberCode,
          idCode: node.idCode,
          walletSection: 'main',
          incomeType: 'package_payment_pending',
          direction: 'info',
          amount: pkg.amount,
          unit: 'USD',
          referenceId: paymentReference,
          status: 'pending',
          description: `BEP20 payment submitted for ${node.idCode} (${pkg.name})`,
          createdAt: now,
        });

        pushNotification(
          draft,
          user.id,
          'payment_submitted',
          `Payment Submitted: ${paymentReference}`,
          `$${pkg.amount} ${pkg.name} payment for ${node.idCode} is pending admin verification.`,
          paymentReference
        );
        pushNotification(
          draft,
          'ADMIN',
          'payment_submitted',
          `Pending Payment: ${paymentReference}`,
          `${user.memberCode} submitted $${pkg.amount} (${pkg.name}) for ${node.idCode}.`,
          paymentReference
        );
        pushAudit(
          draft,
          'member',
          user.id,
          user.memberCode,
          'SUBMIT_BEP20_PAYMENT',
          'Payment',
          paymentReference,
          `Submitted ${purpose} payment $${pkg.amount} for ${node.idCode}, hash ${txHash.slice(0, 14)}...`
        );

        return rec;
      });

      res.status(201).json({ payment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Payment submission failed.' });
    }
  });

  // Member genealogy tree scoped strictly to their owned IDs & downline (never exposes unrelated members)
  router.get('/member/genealogy', requireMember, (req, res) => {
    const db = readDb();
    const userId = req.session!.sub;
    const ownedIds = db.userIds.filter((i) => i.userId === userId).sort((a, b) => a.sequence - b.sequence);
    if (ownedIds.length === 0) {
      res.json({ tree: null, ownIds: [], upline: [] });
      return;
    }

    const requestedRoot = sanitizeString(req.query.rootIdCode, 40).toUpperCase();
    let rootNode = ownedIds[0];

    if (requestedRoot) {
      const target = db.userIds.find((i) => i.idCode.toUpperCase() === requestedRoot);
      if (target) {
        const isOwned = target.userId === userId;
        const isInDownline = ownedIds.some((own) => getDescendants(db, own.idCode).some((d) => d.idCode === target.idCode));
        if (isOwned || isInDownline) {
          rootNode = target;
        }
      }
    }

    const tree = buildGenealogyTree(db, rootNode.idCode, 10);
    const upline = getUplineChain(db, rootNode.idCode, 10).map((u) => ({
      idCode: u.idCode,
      memberCode: u.memberCode,
      memberName: u.memberName,
      packageName: u.packageName,
      activationStatus: u.activationStatus,
    }));

    res.json({ tree, ownIds: ownedIds.map((o) => o.idCode), currentRoot: rootNode.idCode, upline });
  });

  router.post('/member/notifications/read-all', requireMember, async (req, res) => {
    await withTransaction((draft) => {
      for (const n of draft.notifications) {
        if (n.userId === req.session!.sub) n.read = true;
      }
    });
    res.json({ ok: true });
  });

  router.post('/member/support', requireMember, async (req, res) => {
    try {
      const subject = sanitizeString(req.body?.subject, 160);
      const message = sanitizeString(req.body?.message, 2000);
      if (!subject || message.length < 8) {
        res.status(400).json({ error: 'Provide a subject and detailed message.' });
        return;
      }
      const ticket = await withTransaction((draft) => {
        const user = draft.users.find((u) => u.id === req.session!.sub);
        if (!user) throw new Error('User not found.');
        const now = new Date().toISOString();
        const t = {
          id: generateId('tkt'),
          ticketCode: nextTicketCode(draft),
          userId: user.id,
          memberCode: user.memberCode,
          memberName: user.fullName,
          subject,
          message,
          status: 'open' as const,
          replies: [],
          createdAt: now,
          updatedAt: now,
        };
        draft.supportTickets.unshift(t);
        pushNotification(draft, 'ADMIN', 'new_id_purchase', `New Support Ticket: ${t.ticketCode}`, `${user.memberCode}: ${subject}`, t.ticketCode);
        return t;
      });
      res.status(201).json({ ticket });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ticket creation failed.' });
    }
  });

  router.post('/member/support/:id/reply', requireMember, async (req, res) => {
    try {
      const body = sanitizeString(req.body?.body, 2000);
      if (body.length < 2) {
        res.status(400).json({ error: 'Reply cannot be empty.' });
        return;
      }
      const ticket = await withTransaction((draft) => {
        const t = draft.supportTickets.find((x) => x.id === req.params.id && x.userId === req.session!.sub);
        if (!t) throw new Error('Support ticket not found.');
        t.replies.push({
          id: generateId('rep'),
          senderRole: 'member',
          senderName: req.session!.name,
          body,
          createdAt: new Date().toISOString(),
        });
        t.status = 'open';
        t.updatedAt = new Date().toISOString();
        return t;
      });
      res.json({ ticket });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Reply failed.' });
    }
  });

  // ================= SUPER ADMIN ROUTES =================
  router.get('/admin/dashboard', requireAdminRoles('super_admin', 'finance_admin', 'support_admin'), (req, res) => {
    const db = readDb();
    const supportOnly = req.session!.role === 'support_admin';
    const totalBusiness = roundMoney(
      db.payments.filter((p) => p.status === 'approved').reduce((s, p) => s + p.amount, 0)
    );
    const totalRoiDistributed = roundMoney(db.roiLedger.reduce((s, r) => s + r.creditedRoi, 0));
    const totalDirectIncome = roundMoney(db.directIncome.reduce((s, d) => s + d.amount, 0));
    const totalLevelIncome = roundMoney(db.levelIncome.reduce((s, l) => s + l.amount, 0));
    const totalTokensDistributed = roundMoney(db.tokens.reduce((s, t) => s + t.tokens, 0));
    const totalDirectFlash = roundMoney(
      db.commissionLedger
        .filter((c) => c.sourceType === 'direct_referral' && c.entryType === 'flash')
        .reduce((s, c) => s + c.commissionAmount, 0)
    );
    const totalRoiFlash = roundMoney(
      db.commissionLedger
        .filter((c) => c.sourceType === 'roi_level' && (c.entryType === 'flash' || c.entryType === 'locked_missed'))
        .reduce((s, c) => s + c.commissionAmount, 0)
    );

    const pendingPayments = db.payments.filter((p) => p.status === 'pending').length;
    const approvedPayments = db.payments.filter((p) => p.status === 'approved').length;
    const rejectedPayments = db.payments.filter((p) => p.status === 'rejected').length;

    res.json({
      stats: {
        totalRegisteredUsers: db.users.length,
        totalActiveUsers: db.users.filter((u) => u.status === 'active').length,
        totalInvestmentIds: db.userIds.length,
        totalActiveIds: db.userIds.filter((i) => i.activationStatus === 'active').length,
        totalBusiness: supportOnly ? 0 : totalBusiness,
        totalPayments: supportOnly ? 0 : db.payments.length,
        pendingPayments: supportOnly ? 0 : pendingPayments,
        approvedPayments: supportOnly ? 0 : approvedPayments,
        rejectedPayments: supportOnly ? 0 : rejectedPayments,
        totalRoiDistributed: supportOnly ? 0 : totalRoiDistributed,
        totalDirectIncome: supportOnly ? 0 : totalDirectIncome,
        totalLevelIncome: supportOnly ? 0 : totalLevelIncome,
        totalTokensDistributed: supportOnly ? 0 : totalTokensDistributed,
        totalDirectFlash: supportOnly ? 0 : totalDirectFlash,
        totalRoiFlash: supportOnly ? 0 : totalRoiFlash,
      },
      users: supportOnly ? [] : db.users.map((user) => req.session!.role === 'finance_admin' ? stripFinanceUser(user) : stripUser(user)),
      userIds: supportOnly ? [] : db.userIds,
      packages: supportOnly ? [] : [...db.packages].sort((a, b) => a.order - b.order),
      payments: supportOnly ? [] : db.payments,
      referrals: supportOnly ? [] : db.referrals,
      roiLedger: supportOnly ? [] : db.roiLedger,
      commissionLedger: supportOnly ? [] : db.commissionLedger,
      directIncome: supportOnly ? [] : db.directIncome,
      levelIncome: supportOnly ? [] : db.levelIncome,
      levelQualifications: supportOnly ? [] : db.levelQualifications,
      rankAchievements: supportOnly ? [] : db.rankAchievements,
      tokens: supportOnly ? [] : db.tokens,
      wallets: supportOnly ? [] : db.wallets,
      walletTransactions: supportOnly ? [] : db.walletTransactions,
      withdrawalRequests: supportOnly ? [] : (db.withdrawalRequests || []),
      notifications: db.notifications.filter((n) => n.userId === 'ADMIN').slice(0, 80),
      supportTickets: db.supportTickets,
      contactInquiries: db.contactInquiries,
      admins: supportOnly ? [] : db.admins.map(stripAdmin),
      auditLogs: supportOnly ? [] : db.auditLogs.slice(0, 200),
      settings: supportOnly ? { ...db.settings, bep20WalletAddress: '', bep20QrDataUrl: null, paymentInstructions: '', directReferralRates: [], roiLevelRates: [], levelUnlockTiers: [], ranks: [] } : db.settings,
      mongoCollections: supportOnly ? [] : MONGO_COLLECTIONS,
      storageMode: getStorageMode(),
    });
  });

  router.get('/admin/genealogy', requireAdminRoles('super_admin'), (req, res) => {
    const db = readDb();
    const rootCode = sanitizeString(req.query.rootIdCode, 40).toUpperCase();
    const rootCandidates = db.userIds.filter((i) => i.parentIdCode === null);
    const chosen = rootCode
      ? db.userIds.find((i) => i.idCode.toUpperCase() === rootCode)
      : rootCandidates[0] || db.userIds[0];

    if (!chosen) {
      res.json({ tree: null, roots: [] });
      return;
    }

    res.json({
      tree: buildGenealogyTree(db, chosen.idCode, 10),
      roots: rootCandidates.map((r) => ({ idCode: r.idCode, memberName: r.memberName, memberCode: r.memberCode })),
      currentRoot: chosen.idCode,
    });
  });

  router.post('/admin/payments/:id/approve', requireAdminRoles('super_admin', 'finance_admin'), async (req, res) => {
    try {
      const outcome = await withTransaction((draft) => {
        const payment = draft.payments.find((p) => p.id === req.params.id);
        if (!payment) throw new Error('Payment record not found.');
        return approvePaymentAndActivate(draft, payment, req.session!.sub, req.session!.email);
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Approval failed.' });
    }
  });

  router.post('/admin/payments/:id/reject', requireAdminRoles('super_admin', 'finance_admin'), async (req, res) => {
    try {
      const reason = sanitizeString(req.body?.reason, 500) || 'Transaction could not be verified on-chain.';
      await withTransaction((draft) => {
        const payment = draft.payments.find((p) => p.id === req.params.id);
        if (!payment) throw new Error('Payment record not found.');
        if (payment.status !== 'pending') {
          throw new Error('This payment has already been reviewed.');
        }
        const now = new Date().toISOString();
        payment.status = 'rejected';
        payment.rejectionReason = reason;
        payment.reviewedByAdminId = req.session!.sub;
        payment.reviewedAt = now;
        payment.updatedAt = now;

        const wallet = ensureWallet(draft, payment.userId, payment.memberCode);
        wallet.pendingBalance = roundMoney(Math.max(0, wallet.pendingBalance - payment.amount));
        wallet.updatedAt = now;

        draft.walletTransactions.unshift({
          id: generateId('wtx'),
          transactionId: nextTransactionId(draft),
          userId: payment.userId,
          memberCode: payment.memberCode,
          idCode: payment.idCode,
          walletSection: 'main',
          incomeType: 'package_payment_rejected',
          direction: 'info',
          amount: payment.amount,
          unit: 'USD',
          referenceId: payment.paymentReference,
          status: 'rejected',
          description: `Payment rejected: ${reason}`,
          createdAt: now,
        });

        pushNotification(
          draft,
          payment.userId,
          'payment_rejected',
          `Payment Rejected: ${payment.paymentReference}`,
          `${payment.idCode} ($${payment.amount}) rejected. Reason: ${reason}`,
          payment.paymentReference
        );
        pushAudit(
          draft,
          'super_admin',
          req.session!.sub,
          req.session!.email,
          'REJECT_PAYMENT',
          'Payment',
          payment.paymentReference,
          `Rejected ${payment.idCode} ($${payment.amount}). Reason: ${reason}`
        );
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Rejection failed.' });
    }
  });

  // Trigger Monthly ROI batch for YYYY-MM (credits on exact last calendar date of that month)
  router.post('/admin/roi/run', requireAdminRoles('super_admin', 'finance_admin'), async (req, res) => {
    try {
      const periodKey = sanitizeString(req.body?.periodKey, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodKey)) {
        res.status(400).json({ error: 'Period must be formatted as YYYY-MM (e.g. 2026-12).' });
        return;
      }
      const summary = await withTransaction((draft) =>
        runMonthlyRoiBatch(draft, periodKey, req.session!.sub, req.session!.email)
      );
      res.json({ ok: true, summary });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ROI batch run failed.' });
    }
  });

  // Update configurable MLM rules, website settings, BEP20 wallet & QR code
  router.put('/admin/settings', requireAdminRoles('super_admin'), async (req, res) => {
    try {
      if (req.session!.role !== 'super_admin') {
        res.status(403).json({ error: 'Only Super Administrators can modify system settings.' });
        return;
      }
      const body = req.body || {};

      const updated = await withTransaction((draft) => {
        const s = draft.settings;
        if (typeof body.siteName === 'string' && body.siteName.trim()) s.siteName = sanitizeString(body.siteName, 80);
        if (typeof body.tagline === 'string') s.tagline = sanitizeString(body.tagline, 300);
        if (typeof body.supportEmail === 'string' && isValidEmail(body.supportEmail.trim())) s.supportEmail = body.supportEmail.trim();
        if (typeof body.contactPhone === 'string') s.contactPhone = sanitizeString(body.contactPhone, 40);
        if (typeof body.companyAddress === 'string') s.companyAddress = sanitizeString(body.companyAddress, 200);

        if (typeof body.monthlyRoiRate === 'number' && body.monthlyRoiRate > 0 && body.monthlyRoiRate <= 0.5) {
          s.monthlyRoiRate = body.monthlyRoiRate;
        }
        if (typeof body.investorCapMultiplier === 'number' && body.investorCapMultiplier >= 1 && body.investorCapMultiplier <= 10) {
          s.investorCapMultiplier = body.investorCapMultiplier;
        }
        if (typeof body.participantCapMultiplier === 'number' && body.participantCapMultiplier >= 1 && body.participantCapMultiplier <= 10) {
          s.participantCapMultiplier = body.participantCapMultiplier;
        }
        if (typeof body.allowMultipleIds === 'boolean') s.allowMultipleIds = body.allowMultipleIds;
        if (typeof body.maxIdsPerUser === 'number' && body.maxIdsPerUser >= 0 && body.maxIdsPerUser <= 1000) {
          s.maxIdsPerUser = Math.floor(body.maxIdsPerUser);
        }
        if (Array.isArray(body.directReferralRates) && body.directReferralRates.length === 10) {
          const valid = body.directReferralRates.every((n: unknown) => typeof n === 'number' && n >= 0 && n <= 50);
          if (valid) s.directReferralRates = body.directReferralRates.map((n: number) => Number(n));
        }
        if (Array.isArray(body.roiLevelRates) && body.roiLevelRates.length === 10) {
          const valid = body.roiLevelRates.every((n: unknown) => typeof n === 'number' && n >= 0 && n <= 50);
          if (valid) s.roiLevelRates = body.roiLevelRates.map((n: number) => Number(n));
        }
        if (typeof body.flashTreatmentLabel === 'string' && body.flashTreatmentLabel.trim()) {
          s.flashTreatmentLabel = sanitizeString(body.flashTreatmentLabel, 140);
        }
        if (Array.isArray(body.levelUnlockTiers) && body.levelUnlockTiers.length === 4) {
          s.levelUnlockTiers = body.levelUnlockTiers.map((t: Record<string, unknown>) => ({
            label: sanitizeString(t.label, 80),
            incrementalRequired: Math.max(0, Number(t.incrementalRequired) || 0),
            cumulativeRequired: Math.max(0, Number(t.cumulativeRequired) || 0),
            levels: Array.isArray(t.levels) ? t.levels.map((lv) => Number(lv)).filter((lv) => lv >= 1 && lv <= 10) : [],
          }));
        }
        if (Array.isArray(body.ranks) && body.ranks.length === 5) {
          s.ranks = body.ranks.map((r: Record<string, unknown>, idx: number) => ({
            rank: (['SILVER', 'GOLD', 'PLATINUM', 'DIAMOND', 'ROYAL DIAMOND'] as const)[idx],
            teamBusinessRequired: Math.max(1, Number(r.teamBusinessRequired) || 1),
            tokenReward: Math.max(0, Number(r.tokenReward) || 0),
          }));
        }

        // BEP20 Payment Settings
        if (typeof body.bep20WalletAddress === 'string') {
          s.bep20WalletAddress = sanitizeString(body.bep20WalletAddress, 100);
        }
        if (typeof body.bep20AssetLabel === 'string' && body.bep20AssetLabel.trim()) {
          s.bep20AssetLabel = sanitizeString(body.bep20AssetLabel, 80);
        }
        if (body.bep20QrDataUrl === null || body.bep20QrDataUrl === '') {
          s.bep20QrDataUrl = null;
        } else if (typeof body.bep20QrDataUrl === 'string') {
          if (!isValidImageDataUrl(body.bep20QrDataUrl, 2 * 1024 * 1024)) {
            throw new Error('QR code image must be a valid PNG/JPEG/WebP under 2 MB.');
          }
          s.bep20QrDataUrl = body.bep20QrDataUrl;
        }
        if (typeof body.paymentInstructions === 'string') {
          s.paymentInstructions = sanitizeString(body.paymentInstructions, 1200);
        }
        if (typeof body.paymentConfirmationRules === 'string') {
          s.paymentConfirmationRules = sanitizeString(body.paymentConfirmationRules, 1200);
        }

        s.updatedAt = new Date().toISOString();

        pushAudit(
          draft,
          'super_admin',
          req.session!.sub,
          req.session!.email,
          'UPDATE_SYSTEM_SETTINGS',
          'Settings',
          'global',
          'Updated MLM plan / BEP20 / website configuration.'
        );
        return s;
      });
      res.json({ settings: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Settings update failed.' });
    }
  });

  // Update package attributes
  router.put('/admin/packages/:id', requireAdminRoles('super_admin'), async (req, res) => {
    try {
      const updated = await withTransaction((draft) => {
        const pkg = draft.packages.find((p) => p.id === req.params.id);
        if (!pkg) throw new Error('Package not found.');
        if (typeof req.body?.amount === 'number' && req.body.amount > 0) pkg.amount = req.body.amount;
        if (typeof req.body?.monthlyRoiRate === 'number' && req.body.monthlyRoiRate > 0 && req.body.monthlyRoiRate <= 0.5) {
          pkg.monthlyRoiRate = req.body.monthlyRoiRate;
        }
        if (typeof req.body?.active === 'boolean') pkg.active = req.body.active;
        if (typeof req.body?.description === 'string') pkg.description = sanitizeString(req.body.description, 240);
        pushAudit(draft, 'super_admin', req.session!.sub, req.session!.email, 'UPDATE_PACKAGE', 'Package', pkg.id, `Updated ${pkg.name} ($${pkg.amount}).`);
        return pkg;
      });
      res.json({ package: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Package update failed.' });
    }
  });

  router.post('/admin/withdrawals/:id/approve', requireAdminRoles('super_admin', 'finance_admin'), async (req, res) => {
    try {
      const adminNote = sanitizeString(req.body?.note, 300);
      await withTransaction((draft) => {
        const request = (draft.withdrawalRequests || []).find((w) => w.id === req.params.id);
        if (!request) throw new Error('Withdrawal request not found.');
        if (request.status !== 'pending') throw new Error('This withdrawal request has already been reviewed.');
        const walletTx = draft.walletTransactions.find((tx) => tx.id === request.walletTransactionId);
        if (!walletTx || walletTx.status !== 'pending') throw new Error('Matching pending wallet ledger entry was not found.');
        const now = new Date().toISOString();
        request.status = 'approved';
        request.adminNote = adminNote || null;
        request.reviewedByAdminId = req.session!.sub;
        request.reviewedAt = now;
        walletTx.status = 'completed';
        const wallet = ensureWallet(draft, request.userId, request.memberCode);
        wallet.totalDebited = roundMoney(wallet.totalDebited + request.amount);
        wallet.updatedAt = now;
        pushNotification(draft, request.userId, 'withdrawal_approved', 'Withdrawal approved — admin charge applied', `Your gross withdrawal request of ${request.amount.toFixed(2)} USD was approved. 5% admin charge: ${roundMoney(request.adminCharge ?? 0).toFixed(2)} USD. Net payout: ${roundMoney(request.netAmount ?? request.amount).toFixed(2)} USD. Please check the payout destination you supplied.`, request.id);
        pushAudit(draft, req.session!.role, req.session!.sub, req.session!.email, 'APPROVE_WITHDRAWAL', 'Withdrawal', request.id, `Approved gross withdrawal ${request.amount.toFixed(2)} USD for ${request.memberCode}; 5% admin charge ${roundMoney(request.adminCharge ?? 0).toFixed(2)} USD; net payout ${roundMoney(request.netAmount ?? request.amount).toFixed(2)} USD. Admin note: ${adminNote || 'None'}`);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Withdrawal approval failed.' });
    }
  });

  router.post('/admin/withdrawals/:id/reject', requireAdminRoles('super_admin', 'finance_admin'), async (req, res) => {
    try {
      const reason = sanitizeString(req.body?.reason, 300);
      if (!reason) throw new Error('Please enter a rejection reason.');
      await withTransaction((draft) => {
        const request = (draft.withdrawalRequests || []).find((w) => w.id === req.params.id);
        if (!request) throw new Error('Withdrawal request not found.');
        if (request.status !== 'pending') throw new Error('This withdrawal request has already been reviewed.');
        const walletTx = draft.walletTransactions.find((tx) => tx.id === request.walletTransactionId);
        if (!walletTx || walletTx.status !== 'pending') throw new Error('Matching pending wallet ledger entry was not found.');
        const now = new Date().toISOString();
        request.status = 'rejected';
        request.adminNote = reason;
        request.reviewedByAdminId = req.session!.sub;
        request.reviewedAt = now;
        walletTx.status = 'rejected';
        const wallet = ensureWallet(draft, request.userId, request.memberCode);
        wallet.availableBalance = roundMoney(wallet.availableBalance + request.amount);
        wallet.updatedAt = now;
        const refundTxId = generateId('wtx');
        draft.walletTransactions.unshift({
          id: refundTxId,
          transactionId: nextTransactionId(draft),
          userId: request.userId,
          memberCode: request.memberCode,
          idCode: null,
          walletSection: 'main',
          incomeType: 'withdrawal_refund',
          direction: 'credit',
          amount: request.amount,
          unit: 'USD',
          referenceId: request.id,
          status: 'completed',
          description: `Refund for rejected withdrawal: ${reason}`,
          createdAt: now,
        });
        pushNotification(draft, request.userId, 'withdrawal_rejected', 'Withdrawal rejected', `Your ${request.amount.toFixed(2)} USD withdrawal request was rejected. Reason: ${reason}. The amount has been returned to your available wallet balance.`, request.id);
        pushAudit(draft, req.session!.role, req.session!.sub, req.session!.email, 'REJECT_WITHDRAWAL', 'Withdrawal', request.id, `Rejected ${request.amount.toFixed(2)} USD for ${request.memberCode}: ${reason}`);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Withdrawal rejection failed.' });
    }
  });

  // Admin Wallet adjustment (permanent ledger entry)
  router.post('/admin/wallets/adjust', requireAdminRoles('super_admin'), async (req, res) => {
    try {
      const userId = sanitizeString(req.body?.userId, 80);
      const direction = req.body?.direction === 'debit' ? 'debit' : 'credit';
      const unit = req.body?.unit === 'TOKEN' ? 'TOKEN' : 'USD';
      const amount = Number(req.body?.amount);
      const note = sanitizeString(req.body?.note, 300) || 'Administrator ledger adjustment';

      if (!Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: 'Amount must be a positive number.' });
        return;
      }

      await withTransaction((draft) => {
        const user = draft.users.find((u) => u.id === userId);
        if (!user) throw new Error('Member not found.');
        const wallet = ensureWallet(draft, user.id, user.memberCode);
        const now = new Date().toISOString();

        if (unit === 'TOKEN') {
          if (direction === 'debit' && wallet.tokenBalance < amount) {
            throw new Error('Insufficient token balance for debit.');
          }
          wallet.tokenBalance = roundMoney(direction === 'credit' ? wallet.tokenBalance + amount : wallet.tokenBalance - amount);
          draft.tokens.unshift({
            id: generateId('tok'),
            userId: user.id,
            memberCode: user.memberCode,
            type: 'admin_adjustment',
            tokens: direction === 'credit' ? amount : -amount,
            referenceId: req.session!.email,
            description: note,
            createdAt: now,
          });
        } else {
          if (direction === 'debit' && wallet.availableBalance < amount) {
            throw new Error('Insufficient available balance for debit.');
          }
          wallet.availableBalance = roundMoney(
            direction === 'credit' ? wallet.availableBalance + amount : wallet.availableBalance - amount
          );
          if (direction === 'credit') {
            wallet.totalCredited = roundMoney(wallet.totalCredited + amount);
          } else {
            wallet.totalDebited = roundMoney(wallet.totalDebited + amount);
          }
        }
        wallet.updatedAt = now;

        draft.walletTransactions.unshift({
          id: generateId('wtx'),
          transactionId: nextTransactionId(draft),
          userId: user.id,
          memberCode: user.memberCode,
          idCode: null,
          walletSection: unit === 'TOKEN' ? 'token' : 'main',
          incomeType: direction === 'credit' ? 'admin_credit' : 'admin_debit',
          direction,
          amount,
          unit,
          referenceId: req.session!.email,
          status: 'completed',
          description: note,
          createdAt: now,
        });

        pushAudit(
          draft,
          'super_admin',
          req.session!.sub,
          req.session!.email,
          'WALLET_ADJUSTMENT',
          'Wallet',
          user.memberCode,
          `${direction.toUpperCase()} ${amount} ${unit} — ${note}`
        );
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Wallet adjustment failed.' });
    }
  });

  // Admin member status toggle
  router.put('/admin/users/:id/status', requireAdminRoles('super_admin'), async (req, res) => {
    try {
      const status = req.body?.status;
      if (status !== 'active' && status !== 'inactive' && status !== 'suspended') {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }
      await withTransaction((draft) => {
        if (req.params.id === COMPANY_MASTER_USER_ID) throw new Error('Company Master ID No. 1 is permanent and cannot be suspended or deactivated.');
        const user = draft.users.find((u) => u.id === req.params.id);
        if (!user) throw new Error('User not found.');
        user.status = status;
        user.updatedAt = new Date().toISOString();
        pushAudit(draft, 'super_admin', req.session!.sub, req.session!.email, 'UPDATE_USER_STATUS', 'User', user.memberCode, `Status changed to ${status}.`);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Status update failed.' });
    }
  });

  // Admin reply to support ticket
  router.post('/admin/support/:id/reply', requireAdminRoles('super_admin', 'support_admin'), async (req, res) => {
    try {
      const body = sanitizeString(req.body?.body, 2000);
      const status = req.body?.status === 'closed' ? 'closed' : 'answered';
      if (!body) {
        res.status(400).json({ error: 'Reply body is required.' });
        return;
      }
      await withTransaction((draft) => {
        const t = draft.supportTickets.find((x) => x.id === req.params.id);
        if (!t) throw new Error('Ticket not found.');
        t.replies.push({
          id: generateId('rep'),
          senderRole: 'admin',
          senderName: req.session!.name,
          body,
          createdAt: new Date().toISOString(),
        });
        t.status = status;
        t.updatedAt = new Date().toISOString();
        pushNotification(draft, t.userId, 'support_reply', `Support Reply: ${t.ticketCode}`, body.slice(0, 140), t.ticketCode);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Reply failed.' });
    }
  });

  // Add additional admin role account
  router.post('/admin/roles', requireAdminRoles('super_admin'), async (req, res) => {
    try {
      if (req.session!.role !== 'super_admin') {
        res.status(403).json({ error: 'Only Super Admin can create administrator accounts.' });
        return;
      }
      const fullName = sanitizeString(req.body?.fullName, 120);
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = req.body?.role === 'finance_admin' || req.body?.role === 'support_admin' ? req.body.role : 'super_admin';

      if (!fullName || !isValidEmail(email) || password.length < 10) {
        res.status(400).json({ error: 'Provide name, valid email, and password (min 10 characters).' });
        return;
      }
      const created = await withTransaction((draft) => {
        if (draft.admins.some((a) => a.email.toLowerCase() === email)) {
          throw new Error('Admin email already exists.');
        }
        const { hash, salt } = hashPassword(password);
        const now = new Date().toISOString();
        const adm = {
          id: generateId('adm'),
          email,
          fullName,
          role: role as 'super_admin' | 'finance_admin' | 'support_admin',
          passwordHash: hash,
          passwordSalt: salt,
          active: true,
          createdAt: now,
          updatedAt: now,
        };
        draft.admins.push(adm);
        pushAudit(draft, 'super_admin', req.session!.sub, req.session!.email, 'CREATE_ADMIN_ROLE', 'Admin', adm.email, `Created ${role} account.`);
        return stripAdmin(adm);
      });
      res.status(201).json({ admin: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Admin creation failed.' });
    }
  });

  // Safe CSV Report Export
  router.get('/admin/reports/:kind', requireAdminRoles('super_admin', 'finance_admin'), (req, res) => {
    const db = readDb();
    const kind = sanitizeString(req.params.kind, 40);
    let headers: string[] = [];
    let rows: unknown[][] = [];

    if (kind === 'members') {
      headers = ['Member Code', 'Full Name', 'Email', 'Mobile', 'Sponsor', 'Status', 'Joined'];
      rows = db.users.map((u) => [u.memberCode, u.fullName, u.email, u.mobile, u.sponsorIdCode || 'ROOT', u.status, u.createdAt]);
    } else if (kind === 'payments') {
      headers = ['Reference', 'Member Code', 'ID Code', 'Purpose', 'Package', 'Amount', 'Tx Hash', 'Status', 'Created'];
      rows = db.payments.map((p) => [p.paymentReference, p.memberCode, p.idCode, p.purpose, p.packageName, p.amount, p.txHash, p.status, p.createdAt]);
    } else if (kind === 'roi') {
      headers = ['Period', 'Payout Date', 'ID Code', 'Investment', 'Rate', 'Calculated', 'Credited', 'Cap Type', 'Remaining Cap', 'Status'];
      rows = db.roiLedger.map((r) => [r.periodKey, r.payoutDate, r.idCode, r.investmentAmount, r.roiRate, r.calculatedRoi, r.creditedRoi, r.capType, r.capRemainingAfter, r.status]);
    } else if (kind === 'commissions') {
      headers = ['Source', 'Entry Type', 'Level', 'From ID', 'To ID', 'Base Amount', 'Percent', 'Amount', 'Destination', 'Date'];
      rows = db.commissionLedger.map((c) => [c.sourceType, c.entryType, c.level, c.fromIdCode, c.toIdCode || 'FLASH', c.baseAmount, c.percentage, c.commissionAmount, c.accountingDestination, c.createdAt]);
    } else {
      res.status(400).json({ error: 'Unknown report type.' });
      return;
    }

    const csv = [headers.map(safeCsvCell).join(','), ...rows.map((r) => r.map(safeCsvCell).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="avenjaunity-${kind}.csv"`);
    res.send(csv);
  });

  return router;
}
