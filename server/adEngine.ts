import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  COST_PER_IMPRESSION_KSH,
  CPM_RATE_KSH,
  FLOATLINK_DEPOSIT_EMAIL,
  JOURNALIST_SHARE_RATIO,
  LOW_WALLET_THRESHOLD_KSH,
  PLATFORM_SHARE_RATIO,
  type AdCampaign,
  type AdFormat,
  type AdPlacement,
  type AdvertiserWallet,
  type AppNotification,
  type ArticleAdPolicy,
  type CategoryRevenueRule,
  type DepositRequest,
  type ExpirationReason,
  type JournalistArticleEarning,
  type JournalistWallet,
  type RevenueShareConfig,
  type ServedAd,
  type WalletLedgerEntry,
  type WithdrawalMethod,
  type WithdrawalRequest,
} from '../src/types.ts';

const ADS_STORE_DIR = path.resolve(process.cwd(), 'data');
const ADS_STORE_FILE = path.join(ADS_STORE_DIR, 'ads-store.json');

const TOKEN_SECRET =
  process.env.SESSION_SECRET ||
  process.env.ADMIN_PASSCODE ||
  crypto.createHash('sha256').update(`chronicle-ads:${process.cwd()}`).digest('hex');

const FREQ_CAP_WINDOW_MS = 30 * 60 * 1000; // 30 minutes
const FREQ_CAP_MAX_IMPRESSIONS = 2; // max 2 billable impressions per visitor/ad per window
const BOT_UA_PATTERN = /(bot|crawler|spider|slurp|headless|lighthouse|wget|curl|python-requests|scrapy|uptime|pingdom)/i;

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

interface DailyRevenueBucket {
  date: string;
  impressions: number;
  clicks: number;
  grossRevenueKsh: number;
  journalistShareKsh: number;
  platformShareKsh: number;
}

export interface AdsStoreState {
  campaigns: AdCampaign[];
  advertiserWallets: AdvertiserWallet[];
  journalistWallets: JournalistWallet[];
  articleEarnings: JournalistArticleEarning[];
  ledger: WalletLedgerEntry[];
  depositRequests: DepositRequest[];
  withdrawalRequests: WithdrawalRequest[];
  notifications: AppNotification[];
  platformBalanceKsh: number;
  dailyBuckets: DailyRevenueBucket[];
  processedEvents: string[];
  lowBalanceAlerted: Record<string, string>;
  revenueConfig: RevenueShareConfig;
  articlePolicies: Record<string, ArticleAdPolicy>;
  advertiserStatuses: Record<string, 'approved' | 'suspended'>;
}

function makeDefaultRevenueConfig(): RevenueShareConfig {
  return {
    defaultJournalistPercent: Math.round(JOURNALIST_SHARE_RATIO * 100),
    defaultPlatformPercent: Math.round(PLATFORM_SHARE_RATIO * 100),
    categoryRules: [
      { category: 'Cryptocurrency', journalistPercent: 65, platformPercent: 35 },
      { category: 'AI', journalistPercent: 60, platformPercent: 40 },
    ],
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

function makeSeedCampaigns(): { campaigns: AdCampaign[]; wallets: AdvertiserWallet[] } {
  const now = new Date();
  const start = new Date(now.getTime() - 2 * 24 * 3600_000).toISOString();
  const end = new Date(now.getTime() + 28 * 24 * 3600_000).toISOString();
  const today = todayIsoDate();

  const wallets: AdvertiserWallet[] = [
    {
      advertiserId: 'adv-kora-exchange',
      advertiserEmail: 'partners@koraexchange.example',
      advertiserName: 'Kora Digital Exchange',
      openingBalanceKsh: 0,
      totalDepositsKsh: 40000,
      totalSpentKsh: 3640,
      totalRefundsKsh: 0,
      totalAdjustmentsKsh: 0,
      currentBalanceKsh: 36360,
      updatedAt: now.toISOString(),
    },
    {
      advertiserId: 'adv-meridian-fx',
      advertiserEmail: 'media@meridianfx.example',
      advertiserName: 'Meridian Markets',
      openingBalanceKsh: 0,
      totalDepositsKsh: 30000,
      totalSpentKsh: 2280,
      totalRefundsKsh: 0,
      totalAdjustmentsKsh: 0,
      currentBalanceKsh: 27720,
      updatedAt: now.toISOString(),
    },
    {
      advertiserId: 'adv-helix-cloud',
      advertiserEmail: 'growth@helixcompute.example',
      advertiserName: 'Helix AI Compute',
      openingBalanceKsh: 0,
      totalDepositsKsh: 25000,
      totalSpentKsh: 1840,
      totalRefundsKsh: 0,
      totalAdjustmentsKsh: 0,
      currentBalanceKsh: 23160,
      updatedAt: now.toISOString(),
    },
    {
      advertiserId: 'adv-savanna-capital',
      advertiserEmail: 'ads@savannacapital.example',
      advertiserName: 'Savanna Treasury',
      openingBalanceKsh: 0,
      totalDepositsKsh: 20000,
      totalSpentKsh: 1120,
      totalRefundsKsh: 0,
      totalAdjustmentsKsh: 0,
      currentBalanceKsh: 18880,
      updatedAt: now.toISOString(),
    },
  ];

  const campaigns: AdCampaign[] = [
    {
      id: 'cmp-kora-btc',
      advertiserId: 'adv-kora-exchange',
      advertiserName: 'Kora Digital Exchange',
      advertiserEmail: 'partners@koraexchange.example',
      name: 'Pan-African Settlement Desk',
      format: 'native',
      headline: 'Instant institutional Bitcoin & stablecoin settlement across 14 African corridors',
      bodyCopy: 'Regulated treasury rails with automated reconciliation, low FX spreads, and 24/7 liquidity desks for finance teams.',
      mediaUrl: '',
      destinationUrl: 'https://example.com/kora-settlement',
      ctaLabel: 'Open Treasury Brief',
      targetCategories: ['Crypto', 'Cryptocurrency', 'Blockchain', 'DeFi', 'Web3', 'Digital Economy', 'Finance'],
      startDate: start,
      endDate: end,
      dailySpendLimitKsh: 2000,
      totalBudgetKsh: 20000,
      purchasedImpressions: 100000,
      impressions: 18200,
      clicks: 492,
      spentKsh: 3640,
      dailySpentKsh: 120,
      dailySpendDate: today,
      status: 'active',
      accentTone: 'ink',
      createdAt: start,
      updatedAt: now.toISOString(),
    },
    {
      id: 'cmp-meridian-fx',
      advertiserId: 'adv-meridian-fx',
      advertiserName: 'Meridian Markets',
      advertiserEmail: 'media@meridianfx.example',
      name: 'Multi-Currency Forex Terminal',
      format: 'banner',
      headline: 'Deep FX & sovereign yield liquidity for regional desks',
      bodyCopy: 'Monitor USD, EUR, KES, NGN, and ZAR forward curves with live risk controls and automated hedging templates.',
      mediaUrl: '',
      destinationUrl: 'https://example.com/meridian-fx',
      ctaLabel: 'Request Desk Access',
      targetCategories: ['Forex', 'Stocks', 'Finance', 'Economy', 'Banking'],
      startDate: start,
      endDate: end,
      dailySpendLimitKsh: 1500,
      totalBudgetKsh: 16000,
      purchasedImpressions: 80000,
      impressions: 11400,
      clicks: 248,
      spentKsh: 2280,
      dailySpentKsh: 90,
      dailySpendDate: today,
      status: 'active',
      accentTone: 'lapis',
      createdAt: start,
      updatedAt: now.toISOString(),
    },
    {
      id: 'cmp-helix-ai',
      advertiserId: 'adv-helix-cloud',
      advertiserName: 'Helix AI Compute',
      advertiserEmail: 'growth@helixcompute.example',
      name: 'Enterprise Inference Cloud',
      format: 'responsive',
      headline: 'Private GPU clusters built for regulated AI workloads',
      bodyCopy: 'Deploy low-latency models with regional data residency, SOC-2 audit trails, and predictable per-token billing.',
      mediaUrl: '',
      destinationUrl: 'https://example.com/helix-compute',
      ctaLabel: 'Explore Benchmarks',
      targetCategories: ['Artificial Intelligence', 'AI', 'Technology', 'Startups', 'Science', 'Healthcare'],
      startDate: start,
      endDate: end,
      dailySpendLimitKsh: 1200,
      totalBudgetKsh: 14000,
      purchasedImpressions: 70000,
      impressions: 9200,
      clicks: 294,
      spentKsh: 1840,
      dailySpentKsh: 64,
      dailySpendDate: today,
      status: 'active',
      accentTone: 'crimson',
      createdAt: start,
      updatedAt: now.toISOString(),
    },
    {
      id: 'cmp-savanna-biz',
      advertiserId: 'adv-savanna-capital',
      advertiserName: 'Savanna Treasury',
      advertiserEmail: 'ads@savannacapital.example',
      name: 'Energy & Infrastructure Debt Fund',
      format: 'sponsored_article',
      headline: 'How commercial solar & grid storage are reshaping industrial credit',
      bodyCopy: 'Read the quarterly briefing on blended finance structures backing clean power expansion across emerging markets.',
      mediaUrl: '',
      destinationUrl: 'https://example.com/savanna-briefing',
      ctaLabel: 'Read Sponsored Brief',
      targetCategories: ['Business', 'Energy', 'Economy', 'Real Estate', 'Startups'],
      startDate: start,
      endDate: end,
      dailySpendLimitKsh: 1000,
      totalBudgetKsh: 10000,
      purchasedImpressions: 50000,
      impressions: 5600,
      clicks: 162,
      spentKsh: 1120,
      dailySpentKsh: 48,
      dailySpendDate: today,
      status: 'active',
      accentTone: 'emerald',
      createdAt: start,
      updatedAt: now.toISOString(),
    },
  ];

  return { campaigns, wallets };
}

function makeDefaultState(): AdsStoreState {
  const { campaigns, wallets } = makeSeedCampaigns();
  const now = new Date();
  const dailyBuckets: DailyRevenueBucket[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 3600_000).toISOString().slice(0, 10);
    const imps = 4500 + (6 - i) * 720;
    const gross = round2((imps / 1000) * CPM_RATE_KSH);
    dailyBuckets.push({
      date: d,
      impressions: imps,
      clicks: Math.round(imps * 0.026),
      grossRevenueKsh: gross,
      journalistShareKsh: round2(gross * JOURNALIST_SHARE_RATIO),
      platformShareKsh: round2(gross * PLATFORM_SHARE_RATIO),
    });
  }

  const totalGross = round2(campaigns.reduce((s, c) => s + c.spentKsh, 0));

  const ledger: WalletLedgerEntry[] = wallets.map((w, idx) => ({
    id: `led-seed-dep-${idx + 1}`,
    accountType: 'advertiser',
    accountId: w.advertiserId,
    accountEmail: w.advertiserEmail,
    type: 'Deposit',
    amountKsh: w.totalDepositsKsh,
    previousBalanceKsh: 0,
    newBalanceKsh: w.totalDepositsKsh,
    referenceId: `FL-SEED-${idx + 1}`,
    reason: 'Initial campaign wallet funding via FloatLink',
    actor: 'system',
    status: 'completed',
    createdAt: new Date(now.getTime() - (7 - idx) * 24 * 3600_000).toISOString(),
  }));

  return {
    campaigns,
    advertiserWallets: wallets,
    journalistWallets: [],
    articleEarnings: [],
    ledger,
    depositRequests: [],
    withdrawalRequests: [],
    notifications: [
      {
        id: `ntf-seed-${now.getTime()}`,
        recipientScope: 'admin',
        recipientId: 'admin',
        title: 'Advertising ecosystem active',
        message: `CPM billing active at KSh${CPM_RATE_KSH}/1,000 impressions with 60% journalist / 40% platform revenue share. FloatLink deposits route to ${FLOATLINK_DEPOSIT_EMAIL}.`,
        kind: 'info',
        read: false,
        createdAt: now.toISOString(),
      },
    ],
    platformBalanceKsh: round2(totalGross * PLATFORM_SHARE_RATIO),
    dailyBuckets,
    processedEvents: [],
    lowBalanceAlerted: {},
    revenueConfig: makeDefaultRevenueConfig(),
    articlePolicies: {},
    advertiserStatuses: {},
  };
}

function loadAdsStore(): AdsStoreState {
  try {
    if (fs.existsSync(ADS_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADS_STORE_FILE, 'utf8')) as Partial<AdsStoreState>;
      if (parsed && Array.isArray(parsed.campaigns) && Array.isArray(parsed.advertiserWallets)) {
        return {
          ...(parsed as AdsStoreState),
          revenueConfig: parsed.revenueConfig || makeDefaultRevenueConfig(),
          articlePolicies: parsed.articlePolicies || {},
          advertiserStatuses: parsed.advertiserStatuses || {},
        };
      }
    }
  } catch {
    // Re-seed below if store file is missing or unreadable
  }
  const initial = makeDefaultState();
  saveAdsStore(initial);
  return initial;
}

function saveAdsStore(state: AdsStoreState): void {
  fs.mkdirSync(ADS_STORE_DIR, { recursive: true });
  const tmpFile = `${ADS_STORE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, ADS_STORE_FILE);
}

export const adsStore: AdsStoreState = loadAdsStore();

// In-process serialized mutex protecting atomic balance & ledger mutations
let mutationChain: Promise<unknown> = Promise.resolve();
export function withAdsLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const next = mutationChain.then(fn, fn);
  mutationChain = next.catch(() => {});
  return next;
}

// Frequency cap map: `${visitorKey}:${campaignId}` -> timestamps[]
const freqCapMap = new Map<string, number[]>();
// AI matcher cache: `${articleSlug}|${activeIdsKey}` -> { campaignId, reason, score, expiresAt }
const aiMatchCache = new Map<
  string,
  { campaignId: string; reason: string; score: number; expiresAt: number }
>();

function pruneProcessedEvents() {
  if (adsStore.processedEvents.length > 5000) {
    adsStore.processedEvents = adsStore.processedEvents.slice(-3000);
  }
}

export function pushNotification(input: {
  recipientScope: AppNotification['recipientScope'];
  recipientId: string;
  title: string;
  message: string;
  kind?: AppNotification['kind'];
}): AppNotification {
  const notif: AppNotification = {
    id: `ntf-${crypto.randomUUID().slice(0, 10)}`,
    recipientScope: input.recipientScope,
    recipientId: input.recipientId,
    title: input.title,
    message: input.message,
    kind: input.kind || 'info',
    read: false,
    createdAt: new Date().toISOString(),
  };
  adsStore.notifications.unshift(notif);
  if (adsStore.notifications.length > 500) {
    adsStore.notifications = adsStore.notifications.slice(0, 500);
  }
  return notif;
}

export function appendLedgerEntry(entry: Omit<WalletLedgerEntry, 'id' | 'createdAt'>): WalletLedgerEntry {
  const record: WalletLedgerEntry = {
    ...entry,
    id: `led-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
    createdAt: new Date().toISOString(),
  };
  adsStore.ledger.unshift(record);
  if (adsStore.ledger.length > 4000) {
    adsStore.ledger = adsStore.ledger.slice(0, 4000);
  }
  return record;
}

export function getOrCreateAdvertiserWallet(
  advertiserId: string,
  advertiserEmail: string,
  advertiserName: string
): AdvertiserWallet {
  let wallet = adsStore.advertiserWallets.find((w) => w.advertiserId === advertiserId);
  if (!wallet) {
    wallet = {
      advertiserId,
      advertiserEmail,
      advertiserName,
      openingBalanceKsh: 0,
      totalDepositsKsh: 0,
      totalSpentKsh: 0,
      totalRefundsKsh: 0,
      totalAdjustmentsKsh: 0,
      currentBalanceKsh: 0,
      updatedAt: new Date().toISOString(),
    };
    adsStore.advertiserWallets.push(wallet);
  }
  return wallet;
}

export function getOrCreateJournalistWallet(
  journalistId: string,
  journalistEmail: string,
  journalistName: string
): JournalistWallet {
  let wallet = adsStore.journalistWallets.find((w) => w.journalistId === journalistId);
  if (!wallet) {
    wallet = {
      journalistId,
      journalistEmail,
      journalistName,
      totalEarningsKsh: 0,
      availableBalanceKsh: 0,
      pendingWithdrawalsKsh: 0,
      paidWithdrawalsKsh: 0,
      totalImpressions: 0,
      updatedAt: new Date().toISOString(),
    };
    adsStore.journalistWallets.push(wallet);
  }
  return wallet;
}

// Recompute wallet integrity check
export function verifyAdvertiserBalanceInvariant(w: AdvertiserWallet): number {
  return round4(
    w.openingBalanceKsh +
      w.totalDepositsKsh +
      w.totalRefundsKsh +
      w.totalAdjustmentsKsh -
      w.totalSpentKsh
  );
}

// ---------------------------------------------------------------------------
// Signed Impression Token (Prevents client spoofing / fake billing)
// ---------------------------------------------------------------------------

export interface ImpressionTokenPayload {
  campaignId: string;
  articleSlug: string;
  articleTitle: string;
  articleCategory?: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  monetized: boolean;
  placement: AdPlacement;
  nonce: string;
  exp: number;
}

export function getRevenueSplitForCategory(category: string): {
  journalistRatio: number;
  platformRatio: number;
  journalistPercent: number;
  platformPercent: number;
  ruleLabel: string;
} {
  const cfg = adsStore.revenueConfig || makeDefaultRevenueConfig();
  const catLower = (category || '').trim().toLowerCase();
  const matched = cfg.categoryRules.find(
    (r) =>
      r.category.toLowerCase() === catLower ||
      (catLower && catLower.includes(r.category.toLowerCase())) ||
      (catLower && r.category.toLowerCase().includes(catLower))
  );
  if (matched) {
    return {
      journalistRatio: matched.journalistPercent / 100,
      platformRatio: matched.platformPercent / 100,
      journalistPercent: matched.journalistPercent,
      platformPercent: matched.platformPercent,
      ruleLabel: `${matched.category} rule (${matched.journalistPercent}/${matched.platformPercent})`,
    };
  }
  return {
    journalistRatio: cfg.defaultJournalistPercent / 100,
    platformRatio: cfg.defaultPlatformPercent / 100,
    journalistPercent: cfg.defaultJournalistPercent,
    platformPercent: cfg.defaultPlatformPercent,
    ruleLabel: `default (${cfg.defaultJournalistPercent}/${cfg.defaultPlatformPercent})`,
  };
}

export function isArticleAdEligible(slug: string, defaultEnabled: boolean): {
  allowed: boolean;
  reason?: string;
  policy?: ArticleAdPolicy;
} {
  if (!slug) return { allowed: true };
  const policy = adsStore.articlePolicies[slug];
  if (policy) {
    if (policy.adminAdsBlocked) {
      return { allowed: false, reason: 'admin_disabled', policy };
    }
    if (!policy.advertisementEnabled) {
      return { allowed: false, reason: 'journalist_disabled', policy };
    }
    return { allowed: true, policy };
  }
  return { allowed: defaultEnabled };
}

export function upsertArticlePolicy(input: {
  articleId: string;
  articleSlug: string;
  articleTitle: string;
  advertisementCategory: string;
  advertisementEnabled?: boolean;
  adminAdsBlocked?: boolean;
  adminAdsBlockReason?: string;
  authorId: string;
  authorName: string;
  views?: number;
  readingTimeMinutes?: number;
  publishedAt?: string;
}): Promise<ArticleAdPolicy> {
  return withAdsLock(() => {
    const existing = adsStore.articlePolicies[input.articleSlug];
    const now = new Date().toISOString();
    const policy: ArticleAdPolicy = {
      articleId: input.articleId || existing?.articleId || input.articleSlug,
      articleSlug: input.articleSlug,
      articleTitle: input.articleTitle || existing?.articleTitle || input.articleSlug,
      advertisementCategory:
        input.advertisementCategory || existing?.advertisementCategory || 'Business',
      advertisementEnabled:
        typeof input.advertisementEnabled === 'boolean'
          ? input.advertisementEnabled
          : (existing?.advertisementEnabled ?? true),
      adminAdsBlocked:
        typeof input.adminAdsBlocked === 'boolean'
          ? input.adminAdsBlocked
          : (existing?.adminAdsBlocked ?? false),
      adminAdsBlockReason:
        input.adminAdsBlockReason !== undefined
          ? input.adminAdsBlockReason
          : existing?.adminAdsBlockReason,
      authorId: input.authorId || existing?.authorId || '',
      authorName: input.authorName || existing?.authorName || 'Chronicle Journalist',
      views: input.views ?? existing?.views ?? 0,
      readingTimeMinutes: input.readingTimeMinutes ?? existing?.readingTimeMinutes ?? 4,
      publishedAt: input.publishedAt || existing?.publishedAt,
      updatedAt: now,
    };
    adsStore.articlePolicies[input.articleSlug] = policy;
    saveAdsStore(adsStore);
    return policy;
  });
}

export function updateRevenueConfig(input: {
  defaultJournalistPercent: number;
  categoryRules: CategoryRevenueRule[];
  adminEmail: string;
}): Promise<RevenueShareConfig> {
  return withAdsLock(() => {
    const jp = Math.max(0, Math.min(100, Math.round(input.defaultJournalistPercent)));
    const cleanedRules: CategoryRevenueRule[] = input.categoryRules
      .filter((r) => r.category.trim().length >= 2)
      .map((r) => {
        const j = Math.max(0, Math.min(100, Math.round(r.journalistPercent)));
        return {
          category: r.category.trim().slice(0, 60),
          journalistPercent: j,
          platformPercent: 100 - j,
        };
      });
    adsStore.revenueConfig = {
      defaultJournalistPercent: jp,
      defaultPlatformPercent: 100 - jp,
      categoryRules: cleanedRules,
      updatedAt: new Date().toISOString(),
      updatedBy: input.adminEmail,
    };
    saveAdsStore(adsStore);
    return adsStore.revenueConfig;
  });
}

export function signImpressionToken(payload: ImpressionTokenPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyImpressionToken(token: string): ImpressionTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as ImpressionTokenPayload;
    if (!parsed.campaignId || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Automation Sweep: Expiry, Daily Reset, Low Wallet Alerts
// ---------------------------------------------------------------------------

export function runAdAutomationSweep(): { expiredCount: number; pausedCount: number } {
  const nowMs = Date.now();
  const today = todayIsoDate();
  let expiredCount = 0;
  let pausedCount = 0;
  let dirty = false;

  for (const camp of adsStore.campaigns) {
    if (camp.dailySpendDate !== today) {
      camp.dailySpendDate = today;
      camp.dailySpentKsh = 0;
      dirty = true;
    }

    if (camp.status === 'active') {
      let expireReason: ExpirationReason | null = null;
      if (camp.impressions >= camp.purchasedImpressions) {
        expireReason = 'impression_limit_reached';
      } else if (nowMs >= Date.parse(camp.endDate)) {
        expireReason = 'end_date_reached';
      }

      if (expireReason) {
        camp.status = 'expired';
        camp.expirationReason = expireReason;
        camp.expiredAt = new Date().toISOString();
        camp.updatedAt = camp.expiredAt;
        expiredCount += 1;
        dirty = true;

        pushNotification({
          recipientScope: 'advertiser',
          recipientId: camp.advertiserId,
          title: `Campaign expired: ${camp.name}`,
          message:
            expireReason === 'impression_limit_reached'
              ? `Reached all ${camp.purchasedImpressions.toLocaleString()} purchased impressions. Total billed: KSh${round2(camp.spentKsh)}.`
              : `Reached end date with ${camp.impressions.toLocaleString()} impressions delivered. You were billed KSh${round2(camp.spentKsh)}; unused funds remain in your wallet.`,
          kind: 'warning',
        });

        pushNotification({
          recipientScope: 'admin',
          recipientId: 'admin',
          title: `Campaign completed: ${camp.name}`,
          message: `${camp.advertiserName} finished with ${camp.impressions.toLocaleString()} impressions (${expireReason.replace(/_/g, ' ')}).`,
          kind: 'info',
        });
        continue;
      }

      const wallet = adsStore.advertiserWallets.find((w) => w.advertiserId === camp.advertiserId);
      if (!wallet || wallet.currentBalanceKsh < COST_PER_IMPRESSION_KSH) {
        camp.status = 'paused';
        camp.expirationReason = 'budget_exhausted';
        camp.updatedAt = new Date().toISOString();
        pausedCount += 1;
        dirty = true;

        pushNotification({
          recipientScope: 'advertiser',
          recipientId: camp.advertiserId,
          title: `Campaign paused: low wallet balance`,
          message: `${camp.name} paused because your wallet balance reached KSh${round2(wallet?.currentBalanceKsh || 0)}. Top up via FloatLink (${FLOATLINK_DEPOSIT_EMAIL}) to resume.`,
          kind: 'alert',
        });
      }
    }
  }

  for (const w of adsStore.advertiserWallets) {
    if (w.currentBalanceKsh < LOW_WALLET_THRESHOLD_KSH && w.totalDepositsKsh > 0) {
      if (adsStore.lowBalanceAlerted[w.advertiserId] !== today) {
        adsStore.lowBalanceAlerted[w.advertiserId] = today;
        dirty = true;
        pushNotification({
          recipientScope: 'advertiser',
          recipientId: w.advertiserId,
          title: 'Low advertiser wallet balance',
          message: `Your wallet balance is KSh${round2(w.currentBalanceKsh)}. Fund your account via FloatLink (${FLOATLINK_DEPOSIT_EMAIL}) to prevent campaign interruptions.`,
          kind: 'warning',
        });
      }
    }
  }

  if (dirty) {
    saveAdsStore(adsStore);
  }
  return { expiredCount, pausedCount };
}

// ---------------------------------------------------------------------------
// Contextual & Gemini AI Advertisement Matching
// ---------------------------------------------------------------------------

const SYNONYM_MAP: Record<string, string[]> = {
  crypto: ['bitcoin', 'btc', 'ethereum', 'stablecoin', 'cryptocurrency', 'blockchain', 'defi', 'web3', 'wallet', 'token'],
  cryptocurrency: ['bitcoin', 'btc', 'ethereum', 'stablecoin', 'crypto', 'blockchain', 'defi', 'web3'],
  forex: ['fx', 'currency', 'dollar', 'central bank', 'exchange rate', 'cbdc', 'macro', 'finance', 'banking'],
  ai: ['artificial intelligence', 'llm', 'machine learning', 'gpu', 'model', 'agent', 'governance', 'chip', 'compute'],
  'artificial intelligence': ['ai', 'llm', 'model', 'compute', 'chip', 'automation'],
  business: ['enterprise', 'corporate', 'startup', 'investment', 'revenue', 'trade', 'rail', 'market', 'economy'],
  energy: ['battery', 'solar', 'grid', 'solid-state', 'power', 'ev', 'renewable', 'climate'],
  healthcare: ['biotech', 'diagnostic', 'medical', 'clinical', 'health', 'hospital'],
  finance: ['bank', 'fintech', 'payment', 'capital', 'credit', 'yield', 'treasury', 'cbdc', 'stocks'],
};

function scoreCampaignContext(
  campaign: AdCampaign,
  context: { category: string; title: string; keywords: string[] }
): { score: number; reason: string } {
  const catLower = context.category.toLowerCase();
  const titleLower = context.title.toLowerCase();
  const kwLower = context.keywords.map((k) => k.toLowerCase());
  const haystack = `${catLower} ${titleLower} ${kwLower.join(' ')}`;

  let score = 0;
  const matchedTerms: string[] = [];

  for (const target of campaign.targetCategories) {
    const tLow = target.toLowerCase();
    if (catLower && (catLower === tLow || catLower.includes(tLow) || tLow.includes(catLower))) {
      score += 45;
      matchedTerms.push(target);
    } else if (titleLower.includes(tLow) || kwLower.some((k) => k.includes(tLow) || tLow.includes(k))) {
      score += 24;
      matchedTerms.push(target);
    } else {
      const syns = SYNONYM_MAP[tLow] || [];
      for (const syn of syns) {
        if (haystack.includes(syn)) {
          score += 12;
          if (!matchedTerms.includes(target)) matchedTerms.push(target);
          break;
        }
      }
    }
  }

  // Score advertiser-selected topics & custom targeting keywords
  for (const topic of campaign.targetTopics || []) {
    const topLow = topic.toLowerCase().trim();
    if (topLow && haystack.includes(topLow)) {
      score += 18;
      matchedTerms.push(topic);
    }
  }
  for (const kw of campaign.targetKeywords || []) {
    const kLow = kw.toLowerCase().trim();
    if (kLow && haystack.includes(kLow)) {
      score += 15;
      matchedTerms.push(kw);
    }
  }

  // Slight boost to balance delivery across active campaigns with remaining impressions
  const remainingRatio = Math.max(
    0,
    (campaign.purchasedImpressions - campaign.impressions) / Math.max(1, campaign.purchasedImpressions)
  );
  score += Math.round(remainingRatio * 10);

  const uniqueTerms = Array.from(new Set(matchedTerms)).slice(0, 3);
  const reason =
    uniqueTerms.length > 0
      ? `Matched ${uniqueTerms.join(', ')}`
      : 'General broadsheet rotation';

  return { score, reason };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function tryGeminiContextualMatch(
  eligible: AdCampaign[],
  context: { articleSlug: string; category: string; title: string; keywords: string[] }
): Promise<{ campaignId: string; reason: string; score: number } | null> {
  if (!context.title || eligible.length < 2) return null;
  const cacheKey = `${context.articleSlug || context.title.slice(0, 40)}|${eligible
    .map((c) => c.id)
    .sort()
    .join(',')}`;
  const cached = aiMatchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    if (eligible.some((c) => c.id === cached.campaignId)) {
      return { campaignId: cached.campaignId, reason: cached.reason, score: cached.score };
    }
  }

  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const candidatesText = eligible
      .map(
        (c) =>
          `- id: "${c.id}", name: "${c.name}", categories: [${c.targetCategories.join(
            ', '
          )}], headline: "${c.headline}"`
      )
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      input: `Select the SINGLE most contextually relevant advertisement for this news article.
Article Category: ${context.category}
Article Title: ${context.title}
Keywords: ${context.keywords.join(', ')}

Available Ads:
${candidatesText}

Return ONLY valid JSON: {"campaignId":"<id>","reason":"<short 4-8 word reason>","score":<1-100>}`,
      response_format: {
        type: 'object',
        properties: {
          campaignId: { type: 'string' },
          reason: { type: 'string' },
          score: { type: 'number' },
        },
        required: ['campaignId', 'reason', 'score'],
      },
    });

    let rawText = '';
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text' && 'text' in block && typeof block.text === 'string') {
            rawText += block.text;
          }
        }
      }
    }
    const fenced = rawText.trim().match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : rawText).trim();
    if (!candidate) return null;
    const parsed = JSON.parse(candidate) as {
      campaignId?: string;
      reason?: string;
      score?: number;
    };
    if (!parsed.campaignId || !eligible.some((c) => c.id === parsed.campaignId)) return null;
    const result = {
      campaignId: parsed.campaignId,
      reason: String(parsed.reason || 'AI contextual relevance').slice(0, 80),
      score: Math.max(1, Math.min(100, Number(parsed.score || 80))),
      expiresAt: Date.now() + 10 * 60 * 1000,
    };
    aiMatchCache.set(cacheKey, result);
    return { campaignId: result.campaignId, reason: result.reason, score: result.score };
  } catch {
    return null;
  }
}

export async function selectAdForPlacement(params: {
  placement: AdPlacement;
  category: string;
  articleSlug: string;
  articleTitle: string;
  keywords: string[];
  authorId: string;
  authorName: string;
  authorEmail: string;
  monetized: boolean;
  excludeCampaignIds?: string[];
  useAi?: boolean;
}): Promise<ServedAd | null> {
  runAdAutomationSweep();
  const nowMs = Date.now();
  const excluded = new Set(params.excludeCampaignIds || []);

  // Enforce strict article monetization & admin moderation rules before matching
  if (params.articleSlug) {
    const eligibility = isArticleAdEligible(params.articleSlug, params.monetized);
    if (!eligibility.allowed) {
      return null;
    }
  }

  const effectiveCategory =
    (params.articleSlug && adsStore.articlePolicies[params.articleSlug]?.advertisementCategory) ||
    params.category;

  const eligible = adsStore.campaigns.filter((c) => {
    if (c.status !== 'active') return false;
    if (adsStore.advertiserStatuses[c.advertiserId] === 'suspended') return false;
    if (excluded.has(c.id)) return false;
    if (nowMs < Date.parse(c.startDate) || nowMs >= Date.parse(c.endDate)) return false;
    if (c.impressions >= c.purchasedImpressions) return false;
    if (c.dailySpendLimitKsh && c.dailySpentKsh + COST_PER_IMPRESSION_KSH > c.dailySpendLimitKsh) {
      return false;
    }
    const wallet = adsStore.advertiserWallets.find((w) => w.advertiserId === c.advertiserId);
    if (!wallet || wallet.currentBalanceKsh < COST_PER_IMPRESSION_KSH) return false;
    return true;
  });

  if (eligible.length === 0) return null;

  let chosen: AdCampaign | undefined;
  let matchReason = 'General broadsheet rotation';
  let matchScore = 50;
  let matchedBy: 'ai' | 'contextual' = 'contextual';

  if (params.useAi && eligible.length >= 2) {
    const aiPick = await tryGeminiContextualMatch(eligible, {
      articleSlug: params.articleSlug,
      category: effectiveCategory,
      title: params.articleTitle,
      keywords: params.keywords,
    });
    if (aiPick) {
      chosen = eligible.find((c) => c.id === aiPick.campaignId);
      matchReason = aiPick.reason;
      matchScore = aiPick.score;
      matchedBy = 'ai';
    }
  }

  if (!chosen) {
    const ranked = eligible
      .map((campaign) => ({
        campaign,
        ...scoreCampaignContext(campaign, {
          category: effectiveCategory,
          title: params.articleTitle,
          keywords: params.keywords,
        }),
      }))
      .sort((a, b) => b.score - a.score);

    // Slight rotation across top two closely matched ads
    const pickPool =
      ranked.length > 1 && Math.abs(ranked[0].score - ranked[1].score) <= 12
        ? [ranked[0], ranked[1]]
        : [ranked[0]];
    const picked = pickPool[Math.floor(Math.random() * pickPool.length)];
    chosen = picked.campaign;
    matchReason = picked.reason;
    matchScore = Math.min(100, Math.max(30, picked.score + 30));
  }

  const token = signImpressionToken({
    campaignId: chosen.id,
    articleSlug: params.articleSlug,
    articleTitle: params.articleTitle.slice(0, 180),
    articleCategory: effectiveCategory.slice(0, 60),
    authorId: params.authorId,
    authorName: params.authorName.slice(0, 100),
    authorEmail: params.authorEmail.slice(0, 160),
    monetized: params.monetized,
    placement: params.placement,
    nonce: crypto.randomUUID(),
    exp: Date.now() + 20 * 60 * 1000,
  });

  return {
    id: chosen.id,
    name: chosen.name,
    format: chosen.format,
    headline: chosen.headline,
    bodyCopy: chosen.bodyCopy,
    mediaUrl: chosen.mediaUrl,
    destinationUrl: chosen.destinationUrl,
    ctaLabel: chosen.ctaLabel,
    targetCategories: chosen.targetCategories,
    accentTone: chosen.accentTone,
    advertiserName: chosen.advertiserName,
    impressionToken: token,
    matchReason,
    matchScore,
    matchedBy,
  };
}

// ---------------------------------------------------------------------------
// Verified Impression & Click Recording + CPM Billing + 60/40 Split
// ---------------------------------------------------------------------------

export function recordVerifiedImpression(input: {
  impressionToken: string;
  eventId: string;
  visitorKey: string;
  userAgent: string;
}): Promise<{
  billed: boolean;
  reason: string;
  costKsh?: number;
  journalistShareKsh?: number;
  platformShareKsh?: number;
}> {
  return withAdsLock(() => {
    if (BOT_UA_PATTERN.test(input.userAgent || '')) {
      return { billed: false, reason: 'bot_traffic_excluded' };
    }

    const payload = verifyImpressionToken(input.impressionToken);
    if (!payload) {
      return { billed: false, reason: 'invalid_or_expired_token' };
    }

    const dedupeKey = `${payload.nonce}:${input.eventId || ''}`;
    if (adsStore.processedEvents.includes(dedupeKey)) {
      return { billed: false, reason: 'duplicate_event' };
    }

    // Frequency cap check per visitor + campaign
    const freqKey = `${input.visitorKey}:${payload.campaignId}`;
    const nowMs = Date.now();
    const recent = (freqCapMap.get(freqKey) || []).filter((ts) => nowMs - ts < FREQ_CAP_WINDOW_MS);
    if (recent.length >= FREQ_CAP_MAX_IMPRESSIONS) {
      return { billed: false, reason: 'frequency_cap_reached' };
    }

    runAdAutomationSweep();

    const camp = adsStore.campaigns.find((c) => c.id === payload.campaignId);
    if (!camp || camp.status !== 'active') {
      return { billed: false, reason: 'campaign_not_active' };
    }
    if (camp.impressions >= camp.purchasedImpressions) {
      camp.status = 'expired';
      camp.expirationReason = 'impression_limit_reached';
      camp.expiredAt = new Date().toISOString();
      saveAdsStore(adsStore);
      return { billed: false, reason: 'impression_limit_reached' };
    }
    if (nowMs >= Date.parse(camp.endDate)) {
      camp.status = 'expired';
      camp.expirationReason = 'end_date_reached';
      camp.expiredAt = new Date().toISOString();
      saveAdsStore(adsStore);
      return { billed: false, reason: 'end_date_reached' };
    }

    const wallet = adsStore.advertiserWallets.find((w) => w.advertiserId === camp.advertiserId);
    if (!wallet || wallet.currentBalanceKsh < COST_PER_IMPRESSION_KSH) {
      camp.status = 'paused';
      camp.expirationReason = 'budget_exhausted';
      saveAdsStore(adsStore);
      return { billed: false, reason: 'insufficient_wallet_balance' };
    }

    const today = todayIsoDate();
    if (camp.dailySpendDate !== today) {
      camp.dailySpendDate = today;
      camp.dailySpentKsh = 0;
    }
    if (camp.dailySpendLimitKsh && camp.dailySpentKsh + COST_PER_IMPRESSION_KSH > camp.dailySpendLimitKsh) {
      return { billed: false, reason: 'daily_spend_limit_reached' };
    }

    // Apply verified impression & exact CPM billing
    const cost = COST_PER_IMPRESSION_KSH; // KSh 0.20 per impression (KSh 200 CPM)
    const prevAdvBal = wallet.currentBalanceKsh;
    wallet.totalSpentKsh = round4(wallet.totalSpentKsh + cost);
    wallet.currentBalanceKsh = round4(prevAdvBal - cost);
    wallet.updatedAt = new Date().toISOString();

    camp.impressions += 1;
    camp.spentKsh = round4(camp.spentKsh + cost);
    camp.dailySpentKsh = round4(camp.dailySpentKsh + cost);
    camp.updatedAt = wallet.updatedAt;

    appendLedgerEntry({
      accountType: 'advertiser',
      accountId: wallet.advertiserId,
      accountEmail: wallet.advertiserEmail,
      type: 'Campaign charge',
      amountKsh: -cost,
      previousBalanceKsh: prevAdvBal,
      newBalanceKsh: wallet.currentBalanceKsh,
      campaignId: camp.id,
      articleSlug: payload.articleSlug || undefined,
      referenceId: payload.nonce.slice(0, 12),
      reason: `Verified impression billed at KSh${CPM_RATE_KSH} CPM (${camp.name})`,
      actor: 'system',
      status: 'completed',
    });

    // Dynamic configurable revenue share (default 60/40 or category-based rule)
    const eligibility = payload.articleSlug
      ? isArticleAdEligible(payload.articleSlug, payload.monetized)
      : { allowed: false };
    const creditJournalist = Boolean(
      eligibility.allowed && payload.monetized && payload.articleSlug && payload.authorId
    );
    const split = getRevenueSplitForCategory(payload.articleCategory || '');
    const journalistShare = creditJournalist ? round4(cost * split.journalistRatio) : 0;
    const platformShare = round4(cost - journalistShare);

    if (creditJournalist) {
      const jWallet = getOrCreateJournalistWallet(
        payload.authorId,
        payload.authorEmail || 'journalist@chronicle.ai',
        payload.authorName || 'Chronicle Journalist'
      );
      const prevJBal = jWallet.availableBalanceKsh;
      jWallet.totalEarningsKsh = round4(jWallet.totalEarningsKsh + journalistShare);
      jWallet.availableBalanceKsh = round4(prevJBal + journalistShare);
      jWallet.totalImpressions += 1;
      jWallet.updatedAt = wallet.updatedAt;

      let artEarn = adsStore.articleEarnings.find(
        (e) => e.articleSlug === payload.articleSlug
      );
      if (!artEarn) {
        artEarn = {
          articleSlug: payload.articleSlug,
          articleTitle: payload.articleTitle || payload.articleSlug,
          category: payload.articleCategory || 'Business',
          journalistId: payload.authorId,
          journalistEmail: payload.authorEmail,
          journalistName: payload.authorName,
          impressions: 0,
          clicks: 0,
          grossAdSpendKsh: 0,
          journalistRevenueKsh: 0,
          platformRevenueKsh: 0,
          lastUpdatedAt: wallet.updatedAt,
        };
        adsStore.articleEarnings.push(artEarn);
      }
      artEarn.category = payload.articleCategory || artEarn.category || 'Business';
      artEarn.impressions += 1;
      artEarn.grossAdSpendKsh = round4(artEarn.grossAdSpendKsh + cost);
      artEarn.journalistRevenueKsh = round4(artEarn.journalistRevenueKsh + journalistShare);
      artEarn.platformRevenueKsh = round4(artEarn.platformRevenueKsh + platformShare);
      artEarn.lastUpdatedAt = wallet.updatedAt;

      appendLedgerEntry({
        accountType: 'journalist',
        accountId: jWallet.journalistId,
        accountEmail: jWallet.journalistEmail,
        type: 'Journalist earning',
        amountKsh: journalistShare,
        previousBalanceKsh: prevJBal,
        newBalanceKsh: jWallet.availableBalanceKsh,
        campaignId: camp.id,
        articleSlug: payload.articleSlug,
        referenceId: payload.nonce.slice(0, 12),
        reason: `${split.journalistPercent}% revenue share (${split.ruleLabel}) on "${payload.articleTitle || payload.articleSlug}"`,
        actor: 'system',
        status: 'completed',
      });
    }

    const prevPlatformBal = adsStore.platformBalanceKsh;
    adsStore.platformBalanceKsh = round4(prevPlatformBal + platformShare);

    // Update daily revenue bucket
    let bucket = adsStore.dailyBuckets.find((b) => b.date === today);
    if (!bucket) {
      bucket = {
        date: today,
        impressions: 0,
        clicks: 0,
        grossRevenueKsh: 0,
        journalistShareKsh: 0,
        platformShareKsh: 0,
      };
      adsStore.dailyBuckets.push(bucket);
      if (adsStore.dailyBuckets.length > 365) {
        adsStore.dailyBuckets = adsStore.dailyBuckets.slice(-365);
      }
    }
    bucket.impressions += 1;
    bucket.grossRevenueKsh = round4(bucket.grossRevenueKsh + cost);
    bucket.journalistShareKsh = round4(bucket.journalistShareKsh + journalistShare);
    bucket.platformShareKsh = round4(bucket.platformShareKsh + platformShare);

    // Check immediate post-delivery expiration / balance depletion
    if (camp.impressions >= camp.purchasedImpressions) {
      camp.status = 'expired';
      camp.expirationReason = 'impression_limit_reached';
      camp.expiredAt = new Date().toISOString();
      pushNotification({
        recipientScope: 'advertiser',
        recipientId: camp.advertiserId,
        title: `Campaign completed: ${camp.name}`,
        message: `Delivered all ${camp.purchasedImpressions.toLocaleString()} purchased impressions.`,
        kind: 'success',
      });
    } else if (wallet.currentBalanceKsh < COST_PER_IMPRESSION_KSH) {
      camp.status = 'paused';
      camp.expirationReason = 'budget_exhausted';
      pushNotification({
        recipientScope: 'advertiser',
        recipientId: camp.advertiserId,
        title: `Campaign paused: wallet balance reached zero`,
        message: `${camp.name} has paused automatically. Add funds via FloatLink (${FLOATLINK_DEPOSIT_EMAIL}).`,
        kind: 'alert',
      });
    }

    recent.push(nowMs);
    freqCapMap.set(freqKey, recent);
    adsStore.processedEvents.push(dedupeKey);
    pruneProcessedEvents();
    saveAdsStore(adsStore);

    return {
      billed: true,
      reason: 'verified',
      costKsh: cost,
      journalistShareKsh: journalistShare,
      platformShareKsh: platformShare,
    };
  });
}

export function recordVerifiedClick(input: {
  impressionToken: string;
  userAgent: string;
}): Promise<{ recorded: boolean; destinationUrl?: string }> {
  return withAdsLock(() => {
    if (BOT_UA_PATTERN.test(input.userAgent || '')) {
      return { recorded: false };
    }
    const payload = verifyImpressionToken(input.impressionToken);
    if (!payload) return { recorded: false };
    const camp = adsStore.campaigns.find((c) => c.id === payload.campaignId);
    if (!camp) return { recorded: false };

    camp.clicks += 1;
    camp.updatedAt = new Date().toISOString();
    if (payload.articleSlug) {
      const artEarn = adsStore.articleEarnings.find((e) => e.articleSlug === payload.articleSlug);
      if (artEarn) {
        artEarn.clicks = (artEarn.clicks || 0) + 1;
        artEarn.lastUpdatedAt = camp.updatedAt;
      }
    }
    const today = todayIsoDate();
    const bucket = adsStore.dailyBuckets.find((b) => b.date === today);
    if (bucket) bucket.clicks += 1;
    saveAdsStore(adsStore);

    return { recorded: true, destinationUrl: camp.destinationUrl };
  });
}

// ---------------------------------------------------------------------------
// Advertiser Campaign & FloatLink Deposit Operations
// ---------------------------------------------------------------------------

export function createCampaign(input: {
  advertiserId: string;
  advertiserEmail: string;
  advertiserName: string;
  name: string;
  format: AdFormat;
  headline: string;
  bodyCopy: string;
  mediaUrl: string;
  destinationUrl: string;
  ctaLabel: string;
  targetCategories: string[];
  audienceType?: string;
  targetTopics?: string[];
  targetKeywords?: string[];
  geographicAudience?: string;
  startDate: string;
  endDate: string;
  dailySpendLimitKsh?: number;
  totalBudgetKsh: number;
  submitImmediately: boolean;
  accentTone?: AdCampaign['accentTone'];
}): Promise<AdCampaign> {
  return withAdsLock(() => {
    getOrCreateAdvertiserWallet(input.advertiserId, input.advertiserEmail, input.advertiserName);
    const purchasedImpressions = Math.max(
      1000,
      Math.floor((input.totalBudgetKsh / CPM_RATE_KSH) * 1000)
    );
    const now = new Date().toISOString();
    const campaign: AdCampaign = {
      id: `cmp-${crypto.randomUUID().slice(0, 8)}`,
      advertiserId: input.advertiserId,
      advertiserEmail: input.advertiserEmail,
      advertiserName: input.advertiserName,
      name: input.name,
      format: input.format,
      headline: input.headline,
      bodyCopy: input.bodyCopy,
      mediaUrl: input.mediaUrl,
      destinationUrl: input.destinationUrl,
      ctaLabel: input.ctaLabel,
      targetCategories: input.targetCategories,
      audienceType: input.audienceType || 'All Readers',
      targetTopics: input.targetTopics || [],
      targetKeywords: input.targetKeywords || [],
      geographicAudience: input.geographicAudience || 'Global',
      startDate: input.startDate,
      endDate: input.endDate,
      dailySpendLimitKsh: input.dailySpendLimitKsh,
      totalBudgetKsh: round2(input.totalBudgetKsh),
      purchasedImpressions,
      impressions: 0,
      clicks: 0,
      spentKsh: 0,
      dailySpentKsh: 0,
      dailySpendDate: todayIsoDate(),
      status: input.submitImmediately ? 'pending' : 'draft',
      accentTone: input.accentTone || 'ink',
      createdAt: now,
      updatedAt: now,
    };

    adsStore.campaigns.unshift(campaign);
    if (input.submitImmediately) {
      pushNotification({
        recipientScope: 'admin',
        recipientId: 'admin',
        title: `New campaign submitted: ${campaign.name}`,
        message: `${campaign.advertiserName} requested approval for a KSh${campaign.totalBudgetKsh.toLocaleString()} (${campaign.purchasedImpressions.toLocaleString()} impressions) campaign.`,
        kind: 'info',
      });
    }
    saveAdsStore(adsStore);
    return campaign;
  });
}

export function createDepositRequest(input: {
  advertiserId: string;
  advertiserEmail: string;
  advertiserName: string;
  amountKsh: number;
  payerReference: string;
  note?: string;
}): Promise<DepositRequest> {
  return withAdsLock(() => {
    getOrCreateAdvertiserWallet(input.advertiserId, input.advertiserEmail, input.advertiserName);
    const req: DepositRequest = {
      id: `dep-${crypto.randomUUID().slice(0, 8)}`,
      advertiserId: input.advertiserId,
      advertiserName: input.advertiserName,
      advertiserEmail: input.advertiserEmail,
      amountKsh: round2(input.amountKsh),
      method: 'floatlink',
      floatlinkEmail: FLOATLINK_DEPOSIT_EMAIL,
      payerReference: input.payerReference,
      note: input.note,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    adsStore.depositRequests.unshift(req);

    pushNotification({
      recipientScope: 'admin',
      recipientId: 'admin',
      title: `New FloatLink deposit request`,
      message: `${req.advertiserName} submitted KSh${req.amountKsh.toLocaleString()} (Ref: ${req.payerReference}) to ${FLOATLINK_DEPOSIT_EMAIL}.`,
      kind: 'alert',
    });

    saveAdsStore(adsStore);
    return req;
  });
}

export function reviewDepositRequest(input: {
  depositId: string;
  decision: 'approved' | 'rejected';
  adminEmail: string;
  reviewNote?: string;
}): Promise<{ deposit: DepositRequest; wallet?: AdvertiserWallet }> {
  return withAdsLock(() => {
    const dep = adsStore.depositRequests.find((d) => d.id === input.depositId);
    if (!dep) throw new Error('Deposit request not found.');
    if (dep.status !== 'pending') throw new Error('Deposit request has already been processed.');

    dep.status = input.decision;
    dep.reviewedBy = input.adminEmail;
    dep.reviewNote = input.reviewNote;
    dep.reviewedAt = new Date().toISOString();

    let wallet: AdvertiserWallet | undefined;
    if (input.decision === 'approved') {
      wallet = getOrCreateAdvertiserWallet(
        dep.advertiserId,
        dep.advertiserEmail,
        dep.advertiserName
      );
      const prevBal = wallet.currentBalanceKsh;
      wallet.totalDepositsKsh = round4(wallet.totalDepositsKsh + dep.amountKsh);
      wallet.currentBalanceKsh = round4(prevBal + dep.amountKsh);
      wallet.updatedAt = dep.reviewedAt;

      appendLedgerEntry({
        accountType: 'advertiser',
        accountId: wallet.advertiserId,
        accountEmail: wallet.advertiserEmail,
        type: 'Deposit',
        amountKsh: dep.amountKsh,
        previousBalanceKsh: prevBal,
        newBalanceKsh: wallet.currentBalanceKsh,
        referenceId: dep.payerReference,
        reason: `FloatLink deposit verified & approved (${dep.floatlinkEmail})`,
        actor: input.adminEmail,
        status: 'completed',
      });

      pushNotification({
        recipientScope: 'advertiser',
        recipientId: dep.advertiserId,
        title: 'Deposit approved',
        message: `KSh${dep.amountKsh.toLocaleString()} credited to your wallet. New balance: KSh${round2(wallet.currentBalanceKsh).toLocaleString()}.`,
        kind: 'success',
      });
    } else {
      appendLedgerEntry({
        accountType: 'advertiser',
        accountId: dep.advertiserId,
        accountEmail: dep.advertiserEmail,
        type: 'Deposit',
        amountKsh: dep.amountKsh,
        previousBalanceKsh:
          adsStore.advertiserWallets.find((w) => w.advertiserId === dep.advertiserId)
            ?.currentBalanceKsh || 0,
        newBalanceKsh:
          adsStore.advertiserWallets.find((w) => w.advertiserId === dep.advertiserId)
            ?.currentBalanceKsh || 0,
        referenceId: dep.payerReference,
        reason: `FloatLink deposit rejected: ${input.reviewNote || 'Payment not verified'}`,
        actor: input.adminEmail,
        status: 'rejected',
      });

      pushNotification({
        recipientScope: 'advertiser',
        recipientId: dep.advertiserId,
        title: 'Deposit rejected',
        message: `Your FloatLink deposit of KSh${dep.amountKsh.toLocaleString()} was rejected. ${input.reviewNote || ''}`.trim(),
        kind: 'alert',
      });
    }

    saveAdsStore(adsStore);
    return { deposit: dep, wallet };
  });
}

// ---------------------------------------------------------------------------
// Journalist Withdrawal Operations (M-Pesa & FloatLink)
// ---------------------------------------------------------------------------

export function createWithdrawalRequest(input: {
  journalistId: string;
  journalistEmail: string;
  journalistName: string;
  amountKsh: number;
  method: WithdrawalMethod;
  destination: string;
}): Promise<WithdrawalRequest> {
  return withAdsLock(() => {
    const wallet = getOrCreateJournalistWallet(
      input.journalistId,
      input.journalistEmail,
      input.journalistName
    );
    const amount = round2(input.amountKsh);
    if (amount < 100) throw new Error('Minimum withdrawal amount is KSh100.');
    if (wallet.availableBalanceKsh < amount) {
      throw new Error('Insufficient available earnings balance for this withdrawal.');
    }

    // Reserve pending amount atomically so journalist cannot double-withdraw
    const prevBal = wallet.availableBalanceKsh;
    wallet.availableBalanceKsh = round4(prevBal - amount);
    wallet.pendingWithdrawalsKsh = round4(wallet.pendingWithdrawalsKsh + amount);
    wallet.updatedAt = new Date().toISOString();

    const wReq: WithdrawalRequest = {
      id: `wdr-${crypto.randomUUID().slice(0, 8)}`,
      journalistId: input.journalistId,
      journalistName: input.journalistName,
      journalistEmail: input.journalistEmail,
      amountKsh: amount,
      method: input.method,
      destination: input.destination,
      status: 'pending',
      createdAt: wallet.updatedAt,
    };
    adsStore.withdrawalRequests.unshift(wReq);

    appendLedgerEntry({
      accountType: 'journalist',
      accountId: wallet.journalistId,
      accountEmail: wallet.journalistEmail,
      type: 'Withdrawal',
      amountKsh: -amount,
      previousBalanceKsh: prevBal,
      newBalanceKsh: wallet.availableBalanceKsh,
      referenceId: wReq.id,
      reason: `Withdrawal requested via ${input.method === 'mpesa' ? 'M-Pesa' : 'FloatLink'} (${input.destination})`,
      actor: input.journalistEmail,
      status: 'pending',
    });

    pushNotification({
      recipientScope: 'admin',
      recipientId: 'admin',
      title: 'New journalist withdrawal request',
      message: `${wReq.journalistName} requested KSh${amount.toLocaleString()} via ${wReq.method.toUpperCase()} (${wReq.destination}).`,
      kind: 'alert',
    });

    saveAdsStore(adsStore);
    return wReq;
  });
}

export function reviewWithdrawalRequest(input: {
  withdrawalId: string;
  decision: 'approved' | 'rejected';
  adminEmail: string;
  reviewNote?: string;
}): Promise<{ withdrawal: WithdrawalRequest; wallet: JournalistWallet }> {
  return withAdsLock(() => {
    const wReq = adsStore.withdrawalRequests.find((w) => w.id === input.withdrawalId);
    if (!wReq) throw new Error('Withdrawal request not found.');
    if (wReq.status !== 'pending') throw new Error('Withdrawal request already processed.');

    const wallet = getOrCreateJournalistWallet(
      wReq.journalistId,
      wReq.journalistEmail,
      wReq.journalistName
    );
    wReq.status = input.decision;
    wReq.reviewedBy = input.adminEmail;
    wReq.reviewNote = input.reviewNote;
    wReq.reviewedAt = new Date().toISOString();

    wallet.pendingWithdrawalsKsh = round4(Math.max(0, wallet.pendingWithdrawalsKsh - wReq.amountKsh));
    wallet.updatedAt = wReq.reviewedAt;

    if (input.decision === 'approved') {
      wallet.paidWithdrawalsKsh = round4(wallet.paidWithdrawalsKsh + wReq.amountKsh);
      appendLedgerEntry({
        accountType: 'journalist',
        accountId: wallet.journalistId,
        accountEmail: wallet.journalistEmail,
        type: 'Withdrawal',
        amountKsh: -wReq.amountKsh,
        previousBalanceKsh: wallet.availableBalanceKsh,
        newBalanceKsh: wallet.availableBalanceKsh,
        referenceId: wReq.id,
        reason: `Payout completed via ${wReq.method === 'mpesa' ? 'M-Pesa' : 'FloatLink'} (${wReq.destination})`,
        actor: input.adminEmail,
        status: 'completed',
      });
      pushNotification({
        recipientScope: 'journalist',
        recipientId: wallet.journalistId,
        title: 'Withdrawal paid',
        message: `Your KSh${wReq.amountKsh.toLocaleString()} payout via ${wReq.method.toUpperCase()} has been approved and processed.`,
        kind: 'success',
      });
    } else {
      const prevBal = wallet.availableBalanceKsh;
      wallet.availableBalanceKsh = round4(prevBal + wReq.amountKsh);
      appendLedgerEntry({
        accountType: 'journalist',
        accountId: wallet.journalistId,
        accountEmail: wallet.journalistEmail,
        type: 'Refund',
        amountKsh: wReq.amountKsh,
        previousBalanceKsh: prevBal,
        newBalanceKsh: wallet.availableBalanceKsh,
        referenceId: wReq.id,
        reason: `Rejected withdrawal restored: ${input.reviewNote || 'Declined by admin'}`,
        actor: input.adminEmail,
        status: 'completed',
      });
      pushNotification({
        recipientScope: 'journalist',
        recipientId: wallet.journalistId,
        title: 'Withdrawal rejected',
        message: `KSh${wReq.amountKsh.toLocaleString()} was returned to your available balance. ${input.reviewNote || ''}`.trim(),
        kind: 'warning',
      });
    }

    saveAdsStore(adsStore);
    return { withdrawal: wReq, wallet };
  });
}

// ---------------------------------------------------------------------------
// Admin Manual Balance Adjustment (Always Immutable Ledger)
// ---------------------------------------------------------------------------

export function adjustAdvertiserWallet(input: {
  advertiserId: string;
  amountKsh: number;
  type: 'Refund' | 'Adjustment';
  reason: string;
  adminEmail: string;
}): Promise<AdvertiserWallet> {
  return withAdsLock(() => {
    const wallet = adsStore.advertiserWallets.find((w) => w.advertiserId === input.advertiserId);
    if (!wallet) throw new Error('Advertiser wallet not found.');
    const delta = round2(input.amountKsh);
    const prevBal = wallet.currentBalanceKsh;
    if (prevBal + delta < 0) throw new Error('Adjustment cannot make wallet balance negative.');
    if (input.type === 'Refund') {
      wallet.totalRefundsKsh = round4(wallet.totalRefundsKsh + delta);
    } else {
      wallet.totalAdjustmentsKsh = round4(wallet.totalAdjustmentsKsh + delta);
    }
    wallet.currentBalanceKsh = round4(prevBal + delta);
    wallet.updatedAt = new Date().toISOString();

    appendLedgerEntry({
      accountType: 'advertiser',
      accountId: wallet.advertiserId,
      accountEmail: wallet.advertiserEmail,
      type: input.type,
      amountKsh: delta,
      previousBalanceKsh: prevBal,
      newBalanceKsh: wallet.currentBalanceKsh,
      reason: input.reason,
      actor: input.adminEmail,
      status: 'completed',
    });

    pushNotification({
      recipientScope: 'advertiser',
      recipientId: wallet.advertiserId,
      title: `Wallet ${input.type.toLowerCase()} applied`,
      message: `${delta >= 0 ? '+' : ''}KSh${delta.toLocaleString()} — ${input.reason}`,
      kind: delta >= 0 ? 'success' : 'warning',
    });

    saveAdsStore(adsStore);
    return wallet;
  });
}

export function buildAdminOverview() {
  runAdAutomationSweep();
  const today = todayIsoDate();
  const nowMs = Date.now();

  const totalRevenueKsh = round2(adsStore.campaigns.reduce((s, c) => s + c.spentKsh, 0));
  const dailyBucketSum = (days: number) => {
    const cutoff = nowMs - days * 24 * 3600_000;
    return round2(
      adsStore.dailyBuckets
        .filter((b) => Date.parse(b.date) >= cutoff)
        .reduce((s, b) => s + b.grossRevenueKsh, 0)
    );
  };
  const todayRevenueKsh = round2(
    adsStore.dailyBuckets.find((b) => b.date === today)?.grossRevenueKsh || 0
  );

  const totalDepositsKsh = round2(
    adsStore.advertiserWallets.reduce((s, w) => s + w.totalDepositsKsh, 0)
  );
  const totalAdvertiserSpentKsh = round2(
    adsStore.advertiserWallets.reduce((s, w) => s + w.totalSpentKsh, 0)
  );
  const totalWalletBalancesKsh = round2(
    adsStore.advertiserWallets.reduce((s, w) => s + w.currentBalanceKsh, 0)
  );

  const statusCounts = {
    active: adsStore.campaigns.filter((c) => c.status === 'active').length,
    pending: adsStore.campaigns.filter((c) => c.status === 'pending').length,
    paused: adsStore.campaigns.filter((c) => c.status === 'paused').length,
    expired: adsStore.campaigns.filter((c) => c.status === 'expired').length,
    rejected: adsStore.campaigns.filter((c) => c.status === 'rejected').length,
    stopped: adsStore.campaigns.filter((c) => c.status === 'stopped').length,
  };

  const categoryMap = new Map<string, number>();
  for (const c of adsStore.campaigns) {
    const primary = c.targetCategories[0] || 'General';
    categoryMap.set(primary, round2((categoryMap.get(primary) || 0) + c.spentKsh));
  }
  const revenueByCategory = Array.from(categoryMap.entries())
    .map(([category, revenueKsh]) => ({ category, revenueKsh }))
    .sort((a, b) => b.revenueKsh - a.revenueKsh);

  const topAdvertisers = [...adsStore.advertiserWallets]
    .sort((a, b) => b.totalSpentKsh - a.totalSpentKsh)
    .slice(0, 8);

  const rankedAds = adsStore.campaigns.map((c) => ({
    ...c,
    ctr: c.impressions > 0 ? round2((c.clicks / c.impressions) * 100) : 0,
    remainingImpressions: Math.max(0, c.purchasedImpressions - c.impressions),
  }));

  const topByCtr = [...rankedAds].sort((a, b) => b.ctr - a.ctr).slice(0, 5);
  const topByViews = [...rankedAds].sort((a, b) => b.impressions - a.impressions).slice(0, 5);

  return {
    cpmRateKsh: CPM_RATE_KSH,
    floatlinkEmail: FLOATLINK_DEPOSIT_EMAIL,
    revenue: {
      totalKsh: totalRevenueKsh,
      todayKsh: todayRevenueKsh,
      weekKsh: dailyBucketSum(7),
      monthKsh: dailyBucketSum(30),
      yearKsh: dailyBucketSum(365),
      platformBalanceKsh: round2(adsStore.platformBalanceKsh),
      journalistPayableKsh: round2(
        adsStore.journalistWallets.reduce((s, w) => s + w.availableBalanceKsh, 0)
      ),
    },
    wallets: {
      totalDepositsKsh,
      totalSpentKsh: totalAdvertiserSpentKsh,
      totalBalancesKsh: totalWalletBalancesKsh,
      list: adsStore.advertiserWallets,
    },
    campaignCounts: statusCounts,
    revenueByCategory,
    dailySeries: adsStore.dailyBuckets.slice(-14),
    topAdvertisers,
    topByCtr,
    topByViews,
    campaigns: rankedAds,
    depositRequests: adsStore.depositRequests,
    withdrawalRequests: adsStore.withdrawalRequests,
    journalistWallets: adsStore.journalistWallets,
    revenueConfig: adsStore.revenueConfig,
    articlePolicies: Object.values(adsStore.articlePolicies),
    advertiserStatuses: adsStore.advertiserStatuses,
    ledger: adsStore.ledger.slice(0, 200),
    notifications: adsStore.notifications
      .filter((n) => n.recipientScope === 'admin')
      .slice(0, 40),
  };
}

export function startAdAutomationScheduler() {
  runAdAutomationSweep();
  setInterval(() => {
    try {
      runAdAutomationSweep();
    } catch {
      // Keep scheduler alive
    }
  }, 60_000);
}
