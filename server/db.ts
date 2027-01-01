import fs from 'node:fs';
import { MongoClient, type Collection } from 'mongodb';
import path from 'node:path';
import type { DatabaseState, PackageEntity, SettingsEntity } from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'avenjaunity.json');
const DB_TMP_FILE = path.join(DATA_DIR, 'avenjaunity.json.tmp');

// Exactly nine required AVENJAUNITY membership packages — zero modifications.
export function createDefaultPackages(): PackageEntity[] {
  return [
    { id: 'pkg_starter', order: 1, name: 'Starter', amount: 1, monthlyRoiRate: 0.08, active: true, description: 'Entry membership position with 8% monthly ROI tracking.' },
    { id: 'pkg_basic', order: 2, name: 'Basic', amount: 5, monthlyRoiRate: 0.08, active: true, description: 'Foundational tier suited for early network activation.' },
    { id: 'pkg_bronze', order: 3, name: 'Bronze', amount: 10, monthlyRoiRate: 0.08, active: true, description: 'Accessible multi-ID participation package.' },
    { id: 'pkg_silver', order: 4, name: 'Silver', amount: 50, monthlyRoiRate: 0.08, active: true, description: 'Steady monthly accrual tier for growing teams.' },
    { id: 'pkg_gold', order: 5, name: 'Gold', amount: 100, monthlyRoiRate: 0.08, active: true, description: 'Core benchmark package generating $8 monthly ROI.' },
    { id: 'pkg_platinum', order: 6, name: 'Platinum', amount: 500, monthlyRoiRate: 0.08, active: true, description: 'High-conviction package unlocking rapid qualification.' },
    { id: 'pkg_diamond', order: 7, name: 'Diamond', amount: 1000, monthlyRoiRate: 0.08, active: true, description: 'Executive allocation with $80 monthly ROI.' },
    { id: 'pkg_royal_diamond', order: 8, name: 'Royal Diamond', amount: 2000, monthlyRoiRate: 0.08, active: true, description: 'Senior institutional tier generating $160 monthly ROI.' },
    { id: 'pkg_elite', order: 9, name: 'Elite', amount: 5000, monthlyRoiRate: 0.08, active: true, description: 'Premier allocation tier generating $400 monthly ROI.' },
  ];
}

export function createDefaultSettings(): SettingsEntity {
  return {
    id: 'global',
    siteName: 'AVENJAUNITY',
    tagline: 'Structured multi-level membership with transparent monthly ROI accounting, 10-level commissions, and verified BEP20 settlement.',
    supportEmail: 'avenjaunity@gmail.com',
    contactPhone: '+1 (000) 000-0000',
    companyAddress: 'Global Member Operations Center',
    monthlyRoiRate: 0.08, // Exact 8% monthly ROI
    investorCapMultiplier: 2, // Exact 2X investor cap
    participantCapMultiplier: 3, // Exact 3X referral/business-generating participant cap
    allowMultipleIds: true,
    maxIdsPerUser: 0, // 0 means unlimited IDs per user
    directReferralRates: [5, 4, 3, 2, 1, 0.5, 0.4, 0.3, 0.2, 0.1],
    roiLevelRates: [5, 4, 3, 2, 1, 0.5, 0.4, 0.3, 0.2, 0.1],
    flashTreatmentLabel: 'Company Flash Reserve (Unfilled Upline Levels)',
    levelUnlockTiers: [
      { label: 'Initial Active ID', incrementalRequired: 0, cumulativeRequired: 0, levels: [1] },
      { label: 'Tier 1 Qualification ($500)', incrementalRequired: 500, cumulativeRequired: 500, levels: [2, 3] },
      { label: 'Tier 2 Qualification (+$1,000)', incrementalRequired: 1000, cumulativeRequired: 1500, levels: [4, 5, 6] },
      { label: 'Tier 3 Qualification (+$2,000)', incrementalRequired: 2000, cumulativeRequired: 3500, levels: [7, 8, 9, 10] },
    ],
    ranks: [
      { rank: 'SILVER', teamBusinessRequired: 25000, tokenReward: 100 },
      { rank: 'GOLD', teamBusinessRequired: 50000, tokenReward: 200 },
      { rank: 'PLATINUM', teamBusinessRequired: 100000, tokenReward: 400 },
      { rank: 'DIAMOND', teamBusinessRequired: 200000, tokenReward: 800 },
      { rank: 'ROYAL DIAMOND', teamBusinessRequired: 500000, tokenReward: 2000 },
    ],
    bep20WalletAddress: (process.env.BEP20_WALLET_ADDRESS || '').trim(),
    bep20AssetLabel: 'USDT (BEP20 / BNB Smart Chain)',
    bep20QrDataUrl: null,
    paymentInstructions: 'Send the exact package amount in USDT on the BNB Smart Chain (BEP20) network only. Paste the confirmed transaction hash and upload a clear payment screenshot before submitting for verification.',
    paymentConfirmationRules: 'Every payment is manually verified on-chain by an administrator. Duplicate transaction hashes are automatically rejected. Package activation, referral commission, and qualification updates occur immediately upon approval.',
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyDatabase(): DatabaseState {
  return {
    version: 1,
    counters: {
      memberSeq: 100000,
      paymentSeq: 0,
      txnSeq: 0,
      ticketSeq: 0,
    },
    packages: createDefaultPackages(),
    users: [],
    userIds: [],
    referrals: [],
    genealogy: [],
    payments: [],
    roiLedger: [],
    commissionLedger: [],
    directIncome: [],
    levelIncome: [],
    levelQualifications: [],
    rankAchievements: [],
    tokens: [],
    wallets: [],
    walletTransactions: [],
    withdrawalRequests: [],
    notifications: [],
    admins: [],
    authenticatorFactors: [],
    supportTickets: [],
    contactInquiries: [],
    settings: createDefaultSettings(),
    auditLogs: [],
  };
}

function ensureStorageDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadFromDisk(): DatabaseState {
  ensureStorageDir();
  if (!fs.existsSync(DB_FILE)) {
    const fresh = createEmptyDatabase();
    saveToDisk(fresh);
    return fresh;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    const defaults = createEmptyDatabase();
    return {
      ...defaults,
      ...parsed,
      authenticatorFactors: Array.isArray(parsed.authenticatorFactors) ? parsed.authenticatorFactors : [],
      counters: { ...defaults.counters, ...(parsed.counters || {}) },
      settings: { ...defaults.settings, ...(parsed.settings || {}) },
      packages: Array.isArray(parsed.packages) && parsed.packages.length > 0 ? parsed.packages : defaults.packages,
    };
  } catch (err) {
    console.error('[DB] Failed to parse database file, creating clean backup and reinitializing:', err);
    const backup = path.join(DATA_DIR, `corrupt-${Date.now()}.json`);
    if (fs.existsSync(DB_FILE)) {
      fs.renameSync(DB_FILE, backup);
    }
    const fresh = createEmptyDatabase();
    saveToDisk(fresh);
    return fresh;
  }
}

function saveToDisk(state: DatabaseState) {
  ensureStorageDir();
  const payload = JSON.stringify(state, null, 2);
  fs.writeFileSync(DB_TMP_FILE, payload, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(DB_TMP_FILE, DB_FILE);
}

let memoryState: DatabaseState | null = null;
let mongoClient: MongoClient | null = null;
let stateCollection: Collection<DatabaseState & { _id: string; _revision?: number }> | null = null;
let writeChain: Promise<unknown> = Promise.resolve();
let stateRevision = 0;

/**
 * Connect once at process startup. If the collection is empty, import the existing
 * local ledger (if present) before creating a fresh default state. This avoids
 * silently discarding demo data during the first MongoDB deployment.
 */
export async function initializeDatabase(): Promise<void> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw new Error('MONGODB_URI is required; refusing to start without persistent storage.');

  mongoClient = new MongoClient(uri, {
    maxPoolSize: 10, // One small Render web-service instance; allow modest request concurrency.
    minPoolSize: 0, // Avoid idle connections on the low-traffic demo/early-production workload.
    serverSelectionTimeoutMS: 10000, // Fail startup clearly if Atlas is unreachable.
    connectTimeoutMS: 10000,
  });
  await mongoClient.connect();

  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'avenjaunity';
  const collection = mongoClient.db(dbName).collection<DatabaseState & { _id: string }>('app_state');
  stateCollection = collection;

  const stored = await collection.findOne({ _id: 'global' });
  if (stored) {
    const { _id: _ignored, _revision, ...state } = stored as DatabaseState & { _id: string; _revision?: number };
    stateRevision = Number.isSafeInteger(_revision) && (_revision as number) >= 0 ? (_revision as number) : 0;
    if (_revision === undefined) {
      await collection.updateOne({ _id: 'global', _revision: { $exists: false } }, { $set: { _revision: stateRevision } });
    }
    memoryState = { ...state, withdrawalRequests: Array.isArray(state.withdrawalRequests) ? state.withdrawalRequests : [],
      authenticatorFactors: Array.isArray(state.authenticatorFactors) ? state.authenticatorFactors : [] } as DatabaseState;
    console.log('[DB] Connected to MongoDB; existing application state loaded.');
    return;
  }

  const initialState = loadFromDisk();
  await collection.updateOne({ _id: 'global' }, { $setOnInsert: { ...initialState, _revision: 0 } }, { upsert: true });
  const confirmed = await collection.findOne({ _id: 'global' });
  if (!confirmed) throw new Error('MongoDB state initialization could not be confirmed.');
  const { _id: _ignored, _revision, ...confirmedState } = confirmed as DatabaseState & { _id: string; _revision?: number };
  stateRevision = Number.isSafeInteger(_revision) && (_revision as number) >= 0 ? (_revision as number) : 0;
  memoryState = confirmedState as DatabaseState;
  console.log('[DB] Connected to MongoDB; initial state imported from local storage or defaults.');
}

export function getStorageMode(): 'mongodb' | 'uninitialized' {
  return stateCollection && memoryState ? 'mongodb' : 'uninitialized';
}

export function readDb(): DatabaseState {
  if (!memoryState || !stateCollection) throw new Error('Database has not been initialized.');
  return memoryState;
}

/**
 * Serialized, atomic transaction runner.
 * Clones state before mutation so thrown errors roll back cleanly with zero partial ledger writes.
 */
export function withTransaction<T>(fn: (draft: DatabaseState) => T | Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    const snapshot = structuredClone(readDb());
    try {
      const result = await fn(snapshot);
      const collection = stateCollection;
      if (!collection) throw new Error('MongoDB is not initialized.');
      const expectedRevision = stateRevision;
      const write = await collection.updateOne(
        { _id: 'global', _revision: expectedRevision },
        { $set: { ...snapshot, _revision: expectedRevision + 1 } },
      );
      if (write.matchedCount !== 1) {
        // Refresh this process before returning a conflict. Without this reload, its
        // in-memory revision remains stale and every later write from this instance
        // would fail even after the other process has finished.
        const latest = await collection.findOne({ _id: 'global' });
        if (latest) {
          const { _id: _ignored, _revision, ...latestState } = latest as DatabaseState & { _id: string; _revision?: number };
          stateRevision = Number.isSafeInteger(_revision) && (_revision as number) >= 0 ? (_revision as number) : 0;
          memoryState = {
            ...latestState,
            withdrawalRequests: Array.isArray(latestState.withdrawalRequests) ? latestState.withdrawalRequests : [],
            authenticatorFactors: Array.isArray(latestState.authenticatorFactors) ? latestState.authenticatorFactors : [],
          } as DatabaseState;
        }
        throw new Error('Database state changed in another server process. Latest data has been reloaded safely; please retry this operation.');
      }
      stateRevision = expectedRevision + 1;
      memoryState = snapshot;
      return result;
    } catch (err) {
      throw err;
    }
  };
  const next = writeChain.then(run, run);
  writeChain = next.catch(() => {});
  return next;
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}


type AuthRateLimitRecord = { _id: string; count: number; expiresAt: Date };
let authRateLimitCollection: Collection<AuthRateLimitRecord> | null = null;
let authRateLimitIndexReady: Promise<void> | null = null;

/**
 * Shared atomic rate limit counter. Stored separately from app_state so
 * authentication traffic never rewrites the financial/member ledger document.
 */
export async function consumeAuthRateLimit(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  if (!mongoClient) throw new Error('MongoDB is not initialized.');
  if (!authRateLimitCollection) {
    authRateLimitCollection = mongoClient.db(process.env.MONGODB_DB_NAME?.trim() || 'avenjaunity')
      .collection<AuthRateLimitRecord>('auth_rate_limits');
  }
  if (!authRateLimitIndexReady) {
    authRateLimitIndexReady = authRateLimitCollection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      .then(() => undefined)
      .catch((error) => { authRateLimitIndexReady = null; throw error; });
  }
  await authRateLimitIndexReady;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowMs);
  const updatePipeline = [{
    $set: {
      count: {
        $cond: [
          { $gt: ['$expiresAt', now] },
          { $add: [{ $ifNull: ['$count', 0] }, 1] },
          1,
        ],
      },
      expiresAt: {
        $cond: [{ $gt: ['$expiresAt', now] }, '$expiresAt', expiresAt],
      },
    },
  }];
  let record;
  try {
    record = await authRateLimitCollection.findOneAndUpdate(
      { _id: key },
      updatePipeline,
      { upsert: true, returnDocument: 'after' },
    );
  } catch (error) {
    // Concurrent first requests can race to create the same counter. The
    // winner inserts it; retrying without upsert safely increments that row.
    if ((error as { code?: number })?.code !== 11000) throw error;
    record = await authRateLimitCollection.findOneAndUpdate(
      { _id: key },
      updatePipeline,
      { returnDocument: 'after' },
    );
  }
  if (!record) throw new Error('Rate limit counter could not be confirmed.');
  const allowed = record.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - record.count),
    retryAfterSeconds: Math.max(1, Math.ceil((record.expiresAt.getTime() - now.getTime()) / 1000)),
  };
}

type RevokedSessionRecord = { _id: string; expiresAt: Date };
let revokedSessionCollection: Collection<RevokedSessionRecord> | null = null;
let revokedSessionIndexReady: Promise<void> | null = null;

function getRevokedSessionCollection(): Collection<RevokedSessionRecord> {
  if (!mongoClient) throw new Error('MongoDB is not initialized.');
  if (!revokedSessionCollection) {
    revokedSessionCollection = mongoClient.db(process.env.MONGODB_DB_NAME?.trim() || 'avenjaunity')
      .collection<RevokedSessionRecord>('session_revocations');
  }
  return revokedSessionCollection;
}

/** Store only a SHA-256 token fingerprint; raw session tokens are never persisted. */
export async function revokeSessionToken(token: string, expiresAtMs: number): Promise<void> {
  const collection = getRevokedSessionCollection();
  if (!revokedSessionIndexReady) {
    revokedSessionIndexReady = collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      .then(() => undefined)
      .catch((error) => { revokedSessionIndexReady = null; throw error; });
  }
  await revokedSessionIndexReady;
  const tokenHash = (await import('node:crypto')).createHash('sha256').update(token).digest('hex');
  await collection.updateOne(
    { _id: tokenHash },
    { $set: { expiresAt: new Date(expiresAtMs) } },
    { upsert: true },
  );
}

export async function isSessionTokenRevoked(token: string): Promise<boolean> {
  const collection = getRevokedSessionCollection();
  const tokenHash = (await import('node:crypto')).createHash('sha256').update(token).digest('hex');
  return Boolean(await collection.findOne({ _id: tokenHash }, { projection: { _id: 1 } }));
}

export async function resetAuthRateLimit(key: string): Promise<void> {
  if (!mongoClient) throw new Error('MongoDB is not initialized.');
  if (!authRateLimitCollection) {
    authRateLimitCollection = mongoClient.db(process.env.MONGODB_DB_NAME?.trim() || 'avenjaunity')
      .collection<AuthRateLimitRecord>('auth_rate_limits');
  }
  await authRateLimitCollection.deleteOne({ _id: key });
}
