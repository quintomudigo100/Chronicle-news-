import crypto from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import {
  CPM_RATE_KSH,
  FLOATLINK_DEPOSIT_EMAIL,
  safeExternalUrl,
  type AdFormat,
  type AdPlacement,
} from '../src/types.ts';
import { createRateLimiter } from './auth.ts';
import { verifyFirebaseIdToken, type VerifiedFirebaseToken } from './firebaseToken.ts';
import {
  adjustAdvertiserWallet,
  adsStore,
  buildAdminOverview,
  createCampaign,
  createDepositRequest,
  createWithdrawalRequest,
  getOrCreateAdvertiserWallet,
  getOrCreateJournalistWallet,
  pushNotification,
  recordVerifiedClick,
  recordVerifiedImpression,
  reviewDepositRequest,
  reviewWithdrawalRequest,
  runAdAutomationSweep,
  selectAdForPlacement,
  updateRevenueConfig,
  upsertArticlePolicy,
  withAdsLock,
} from './adEngine.ts';
import fs from 'node:fs';
import path from 'node:path';

const SUPER_ADMIN_EMAIL = 'mudigoomondi@gmail.com';

interface AdAuthedReq extends express.Request {
  fbUser?: VerifiedFirebaseToken;
}

const trackingRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 120,
  keyPrefix: 'ad-track',
});

const financeRateLimit = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 30,
  keyPrefix: 'ad-finance',
});

async function requireVerifiedFirebase(
  req: AdAuthedReq,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(token);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Invalid or expired sign-in session.' });
    return;
  }
  req.fbUser = verified;
  next();
}

function requireSuperAdmin(
  req: AdAuthedReq,
  res: express.Response,
  next: express.NextFunction
) {
  if (!req.fbUser || req.fbUser.email.toLowerCase() !== SUPER_ADMIN_EMAIL) {
    res.status(403).json({ error: 'Super Admin privileges required.' });
    return;
  }
  next();
}

function saveStoreSnapshot() {
  const dir = path.resolve(process.cwd(), 'data');
  const file = path.join(dir, 'ads-store.json');
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(adsStore, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function getVisitorHash(req: express.Request): string {
  const ip = req.ip || req.socket.remoteAddress || 'anon';
  const ua = (req.headers['user-agent'] || '').slice(0, 120);
  const clientSid = typeof req.body?.visitorId === 'string' ? req.body.visitorId.slice(0, 64) : '';
  return crypto.createHash('sha256').update(`${ip}|${ua}|${clientSid}`).digest('hex').slice(0, 20);
}

function csvEscape(v: unknown): string {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const VALID_PLACEMENTS: AdPlacement[] = [
  'home_leaderboard',
  'home_native',
  'article_inline',
  'article_rail',
  'category_banner',
  'latest_native',
  'search_native',
];

const createCampaignSchema = z.object({
  name: z.string().trim().min(3).max(120),
  format: z.enum(['banner', 'native', 'video', 'responsive', 'sponsored_article']),
  headline: z.string().trim().min(6).max(160),
  bodyCopy: z.string().trim().min(10).max(400),
  mediaUrl: z.string().trim().max(400).optional().default(''),
  destinationUrl: z.string().trim().min(8).max(400),
  ctaLabel: z.string().trim().min(2).max(40).default('Learn More'),
  targetCategories: z.array(z.string().trim().min(2).max(50)).min(1).max(10),
  audienceType: z.string().trim().max(80).optional(),
  targetTopics: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  targetKeywords: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
  geographicAudience: z.string().trim().max(80).optional(),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  dailySpendLimitKsh: z.number().positive().max(1_000_000).optional(),
  totalBudgetKsh: z.number().min(200).max(10_000_000),
  submitImmediately: z.boolean().optional().default(true),
  accentTone: z.enum(['ink', 'lapis', 'crimson', 'emerald']).optional().default('ink'),
});

const depositSchema = z.object({
  amountKsh: z.number().min(200).max(10_000_000),
  payerReference: z.string().trim().min(3).max(120),
  note: z.string().trim().max(300).optional(),
});

const withdrawalSchema = z.object({
  amountKsh: z.number().min(100).max(5_000_000),
  method: z.enum(['mpesa', 'floatlink']),
  destination: z.string().trim().min(5).max(160),
});

export function registerAdRoutes(app: express.Express): void {
  // -------------------------------------------------------------------------
  // Public Ad Delivery, AI Contextual Matching & Fraud-Protected Tracking
  // -------------------------------------------------------------------------

  app.get('/api/ads/serve', trackingRateLimit, async (req, res) => {
    const rawPlacement = typeof req.query.placement === 'string' ? req.query.placement : 'home_native';
    const placement: AdPlacement = VALID_PLACEMENTS.includes(rawPlacement as AdPlacement)
      ? (rawPlacement as AdPlacement)
      : 'home_native';
    const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 60) : '';
    const articleSlug = typeof req.query.articleSlug === 'string' ? req.query.articleSlug.slice(0, 140) : '';
    const articleTitle = typeof req.query.title === 'string' ? req.query.title.slice(0, 200) : '';
    const keywordsRaw = typeof req.query.keywords === 'string' ? req.query.keywords : '';
    const keywords = keywordsRaw
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 15);
    const authorId = typeof req.query.authorId === 'string' ? req.query.authorId.slice(0, 128) : '';
    const authorName = typeof req.query.authorName === 'string' ? req.query.authorName.slice(0, 100) : '';
    const authorEmail = typeof req.query.authorEmail === 'string' ? req.query.authorEmail.slice(0, 160) : '';
    const monetized = req.query.monetized === 'true' || req.query.monetized === '1';
    const excludeRaw = typeof req.query.exclude === 'string' ? req.query.exclude : '';
    const excludeCampaignIds = excludeRaw.split(',').filter(Boolean).slice(0, 10);
    const useAi = req.query.ai === '1';

    const ad = await selectAdForPlacement({
      placement,
      category,
      articleSlug,
      articleTitle,
      keywords,
      authorId,
      authorName,
      authorEmail,
      monetized,
      excludeCampaignIds,
      useAi,
    });

    res.json({
      ad,
      cpmRateKsh: CPM_RATE_KSH,
    });
  });

  app.post('/api/ads/impression', trackingRateLimit, async (req, res) => {
    const impressionToken = typeof req.body?.impressionToken === 'string' ? req.body.impressionToken : '';
    const eventId = typeof req.body?.eventId === 'string' ? req.body.eventId.slice(0, 64) : '';
    if (!impressionToken) {
      res.status(400).json({ error: 'Missing impression token.' });
      return;
    }
    const result = await recordVerifiedImpression({
      impressionToken,
      eventId,
      visitorKey: getVisitorHash(req),
      userAgent: String(req.headers['user-agent'] || ''),
    });
    res.json(result);
  });

  app.post('/api/ads/click', trackingRateLimit, async (req, res) => {
    const impressionToken = typeof req.body?.impressionToken === 'string' ? req.body.impressionToken : '';
    if (!impressionToken) {
      res.status(400).json({ error: 'Missing impression token.' });
      return;
    }
    const result = await recordVerifiedClick({
      impressionToken,
      userAgent: String(req.headers['user-agent'] || ''),
    });
    res.json(result);
  });

  // -------------------------------------------------------------------------
  // Advertiser Portal API (/advertise) — Firebase Auth Verified
  // -------------------------------------------------------------------------

  app.get('/api/ads/advertiser/dashboard', requireVerifiedFirebase, (req: AdAuthedReq, res) => {
    runAdAutomationSweep();
    const u = req.fbUser!;
    const wallet = getOrCreateAdvertiserWallet(u.uid, u.email, u.name);
    const campaigns = adsStore.campaigns
      .filter((c) => c.advertiserId === u.uid)
      .map((c) => ({
        ...c,
        ctr: c.impressions > 0 ? Math.round((c.clicks / c.impressions) * 10000) / 100 : 0,
        remainingImpressions: Math.max(0, c.purchasedImpressions - c.impressions),
      }));
    const deposits = adsStore.depositRequests.filter((d) => d.advertiserId === u.uid);
    const ledger = adsStore.ledger
      .filter((l) => l.accountType === 'advertiser' && l.accountId === u.uid)
      .slice(0, 150);
    const notifications = adsStore.notifications
      .filter((n) => n.recipientScope === 'advertiser' && n.recipientId === u.uid)
      .slice(0, 40);

    const totalImpressions = campaigns.reduce((s, c) => s + c.impressions, 0);
    const totalClicks = campaigns.reduce((s, c) => s + c.clicks, 0);
    const totalSpentKsh = Math.round(campaigns.reduce((s, c) => s + c.spentKsh, 0) * 100) / 100;

    res.json({
      cpmRateKsh: CPM_RATE_KSH,
      floatlinkEmail: FLOATLINK_DEPOSIT_EMAIL,
      wallet,
      summary: {
        totalCampaigns: campaigns.length,
        activeCampaigns: campaigns.filter((c) => c.status === 'active').length,
        totalImpressions,
        totalClicks,
        ctr: totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 10000) / 100 : 0,
        totalSpentKsh,
      },
      campaigns,
      deposits,
      ledger,
      notifications,
    });
  });

  app.post('/api/ads/campaigns', financeRateLimit, requireVerifiedFirebase, async (req: AdAuthedReq, res) => {
    const parsed = createCampaignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campaign settings.' });
      return;
    }
    const data = parsed.data;
    const safeDest = safeExternalUrl(data.destinationUrl);
    if (!safeDest) {
      res.status(400).json({ error: 'Destination URL must begin with https:// or http://' });
      return;
    }
    let safeMedia = '';
    if (data.mediaUrl) {
      const m = safeExternalUrl(data.mediaUrl);
      if (!m) {
        res.status(400).json({ error: 'Media URL must begin with https:// or http://' });
        return;
      }
      safeMedia = m;
    }
    const startMs = Date.parse(data.startDate);
    const endMs = Date.parse(data.endDate);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      res.status(400).json({ error: 'End date must be after start date.' });
      return;
    }

    const u = req.fbUser!;
    const campaign = await createCampaign({
      advertiserId: u.uid,
      advertiserEmail: u.email,
      advertiserName: (typeof req.body?.advertiserName === 'string' && req.body.advertiserName.trim()
        ? req.body.advertiserName.trim().slice(0, 100)
        : u.name),
      name: data.name,
      format: data.format as AdFormat,
      headline: data.headline,
      bodyCopy: data.bodyCopy,
      mediaUrl: safeMedia,
      destinationUrl: safeDest,
      ctaLabel: data.ctaLabel,
      targetCategories: data.targetCategories,
      audienceType: data.audienceType,
      targetTopics: data.targetTopics,
      targetKeywords: data.targetKeywords,
      geographicAudience: data.geographicAudience,
      startDate: new Date(startMs).toISOString(),
      endDate: new Date(endMs).toISOString(),
      dailySpendLimitKsh: data.dailySpendLimitKsh,
      totalBudgetKsh: data.totalBudgetKsh,
      submitImmediately: data.submitImmediately,
      accentTone: data.accentTone,
    });
    res.status(201).json({ campaign });
  });

  app.patch('/api/ads/campaigns/:id', financeRateLimit, requireVerifiedFirebase, async (req: AdAuthedReq, res) => {
    const u = req.fbUser!;
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    try {
      const updated = await withAdsLock(() => {
        const camp = adsStore.campaigns.find((c) => c.id === req.params.id);
        if (!camp) throw new Error('Campaign not found.');
        if (camp.advertiserId !== u.uid && u.email.toLowerCase() !== SUPER_ADMIN_EMAIL) {
          throw new Error('FORBIDDEN');
        }

        if (action === 'submit' && (camp.status === 'draft' || camp.status === 'rejected')) {
          camp.status = 'pending';
          pushNotification({
            recipientScope: 'admin',
            recipientId: 'admin',
            title: `Campaign submitted: ${camp.name}`,
            message: `${camp.advertiserName} submitted "${camp.name}" for review.`,
            kind: 'info',
          });
        } else if (action === 'pause' && camp.status === 'active') {
          camp.status = 'paused';
        } else if (action === 'resume' && camp.status === 'paused') {
          const wallet = adsStore.advertiserWallets.find((w) => w.advertiserId === camp.advertiserId);
          if (!wallet || wallet.currentBalanceKsh < CPM_RATE_KSH / 1000) {
            throw new Error('Fund your wallet via FloatLink before resuming this campaign.');
          }
          camp.status = 'active';
          camp.expirationReason = undefined;
        } else if (action === 'stop' && ['active', 'paused', 'pending', 'draft'].includes(camp.status)) {
          camp.status = 'stopped';
          camp.expirationReason = 'manual_stop';
          camp.expiredAt = new Date().toISOString();
        } else {
          throw new Error('Invalid campaign control action.');
        }

        camp.updatedAt = new Date().toISOString();
        saveStoreSnapshot();
        return camp;
      });
      res.json({ campaign: updated });
    } catch (err) {
      const msg = (err as Error).message;
      res.status(msg === 'FORBIDDEN' ? 403 : 400).json({ error: msg === 'FORBIDDEN' ? 'Not allowed.' : msg });
    }
  });

  app.post('/api/ads/deposits', financeRateLimit, requireVerifiedFirebase, async (req: AdAuthedReq, res) => {
    const parsed = depositSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid deposit details.' });
      return;
    }
    const u = req.fbUser!;
    const deposit = await createDepositRequest({
      advertiserId: u.uid,
      advertiserEmail: u.email,
      advertiserName: u.name,
      amountKsh: parsed.data.amountKsh,
      payerReference: parsed.data.payerReference,
      note: parsed.data.note,
    });
    res.status(201).json({ deposit });
  });

  // -------------------------------------------------------------------------
  // Journalist Monetization Portal (/newsroom -> Monetization)
  // -------------------------------------------------------------------------

  app.get('/api/monetization/journalist', requireVerifiedFirebase, (req: AdAuthedReq, res) => {
    const u = req.fbUser!;
    const wallet = getOrCreateJournalistWallet(u.uid, u.email, u.name);
    const isSuperAdmin = u.email.toLowerCase() === SUPER_ADMIN_EMAIL;
    const articles = adsStore.articleEarnings
      .filter((a) => isSuperAdmin || a.journalistId === u.uid || a.journalistEmail === u.email)
      .map((a) => ({
        ...a,
        clicks: a.clicks || 0,
        ctr: a.impressions > 0 ? Math.round(((a.clicks || 0) / a.impressions) * 10000) / 100 : 0,
        category: a.category || adsStore.articlePolicies[a.articleSlug]?.advertisementCategory || 'General',
      }))
      .sort((a, b) => b.journalistRevenueKsh - a.journalistRevenueKsh);
    const articlePolicies = Object.values(adsStore.articlePolicies).filter(
      (p) => isSuperAdmin || !p.authorId || p.authorId === u.uid || p.authorName === u.name
    );
    const withdrawals = adsStore.withdrawalRequests.filter((w) => w.journalistId === u.uid);
    const ledger = adsStore.ledger
      .filter((l) => l.accountType === 'journalist' && l.accountId === u.uid)
      .slice(0, 120);
    const notifications = adsStore.notifications
      .filter((n) => n.recipientScope === 'journalist' && n.recipientId === u.uid)
      .slice(0, 30);

    // Monthly revenue rollup for chart
    const monthlyMap = new Map<string, number>();
    for (const l of adsStore.ledger) {
      if (l.accountType === 'journalist' && l.accountId === u.uid && l.type === 'Journalist earning') {
        const month = l.createdAt.slice(0, 7);
        monthlyMap.set(month, Math.round(((monthlyMap.get(month) || 0) + l.amountKsh) * 100) / 100);
      }
    }
    const monthlyRevenue = Array.from(monthlyMap.entries())
      .map(([month, revenueKsh]) => ({ month, revenueKsh }))
      .sort((a, b) => a.month.localeCompare(b.month));

    res.json({
      wallet,
      articles,
      articlePolicies,
      withdrawals,
      ledger,
      notifications,
      monthlyRevenue,
      revenueConfig: adsStore.revenueConfig,
      splitRatio: {
        journalist: adsStore.revenueConfig.defaultJournalistPercent,
        platform: adsStore.revenueConfig.defaultPlatformPercent,
      },
      cpmRateKsh: CPM_RATE_KSH,
    });
  });

  app.post('/api/monetization/articles/:slug/policy', requireVerifiedFirebase, async (req: AdAuthedReq, res) => {
    const u = req.fbUser!;
    const slug = String(req.params.slug || '').trim().slice(0, 160);
    if (!slug) {
      res.status(400).json({ error: 'Article slug is required.' });
      return;
    }
    const isAdmin = u.email.toLowerCase() === SUPER_ADMIN_EMAIL;
    const existing = adsStore.articlePolicies[slug];
    if (existing && existing.authorId && existing.authorId !== u.uid && !isAdmin) {
      res.status(403).json({ error: 'Only the article author or Super Admin may update ad settings.' });
      return;
    }
    const advertisementEnabled =
      typeof req.body?.advertisementEnabled === 'boolean' ? req.body.advertisementEnabled : undefined;
    const advertisementCategory =
      typeof req.body?.advertisementCategory === 'string'
        ? req.body.advertisementCategory.trim().slice(0, 60)
        : existing?.advertisementCategory || 'Business';
    const policy = await upsertArticlePolicy({
      articleId: typeof req.body?.articleId === 'string' ? req.body.articleId.slice(0, 128) : (existing?.articleId || slug),
      articleSlug: slug,
      articleTitle: typeof req.body?.articleTitle === 'string' ? req.body.articleTitle.trim().slice(0, 220) : (existing?.articleTitle || slug),
      advertisementCategory,
      advertisementEnabled,
      authorId: existing?.authorId || u.uid,
      authorName: typeof req.body?.authorName === 'string' ? req.body.authorName.trim().slice(0, 120) : (existing?.authorName || u.name),
      views: typeof req.body?.views === 'number' && Number.isFinite(req.body.views) ? req.body.views : existing?.views,
      readingTimeMinutes:
        typeof req.body?.readingTimeMinutes === 'number' && Number.isFinite(req.body.readingTimeMinutes)
          ? req.body.readingTimeMinutes
          : existing?.readingTimeMinutes,
      publishedAt: typeof req.body?.publishedAt === 'string' ? req.body.publishedAt : existing?.publishedAt,
    });
    res.json({ policy });
  });

  app.post('/api/monetization/withdrawals', financeRateLimit, requireVerifiedFirebase, async (req: AdAuthedReq, res) => {
    const parsed = withdrawalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid withdrawal request.' });
      return;
    }
    const u = req.fbUser!;
    try {
      const withdrawal = await createWithdrawalRequest({
        journalistId: u.uid,
        journalistEmail: u.email,
        journalistName: u.name,
        amountKsh: parsed.data.amountKsh,
        method: parsed.data.method,
        destination: parsed.data.destination,
      });
      res.status(201).json({ withdrawal });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // -------------------------------------------------------------------------
  // Super Admin Advertising Revenue, Approvals & Ledger API
  // -------------------------------------------------------------------------

  app.get('/api/ads/admin/overview', requireVerifiedFirebase, requireSuperAdmin, (_req, res) => {
    res.json(buildAdminOverview());
  });

  app.post('/api/ads/admin/campaigns/:id/action', requireVerifiedFirebase, requireSuperAdmin, async (req: AdAuthedReq, res) => {
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const reviewNote = typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 300) : '';
    try {
      const result = await withAdsLock(() => {
        const idx = adsStore.campaigns.findIndex((c) => c.id === req.params.id);
        if (idx === -1) throw new Error('Campaign not found.');
        const camp = adsStore.campaigns[idx];

        if (action === 'delete') {
          adsStore.campaigns.splice(idx, 1);
          saveStoreSnapshot();
          return { deleted: true, id: req.params.id };
        }
        if (action === 'approve') {
          camp.status = 'active';
          camp.reviewNote = reviewNote;
          camp.expirationReason = undefined;
          pushNotification({
            recipientScope: 'advertiser',
            recipientId: camp.advertiserId,
            title: `Campaign approved: ${camp.name}`,
            message: `Your campaign is now live and serving contextually matched readers.`,
            kind: 'success',
          });
        } else if (action === 'reject') {
          const rejectReason = reviewNote || 'Did not meet editorial ad guidelines.';
          camp.status = 'rejected';
          camp.reviewNote = rejectReason;
          pushNotification({
            recipientScope: 'advertiser',
            recipientId: camp.advertiserId,
            title: `Campaign rejected: ${camp.name}`,
            message: rejectReason,
            kind: 'alert',
          });
        } else if (action === 'pause') {
          camp.status = 'paused';
        } else if (action === 'resume') {
          camp.status = 'active';
          camp.expirationReason = undefined;
        } else {
          throw new Error('Unknown admin campaign action.');
        }

        camp.updatedAt = new Date().toISOString();
        saveStoreSnapshot();
        return { campaign: camp };
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ads/admin/deposits/:id/review', requireVerifiedFirebase, requireSuperAdmin, async (req: AdAuthedReq, res) => {
    const decision = req.body?.decision === 'approved' ? 'approved' : req.body?.decision === 'rejected' ? 'rejected' : null;
    if (!decision) {
      res.status(400).json({ error: 'Decision must be approved or rejected.' });
      return;
    }
    try {
      const result = await reviewDepositRequest({
        depositId: req.params.id,
        decision,
        adminEmail: req.fbUser!.email,
        reviewNote: typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 300) : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ads/admin/withdrawals/:id/review', requireVerifiedFirebase, requireSuperAdmin, async (req: AdAuthedReq, res) => {
    const decision = req.body?.decision === 'approved' ? 'approved' : req.body?.decision === 'rejected' ? 'rejected' : null;
    if (!decision) {
      res.status(400).json({ error: 'Decision must be approved or rejected.' });
      return;
    }
    try {
      const result = await reviewWithdrawalRequest({
        withdrawalId: req.params.id,
        decision,
        adminEmail: req.fbUser!.email,
        reviewNote: typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 300) : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ads/admin/adjust', requireVerifiedFirebase, requireSuperAdmin, async (req: AdAuthedReq, res) => {
    const advertiserId = typeof req.body?.advertiserId === 'string' ? req.body.advertiserId : '';
    const amountKsh = Number(req.body?.amountKsh);
    const type = req.body?.type === 'Refund' ? 'Refund' : 'Adjustment';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
    if (!advertiserId || !Number.isFinite(amountKsh) || amountKsh === 0 || reason.length < 4) {
      res.status(400).json({ error: 'Valid advertiser, non-zero amount, and reason are required.' });
      return;
    }
    try {
      const wallet = await adjustAdvertiserWallet({
        advertiserId,
        amountKsh,
        type,
        reason,
        adminEmail: req.fbUser!.email,
      });
      res.json({ wallet });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/ads/admin/revenue-config', requireVerifiedFirebase, requireSuperAdmin, async (req: AdAuthedReq, res) => {
    const schema = z.object({
      defaultJournalistPercent: z.number().min(0).max(100),
      categoryRules: z
        .array(
          z.object({
            category: z.string().trim().min(2).max(60),
            journalistPercent: z.number().min(0).max(100),
          })
        )
        .max(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid revenue share settings.' });
      return;
    }
    const config = await updateRevenueConfig({
      defaultJournalistPercent: parsed.data.defaultJournalistPercent,
      categoryRules: parsed.data.categoryRules.map((r) => ({
        category: r.category,
        journalistPercent: Math.round(r.journalistPercent),
        platformPercent: 100 - Math.round(r.journalistPercent),
      })),
      adminEmail: req.fbUser!.email,
    });
    res.json({ revenueConfig: config });
  });

  app.post('/api/ads/admin/advertisers/:id/status', requireVerifiedFirebase, requireSuperAdmin, async (req: AdAuthedReq, res) => {
    const advertiserId = String(req.params.id || '').trim();
    const status = req.body?.status === 'suspended' ? 'suspended' : req.body?.status === 'approved' ? 'approved' : null;
    if (!advertiserId || !status) {
      res.status(400).json({ error: 'Valid advertiser ID and status (approved or suspended) are required.' });
      return;
    }
    await withAdsLock(() => {
      adsStore.advertiserStatuses[advertiserId] = status;
      pushNotification({
        recipientScope: 'advertiser',
        recipientId: advertiserId,
        title: status === 'suspended' ? 'Advertiser account suspended' : 'Advertiser account approved',
        message:
          status === 'suspended'
            ? 'An administrator temporarily suspended ad serving for this account.'
            : 'Your advertiser account is approved and eligible to run campaigns.',
        kind: status === 'suspended' ? 'alert' : 'success',
      });
      saveStoreSnapshot();
    });
    res.json({ advertiserId, status });
  });

  app.post('/api/ads/admin/articles/:slug/moderate', requireVerifiedFirebase, requireSuperAdmin, async (req: AdAuthedReq, res) => {
    const slug = String(req.params.slug || '').trim().slice(0, 160);
    if (!slug || typeof req.body?.adminAdsBlocked !== 'boolean') {
      res.status(400).json({ error: 'Article slug and adminAdsBlocked boolean are required.' });
      return;
    }
    const reason =
      typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
    const policy = await upsertArticlePolicy({
      articleId: typeof req.body?.articleId === 'string' ? req.body.articleId.slice(0, 128) : slug,
      articleSlug: slug,
      articleTitle: typeof req.body?.articleTitle === 'string' ? req.body.articleTitle.slice(0, 220) : slug,
      advertisementCategory:
        typeof req.body?.advertisementCategory === 'string' ? req.body.advertisementCategory.slice(0, 60) : 'Business',
      adminAdsBlocked: req.body.adminAdsBlocked,
      adminAdsBlockReason: req.body.adminAdsBlocked ? (reason || 'Disabled by administrator.') : '',
      authorId: typeof req.body?.authorId === 'string' ? req.body.authorId.slice(0, 128) : '',
      authorName: typeof req.body?.authorName === 'string' ? req.body.authorName.slice(0, 120) : 'Chronicle Journalist',
      views: typeof req.body?.views === 'number' ? req.body.views : undefined,
      readingTimeMinutes: typeof req.body?.readingTimeMinutes === 'number' ? req.body.readingTimeMinutes : undefined,
      publishedAt: typeof req.body?.publishedAt === 'string' ? req.body.publishedAt : undefined,
    });
    if (policy.authorId) {
      await withAdsLock(() => {
        pushNotification({
          recipientScope: 'journalist',
          recipientId: policy.authorId,
          title: req.body.adminAdsBlocked ? 'Ads disabled by administrator' : 'Ads restored by administrator',
          message: req.body.adminAdsBlocked
            ? `Advertisements were disabled on "${policy.articleTitle}". ${policy.adminAdsBlockReason || ''}`
            : `Advertisements are permitted again on "${policy.articleTitle}".`,
          kind: req.body.adminAdsBlocked ? 'warning' : 'success',
        });
        saveStoreSnapshot();
      });
    }
    res.json({ policy });
  });

  app.get('/api/ads/admin/export.csv', requireVerifiedFirebase, requireSuperAdmin, (_req, res) => {
    const header = [
      'Ledger ID',
      'Date',
      'Account Type',
      'Account Email',
      'Type',
      'Amount (KSh)',
      'Previous Balance (KSh)',
      'New Balance (KSh)',
      'Campaign ID',
      'Reference',
      'Reason',
      'Actor',
      'Status',
    ];
    const rows = adsStore.ledger.map((l) =>
      [
        l.id,
        l.createdAt,
        l.accountType,
        l.accountEmail,
        l.type,
        l.amountKsh,
        l.previousBalanceKsh,
        l.newBalanceKsh,
        l.campaignId || '',
        l.referenceId || '',
        l.reason,
        l.actor,
        l.status,
      ]
        .map(csvEscape)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="chronicle-ad-ledger.csv"');
    res.send([header.join(','), ...rows].join('\n'));
  });

  app.post('/api/notifications/:id/read', requireVerifiedFirebase, async (req: AdAuthedReq, res) => {
    const u = req.fbUser!;
    await withAdsLock(() => {
      const n = adsStore.notifications.find((item) => item.id === req.params.id);
      if (!n) return;
      const isAdmin = u.email.toLowerCase() === SUPER_ADMIN_EMAIL;
      if (
        (n.recipientScope === 'admin' && isAdmin) ||
        n.recipientId === u.uid
      ) {
        n.read = true;
        saveStoreSnapshot();
      }
    });
    res.json({ ok: true });
  });
}
