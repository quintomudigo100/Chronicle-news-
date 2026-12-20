import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  INDUSTRIES,
  TRANSLATION_LANGUAGES,
  calculateReadingTime,
  slugifyIndustry,
  type ArticleRecord,
  type Industry,
  type LanguageCode,
  type MemoryEntry,
  type StaffRole,
} from './src/types.ts';
import {
  buildOtpAuthUri,
  createRateLimiter,
  generateBase32Secret,
  generateTotpCode,
  hashPassword,
  safeCompareStrings,
  sanitizeUser,
  signToken,
  verifyPassword,
  verifyToken,
  verifyTotpCode,
  type AuthedRequest,
} from './server/auth.ts';
import {
  addAuditLog,
  db,
  generateUniqueSlug,
  persistStore,
  releaseScheduledArticles,
  toPublicArticle,
} from './server/store.ts';
import {
  createPipelineJobRecord,
  runNewsroomPipeline,
  translateArticleWithGemini,
} from './server/pipeline.ts';
import { verifyFirebaseIdToken } from './server/firebaseToken.ts';
import { registerAdRoutes } from './server/adRoutes.ts';
import { startAdAutomationScheduler } from './server/adEngine.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Security headers suitable for iframe hosting
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyPrefix: 'auth',
});
const pipelineRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 12,
  keyPrefix: 'pipeline',
});

// Active SSE subscribers per pipeline job
const jobSubscribers = new Map<string, Set<express.Response>>();

function broadcastJobEvent(jobId: string, event: { type: string; payload: unknown }) {
  const subs = jobSubscribers.get(jobId);
  if (!subs) return;
  const serialized = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of subs) {
    try {
      res.write(serialized);
    } catch {
      subs.delete(res);
    }
  }
}

function getClientIp(req: express.Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

// Auth middleware
async function requireFirebaseOrStaff(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : queryToken;
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  // First try legacy server HMAC JWT
  const payload = verifyToken(token);
  if (payload && payload.purpose === 'session') {
    req.staffUser = payload;
    next();
    return;
  }

  // Next verify Firebase ID token cryptographically (zero IAM required)
  const fb = await verifyFirebaseIdToken(token);
  if (fb && fb.emailVerified) {
    req.staffUser = {
      sub: fb.uid,
      email: fb.email,
      role: 'journalist',
      name: fb.name,
      purpose: 'session',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    next();
    return;
  }

  res.status(401).json({ error: 'Session invalid or expired. Please sign in again.' });
}

function requireStaffAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.purpose !== 'session') {
    res.status(401).json({ error: 'Session invalid or expired. Please sign in again.' });
    return;
  }
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || user.status !== 'approved') {
    res.status(403).json({ error: 'Account is not authorized for newsroom access.' });
    return;
  }
  req.staffUser = { ...payload, role: user.role, name: user.name, email: user.email };
  next();
}

function requireRoles(...allowed: StaffRole[]) {
  return (req: AuthedRequest, res: express.Response, next: express.NextFunction) => {
    const role = req.staffUser?.role;
    if (!role || !allowed.includes(role)) {
      res.status(403).json({ error: 'Insufficient role permissions for this action.' });
      return;
    }
    next();
  };
}

// Helper for checking setup state
function isBootstrapOpen(): boolean {
  const hasAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const hasSuperAdmin = db.users.some((u) => u.role === 'super_admin');
  return !hasAdminPasscode && !hasSuperAdmin;
}

// ---------------------------------------------------------------------------
// PUBLIC READ-ONLY API (No auth required, exposes ONLY published articles)
// ---------------------------------------------------------------------------

app.get('/api/public/articles', (req, res) => {
  releaseScheduledArticles();
  const industrySlug = typeof req.query.industry === 'string' ? req.query.industry.trim().toLowerCase() : '';
  const limitRaw = Number(req.query.limit ?? 50);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 50;

  let items = db.articles.filter((a) => a.status === 'published');
  if (industrySlug && industrySlug !== 'all') {
    items = items.filter(
      (a) =>
        slugifyIndustry(a.industry) === industrySlug ||
        a.secondaryIndustries.some((s) => slugifyIndustry(s) === industrySlug)
    );
  }
  items.sort((a, b) => Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt));
  res.json({
    articles: items.slice(0, limit).map(toPublicArticle),
    total: items.length,
  });
});

app.get('/api/public/industries', (_req, res) => {
  releaseScheduledArticles();
  const published = db.articles.filter((a) => a.status === 'published');
  const counts: Record<string, number> = {};
  for (const ind of INDUSTRIES) counts[ind] = 0;
  for (const a of published) {
    counts[a.industry] = (counts[a.industry] || 0) + 1;
  }
  res.json({
    industries: INDUSTRIES.map((name) => ({
      name,
      slug: slugifyIndustry(name),
      count: counts[name] || 0,
    })),
  });
});

app.get('/api/public/search', (req, res) => {
  releaseScheduledArticles();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const industry = typeof req.query.industry === 'string' ? req.query.industry.trim().toLowerCase() : '';
  const author = typeof req.query.author === 'string' ? req.query.author.trim().toLowerCase() : '';
  const dateRange = typeof req.query.dateRange === 'string' ? req.query.dateRange.trim() : 'all';

  let items = db.articles.filter((a) => a.status === 'published');

  if (industry && industry !== 'all') {
    items = items.filter(
      (a) =>
        slugifyIndustry(a.industry) === industry ||
        a.secondaryIndustries.some((s) => slugifyIndustry(s) === industry)
    );
  }

  if (author && author !== 'all') {
    items = items.filter((a) => a.authorName.toLowerCase() === author);
  }

  if (dateRange === '24h') {
    const cutoff = Date.now() - 24 * 3600_000;
    items = items.filter((a) => Date.parse(a.publishedAt || a.createdAt) >= cutoff);
  } else if (dateRange === '7d') {
    const cutoff = Date.now() - 7 * 24 * 3600_000;
    items = items.filter((a) => Date.parse(a.publishedAt || a.createdAt) >= cutoff);
  } else if (dateRange === '30d') {
    const cutoff = Date.now() - 30 * 24 * 3600_000;
    items = items.filter((a) => Date.parse(a.publishedAt || a.createdAt) >= cutoff);
  }

  if (q) {
    const terms = q.split(/\s+/).filter(Boolean);
    const scored = items
      .map((article) => {
        const titleLower = article.title.toLowerCase();
        const deckLower = article.deck.toLowerCase();
        const bodyLower = article.content.toLowerCase();
        const metaLower = `${article.industry} ${article.secondaryIndustries.join(' ')} ${article.keywords.join(' ')} ${article.authorName}`.toLowerCase();
        let score = 0;
        if (titleLower.includes(q)) score += 20;
        if (deckLower.includes(q)) score += 10;
        for (const t of terms) {
          if (titleLower.includes(t)) score += 8;
          if (metaLower.includes(t)) score += 6;
          if (deckLower.includes(t)) score += 4;
          if (bodyLower.includes(t)) score += 2;
        }
        return { article, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);
    items = scored.map((s) => s.article);
  } else {
    items.sort((a, b) => Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt));
  }

  const authors = Array.from(
    new Set(
      db.articles.filter((a) => a.status === 'published').map((a) => a.authorName)
    )
  ).sort();

  res.json({
    articles: items.map(toPublicArticle),
    total: items.length,
    authors,
  });
});

app.get('/api/public/articles/:slug', (req, res) => {
  releaseScheduledArticles();
  const article = db.articles.find(
    (a) => a.slug === req.params.slug && a.status === 'published'
  );
  if (!article) {
    res.status(404).json({ error: 'Article not found.' });
    return;
  }
  article.views += 1;
  persistStore();

  const related = db.articles
    .filter((a) => a.status === 'published' && a.id !== article.id)
    .map((candidate) => {
      let score = 0;
      if (candidate.industry === article.industry) score += 10;
      for (const sec of candidate.secondaryIndustries) {
        if (sec === article.industry || article.secondaryIndustries.includes(sec)) {
          score += 4;
        }
      }
      for (const kw of candidate.keywords) {
        if (article.keywords.includes(kw)) score += 2;
      }
      return { candidate, score };
    })
    .sort((a, b) => b.score - a.score || b.candidate.views - a.candidate.views)
    .slice(0, 4)
    .map((x) => toPublicArticle(x.candidate));

  res.json({
    article: toPublicArticle(article),
    related,
  });
});

// Public RSS XML Feed
app.get('/api/rss.xml', (req, res) => {
  releaseScheduledArticles();
  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  const baseUrl = `${proto}://${host}`;

  const published = db.articles
    .filter((a) => a.status === 'published')
    .sort((a, b) => Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt))
    .slice(0, 30);

  const itemsXml = published
    .map(
      (a) => `
    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(`${baseUrl}/article/${a.slug}`)}</link>
      <guid>${escapeXml(a.id)}</guid>
      <category>${escapeXml(a.industry)}</category>
      <author>${escapeXml(a.authorName)}</author>
      <pubDate>${new Date(a.publishedAt || a.createdAt).toUTCString()}</pubDate>
      <description>${escapeXml(a.deck)}</description>
    </item>`
    )
    .join('');

  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.send(`<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>ChronicleAI News Network</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>Autonomous AI newsroom and global broadsheet reporting.</description>
    <language>en-us</language>${itemsXml}
  </channel>
</rss>`);
});

// ---------------------------------------------------------------------------
// PRIVATE NEWSROOM AUTHENTICATION (No public exposure on reader site)
// ---------------------------------------------------------------------------

app.get('/api/auth/status', (_req, res) => {
  res.json({
    setupRequired: isBootstrapOpen(),
    passcodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    totalStaff: db.users.length,
  });
});

const bootstrapSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  title: z.string().trim().min(2).max(80).optional(),
});

app.post('/api/auth/bootstrap', authRateLimit, (req, res) => {
  if (!isBootstrapOpen()) {
    res.status(409).json({
      error: 'Initial newsroom Super Admin has already been configured.',
    });
    return;
  }
  const parsed = bootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup fields.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const user = {
    id: `usr-${crypto.randomUUID().slice(0, 8)}`,
    email,
    name: parsed.data.name,
    title: parsed.data.title || 'Editor-in-Chief',
    role: 'super_admin' as StaffRole,
    status: 'approved' as const,
    twoFactorEnabled: false,
    passwordHash: hashPassword(parsed.data.password),
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };
  db.users.push(user);
  persistStore();

  addAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'admin_bootstrap',
    resource: `user:${user.id}`,
    details: 'First-run Super Admin account claimed and locked setup endpoint.',
    ip: getClientIp(req),
  });

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    purpose: 'session',
  });
  res.status(201).json({ token, user: sanitizeUser(user) });
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

app.post('/api/auth/login', authRateLimit, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;

  // Support optional env-configured ADMIN_PASSCODE override for Super Admin access
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  let user = db.users.find((u) => u.email === email);

  if (envPasscode && safeCompareStrings(password, envPasscode)) {
    if (!user) {
      user = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        email,
        name: email.split('@')[0] || 'Newsroom Admin',
        title: 'Super Admin',
        role: 'super_admin',
        status: 'approved',
        twoFactorEnabled: false,
        passwordHash: hashPassword(envPasscode),
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      persistStore();
    }
  } else if (!user || !verifyPassword(password, user.passwordHash)) {
    addAuditLog({
      actorId: user?.id || 'anonymous',
      actorEmail: email,
      actorRole: user?.role || 'unknown',
      action: 'login_failed',
      resource: 'auth',
      details: 'Invalid email or password attempt.',
      ip: getClientIp(req),
    });
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  if (user.status !== 'approved') {
    res.status(403).json({
      error:
        user.status === 'pending'
          ? 'Your journalist account is awaiting Super Admin approval.'
          : 'Your account is not active. Contact a newsroom administrator.',
    });
    return;
  }

  // If 2FA is enabled, return short-lived challenge token
  if (user.twoFactorEnabled && user.totpSecret) {
    const challengeToken = signToken(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        purpose: 'totp_challenge',
      },
      300
    );
    res.json({ requiresTwoFactor: true, challengeToken });
    return;
  }

  user.lastLoginAt = new Date().toISOString();
  persistStore();

  addAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'login_success',
    resource: 'auth',
    details: 'Staff member signed in to private newsroom.',
    ip: getClientIp(req),
  });

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    purpose: 'session',
  });
  res.json({ token, user: sanitizeUser(user) });
});

const verify2faSchema = z.object({
  challengeToken: z.string().min(10),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit authenticator code.'),
});

app.post('/api/auth/verify-2fa', authRateLimit, (req, res) => {
  const parsed = verify2faSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid code.' });
    return;
  }
  const payload = verifyToken(parsed.data.challengeToken);
  if (!payload || payload.purpose !== 'totp_challenge') {
    res.status(401).json({ error: 'Verification challenge expired. Sign in again.' });
    return;
  }
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || user.status !== 'approved' || !user.totpSecret) {
    res.status(403).json({ error: 'Account unavailable for 2FA verification.' });
    return;
  }
  if (!verifyTotpCode(user.totpSecret, parsed.data.code)) {
    addAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'login_2fa_failed',
      resource: 'auth',
      details: 'Invalid TOTP verification code.',
      ip: getClientIp(req),
    });
    res.status(401).json({ error: 'Invalid 6-digit verification code.' });
    return;
  }

  user.lastLoginAt = new Date().toISOString();
  persistStore();

  addAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'login_2fa_success',
    resource: 'auth',
    details: 'Two-factor authenticated sign-in completed.',
    ip: getClientIp(req),
  });

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    purpose: 'session',
  });
  res.json({ token, user: sanitizeUser(user) });
});

const requestAccessSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  title: z.string().trim().min(2).max(80),
  requestedRole: z.enum(['journalist', 'editor', 'ai_manager']),
});

app.post('/api/auth/request-access', authRateLimit, (req, res) => {
  const parsed = requestAccessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid application.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const user = {
    id: `usr-${crypto.randomUUID().slice(0, 8)}`,
    email,
    name: parsed.data.name,
    title: parsed.data.title,
    role: parsed.data.requestedRole as StaffRole,
    status: 'pending' as const,
    twoFactorEnabled: false,
    passwordHash: hashPassword(parsed.data.password),
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  persistStore();

  addAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'access_requested',
    resource: `user:${user.id}`,
    details: `Submitted pending access request for role ${user.role}.`,
    ip: getClientIp(req),
  });

  res.status(201).json({
    message: 'Request submitted. A Super Admin must approve your account before login.',
  });
});

app.get('/api/auth/me', requireStaffAuth, (req: AuthedRequest, res) => {
  const user = db.users.find((u) => u.id === req.staffUser!.sub);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/auth/2fa/enroll', requireStaffAuth, (req: AuthedRequest, res) => {
  const user = db.users.find((u) => u.id === req.staffUser!.sub);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const secret = generateBase32Secret();
  user.totpSecret = secret;
  user.twoFactorEnabled = false;
  persistStore();

  res.json({
    secret,
    otpauthUri: buildOtpAuthUri(user.email, secret),
    sampleCurrentCode: generateTotpCode(secret),
  });
});

app.post('/api/auth/2fa/confirm', requireStaffAuth, (req: AuthedRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const user = db.users.find((u) => u.id === req.staffUser!.sub);
  if (!user || !user.totpSecret) {
    res.status(400).json({ error: 'Start 2FA enrollment first.' });
    return;
  }
  if (!verifyTotpCode(user.totpSecret, code)) {
    res.status(400).json({ error: 'Verification code did not match. Try again.' });
    return;
  }
  user.twoFactorEnabled = true;
  persistStore();
  addAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: '2fa_enabled',
    resource: `user:${user.id}`,
    details: 'TOTP two-factor authentication enabled.',
    ip: getClientIp(req),
  });
  res.json({ user: sanitizeUser(user) });
});

// ---------------------------------------------------------------------------
// NEWSROOM DASHBOARD, ARTICLES & EDITORIAL WORKFLOW
// ---------------------------------------------------------------------------

app.get('/api/newsroom/overview', requireStaffAuth, (_req, res) => {
  releaseScheduledArticles();
  const total = db.articles.length;
  const published = db.articles.filter((a) => a.status === 'published').length;
  const drafts = db.articles.filter((a) => a.status === 'draft').length;
  const inReview = db.articles.filter((a) => a.status === 'in_review').length;
  const scheduled = db.articles.filter((a) => a.status === 'scheduled').length;
  const activeJobs = db.pipelineJobs.filter((j) => j.status === 'running' || j.status === 'queued').length;
  const totalViews = db.articles.reduce((sum, a) => sum + a.views, 0);

  const byIndustryMap = new Map<string, { industry: string; count: number; views: number }>();
  for (const a of db.articles) {
    const entry = byIndustryMap.get(a.industry) || { industry: a.industry, count: 0, views: 0 };
    entry.count += 1;
    entry.views += a.views;
    byIndustryMap.set(a.industry, entry);
  }
  const industryBreakdown = Array.from(byIndustryMap.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 8);

  const pendingStaff = db.users.filter((u) => u.status === 'pending').length;

  res.json({
    metrics: {
      total,
      published,
      drafts,
      inReview,
      scheduled,
      activeJobs,
      totalViews,
      pendingStaff,
    },
    industryBreakdown,
    recentJobs: db.pipelineJobs.slice(0, 6),
    recentAudit: db.auditLogs.slice(0, 8),
  });
});

app.get('/api/newsroom/articles', requireStaffAuth, (req, res) => {
  releaseScheduledArticles();
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  let items = [...db.articles];
  if (status !== 'all') {
    items = items.filter((a) => a.status === status);
  }
  items.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  res.json({ articles: items });
});

app.get('/api/newsroom/articles/:id', requireStaffAuth, (req, res) => {
  const article = db.articles.find((a) => a.id === req.params.id);
  if (!article) {
    res.status(404).json({ error: 'Article not found.' });
    return;
  }
  res.json({ article });
});

const updateArticleSchema = z.object({
  title: z.string().trim().min(4).max(200).optional(),
  deck: z.string().trim().min(4).max(500).optional(),
  content: z.string().min(10).max(50000).optional(),
  industry: z.string().optional(),
  keywords: z.array(z.string().trim().max(60)).max(20).optional(),
  isBreaking: z.boolean().optional(),
  isTrending: z.boolean().optional(),
  featuredImage: z.string().max(400).optional(),
  imageCaption: z.string().max(300).optional(),
  acceptSuggestion: z.string().optional(),
  rejectSuggestion: z.string().optional(),
});

app.patch(
  '/api/newsroom/articles/:id',
  requireStaffAuth,
  requireRoles('super_admin', 'editor', 'journalist'),
  (req: AuthedRequest, res) => {
    const article = db.articles.find((a) => a.id === req.params.id);
    if (!article) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    if (
      req.staffUser!.role === 'journalist' &&
      article.authorId !== req.staffUser!.sub &&
      article.status === 'published'
    ) {
      res.status(403).json({ error: 'Only editors can edit published articles by other authors.' });
      return;
    }

    const parsed = updateArticleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.' });
      return;
    }
    const data = parsed.data;
    if (data.title) article.title = data.title;
    if (data.deck) article.deck = data.deck;
    if (data.content) {
      article.content = data.content;
      article.readingTimeMinutes = calculateReadingTime(data.content);
    }
    if (data.industry && (INDUSTRIES as readonly string[]).includes(data.industry)) {
      article.industry = data.industry as Industry;
    }
    if (data.keywords) article.keywords = data.keywords;
    if (typeof data.isBreaking === 'boolean') article.isBreaking = data.isBreaking;
    if (typeof data.isTrending === 'boolean') article.isTrending = data.isTrending;
    if (typeof data.featuredImage === 'string') {
      const trimmed = data.featuredImage.trim();
      if (
        trimmed === '' ||
        trimmed.startsWith('/src/assets/images/') ||
        trimmed.startsWith('https://')
      ) {
        article.featuredImage = trimmed || undefined;
      }
    }
    if (typeof data.imageCaption === 'string') article.imageCaption = data.imageCaption;

    if (article.editingReview && data.acceptSuggestion) {
      if (!article.editingReview.acceptedSuggestions.includes(data.acceptSuggestion)) {
        article.editingReview.acceptedSuggestions.push(data.acceptSuggestion);
      }
      article.editingReview.rejectedSuggestions =
        article.editingReview.rejectedSuggestions.filter((s) => s !== data.acceptSuggestion);
    }
    if (article.editingReview && data.rejectSuggestion) {
      if (!article.editingReview.rejectedSuggestions.includes(data.rejectSuggestion)) {
        article.editingReview.rejectedSuggestions.push(data.rejectSuggestion);
      }
      article.editingReview.acceptedSuggestions =
        article.editingReview.acceptedSuggestions.filter((s) => s !== data.rejectSuggestion);
    }

    article.updatedAt = new Date().toISOString();
    persistStore();

    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'article_updated',
      resource: `article:${article.id}`,
      details: `Updated "${article.title}".`,
      ip: getClientIp(req),
    });

    res.json({ article });
  }
);

app.post(
  '/api/newsroom/articles/:id/publish',
  requireStaffAuth,
  requireRoles('super_admin', 'editor'),
  (req: AuthedRequest, res) => {
    const article = db.articles.find((a) => a.id === req.params.id);
    if (!article) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    article.status = 'published';
    article.publishedAt = new Date().toISOString();
    article.scheduledFor = undefined;
    article.updatedAt = article.publishedAt;
    article.publishChannels = {
      website: true,
      mobileApi: true,
      rss: true,
      publicApi: true,
    };
    persistStore();

    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'article_published',
      resource: `article:${article.id}`,
      details: `Published "${article.title}" to Website, Mobile API, RSS, and Public API.`,
      ip: getClientIp(req),
    });

    res.json({ article });
  }
);

app.post(
  '/api/newsroom/articles/:id/schedule',
  requireStaffAuth,
  requireRoles('super_admin', 'editor'),
  (req: AuthedRequest, res) => {
    const article = db.articles.find((a) => a.id === req.params.id);
    if (!article) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    const scheduledFor = typeof req.body?.scheduledFor === 'string' ? req.body.scheduledFor : '';
    const parsedTime = Date.parse(scheduledFor);
    if (!scheduledFor || Number.isNaN(parsedTime)) {
      res.status(400).json({ error: 'Please provide a valid future date and time.' });
      return;
    }
    article.status = 'scheduled';
    article.scheduledFor = new Date(parsedTime).toISOString();
    article.updatedAt = new Date().toISOString();
    persistStore();

    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'article_scheduled',
      resource: `article:${article.id}`,
      details: `Scheduled "${article.title}" for ${article.scheduledFor}.`,
      ip: getClientIp(req),
    });

    res.json({ article });
  }
);

app.post(
  '/api/newsroom/articles/:id/reject',
  requireStaffAuth,
  requireRoles('super_admin', 'editor'),
  (req: AuthedRequest, res) => {
    const article = db.articles.find((a) => a.id === req.params.id);
    if (!article) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    article.status = 'rejected';
    article.updatedAt = new Date().toISOString();
    persistStore();

    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'article_rejected',
      resource: `article:${article.id}`,
      details: `Returned "${article.title}" as rejected from review queue.`,
      ip: getClientIp(req),
    });

    res.json({ article });
  }
);

app.delete(
  '/api/newsroom/articles/:id',
  requireStaffAuth,
  requireRoles('super_admin', 'editor', 'journalist'),
  (req: AuthedRequest, res) => {
    const idx = db.articles.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    const target = db.articles[idx];
    if (req.staffUser!.role === 'journalist' && target.authorId !== req.staffUser!.sub) {
      res.status(403).json({ error: 'Journalists may only delete their own drafts.' });
      return;
    }
    db.articles.splice(idx, 1);
    persistStore();

    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'article_deleted',
      resource: `article:${target.id}`,
      details: `Deleted article "${target.title}".`,
      ip: getClientIp(req),
    });

    res.json({ deleted: true });
  }
);

// Agent 13: On-demand Translation endpoint
app.post(
  '/api/newsroom/articles/:id/translate',
  requireStaffAuth,
  requireRoles('super_admin', 'editor', 'journalist'),
  async (req: AuthedRequest, res) => {
    const article = db.articles.find((a) => a.id === req.params.id);
    if (!article) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    const language = req.body?.language as LanguageCode;
    if (!TRANSLATION_LANGUAGES.some((l) => l.code === language) || language === 'en') {
      res.status(400).json({ error: 'Select a valid target translation language.' });
      return;
    }
    try {
      const translated = await translateArticleWithGemini(article, language);
      article.translations[language] = translated;
      article.updatedAt = new Date().toISOString();
      persistStore();

      addAuditLog({
        actorId: req.staffUser!.sub,
        actorEmail: req.staffUser!.email,
        actorRole: req.staffUser!.role,
        action: 'article_translated',
        resource: `article:${article.id}`,
        details: `Translated "${article.title}" into ${translated.languageLabel}.`,
        ip: getClientIp(req),
      });

      res.json({ article, translation: translated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Translation failed.';
      res.status(502).json({ error: message });
    }
  }
);

// ---------------------------------------------------------------------------
// 14-AGENT AI NEWSROOM PIPELINE & LIVE SSE STREAM
// ---------------------------------------------------------------------------

const startPipelineSchema = z.object({
  headline: z.string().trim().min(6, 'Headline must be at least 6 characters.').max(200),
  backgroundInfo: z.string().trim().max(4000).optional().default(''),
  keywords: z.array(z.string().trim().max(60)).max(15).optional().default([]),
  referenceSources: z.array(z.string().trim().max(300)).max(12).optional().default([]),
  industryPreference: z.string().trim().max(60).optional(),
  priority: z.enum(['urgent', 'high', 'normal', 'low']).optional().default('normal'),
});

app.post(
  '/api/pipeline/start',
  pipelineRateLimit,
  requireStaffAuth,
  requireRoles('super_admin', 'editor', 'journalist'),
  (req: AuthedRequest, res) => {
    const parsed = startPipelineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pipeline request.' });
      return;
    }
    const staff = db.users.find((u) => u.id === req.staffUser!.sub);
    if (!staff) {
      res.status(404).json({ error: 'Staff record missing.' });
      return;
    }

    const input = parsed.data;
    const now = new Date().toISOString();
    const articleId = `art-${crypto.randomUUID().slice(0, 8)}`;
    const primaryIndustry: Industry =
      input.industryPreference &&
      (INDUSTRIES as readonly string[]).includes(input.industryPreference)
        ? (input.industryPreference as Industry)
        : 'Business';

    const article: ArticleRecord = {
      id: articleId,
      slug: generateUniqueSlug(input.headline),
      title: input.headline,
      deck: 'Autonomous AI newsroom agents are currently researching and drafting this report.',
      content: '',
      industry: primaryIndustry,
      secondaryIndustries: [],
      authorId: staff.id,
      authorName: staff.name,
      authorTitle: staff.title,
      status: 'in_pipeline',
      priority: input.priority,
      isBreaking: input.priority === 'urgent',
      isTrending: false,
      readingTimeMinutes: 4,
      keywords: input.keywords,
      backgroundInfo: input.backgroundInfo,
      referenceSources: input.referenceSources,
      citations: [],
      translations: {},
      views: 0,
      createdAt: now,
      updatedAt: now,
    };

    const job = createPipelineJobRecord(articleId, {
      ...input,
      authorId: staff.id,
      authorName: staff.name,
      authorTitle: staff.title,
    });
    article.pipelineJobId = job.id;
    db.articles.unshift(article);
    persistStore();

    addAuditLog({
      actorId: staff.id,
      actorEmail: staff.email,
      actorRole: staff.role,
      action: 'pipeline_started',
      resource: `job:${job.id}`,
      details: `Launched 14-agent pipeline for "${input.headline}".`,
      ip: getClientIp(req),
    });

    // Launch real async Gemini multi-agent pipeline in background
    void runNewsroomPipeline(
      {
        ...input,
        authorId: staff.id,
        authorName: staff.name,
        authorTitle: staff.title,
      },
      article,
      job,
      (event) => broadcastJobEvent(job.id, event)
    );

    res.status(202).json({ job, article });
  }
);

app.get('/api/pipeline/jobs', requireStaffAuth, (_req, res) => {
  res.json({ jobs: db.pipelineJobs });
});

app.get('/api/pipeline/jobs/:jobId', requireStaffAuth, (req, res) => {
  const job = db.pipelineJobs.find((j) => j.id === req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Pipeline job not found.' });
    return;
  }
  const article = db.articles.find((a) => a.id === job.articleId);
  res.json({ job, article });
});

// SSE live stream (accepts Authorization header OR short-lived query token for EventSource compatibility)
app.get('/api/pipeline/jobs/:jobId/stream', (req, res) => {
  const authHeader = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : queryToken;
  const payload = verifyToken(token);
  if (!payload || payload.purpose !== 'session') {
    res.status(401).json({ error: 'Unauthorized stream request.' });
    return;
  }

  const job = db.pipelineJobs.find((j) => j.id === req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Pipeline job not found.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'job', payload: job })}\n\n`);

  let subs = jobSubscribers.get(job.id);
  if (!subs) {
    subs = new Set();
    jobSubscribers.set(job.id, subs);
  }
  subs.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 15_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    subs?.delete(res);
  });
});

// Firebase-authenticated AI Pipeline & Translation endpoints (Firestore-backed newsroom)
app.post(
  '/api/ai/pipeline/start',
  pipelineRateLimit,
  requireFirebaseOrStaff,
  (req: AuthedRequest, res) => {
    const parsed = startPipelineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pipeline brief.' });
      return;
    }
    const input = parsed.data;
    const authorId = req.staffUser!.sub;
    const authorName = typeof req.body?.authorName === 'string' && req.body.authorName.trim()
      ? req.body.authorName.trim().slice(0, 100)
      : req.staffUser!.name;
    const authorTitle = typeof req.body?.authorTitle === 'string' && req.body.authorTitle.trim()
      ? req.body.authorTitle.trim().slice(0, 100)
      : 'Staff Correspondent';

    const now = new Date().toISOString();
    const articleId = `art-${crypto.randomUUID().slice(0, 8)}`;
    const primaryIndustry: Industry =
      input.industryPreference &&
      (INDUSTRIES as readonly string[]).includes(input.industryPreference)
        ? (input.industryPreference as Industry)
        : 'Business';

    const article: ArticleRecord = {
      id: articleId,
      slug: generateUniqueSlug(input.headline),
      title: input.headline,
      deck: 'Autonomous AI newsroom agents are currently researching and drafting this report.',
      content: '',
      industry: primaryIndustry,
      secondaryIndustries: [],
      authorId,
      authorName,
      authorTitle,
      status: 'in_pipeline',
      priority: input.priority,
      isBreaking: input.priority === 'urgent',
      isTrending: false,
      readingTimeMinutes: 4,
      keywords: input.keywords,
      backgroundInfo: input.backgroundInfo,
      referenceSources: input.referenceSources,
      citations: [],
      translations: {},
      views: 0,
      createdAt: now,
      updatedAt: now,
    };

    const job = createPipelineJobRecord(articleId, {
      ...input,
      authorId,
      authorName,
      authorTitle,
    });
    article.pipelineJobId = job.id;
    db.articles.unshift(article);
    persistStore();

    void runNewsroomPipeline(
      { ...input, authorId, authorName, authorTitle },
      article,
      job,
      (event) => broadcastJobEvent(job.id, event)
    );

    res.status(202).json({ job, article });
  }
);

app.get('/api/ai/pipeline/:jobId/stream', requireFirebaseOrStaff, (req, res) => {
  const job = db.pipelineJobs.find((j) => j.id === req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Pipeline job not found.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'job', payload: job })}\n\n`);

  let subs = jobSubscribers.get(job.id);
  if (!subs) {
    subs = new Set();
    jobSubscribers.set(job.id, subs);
  }
  subs.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 15_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    subs?.delete(res);
  });
});

app.post(
  '/api/ai/translate',
  pipelineRateLimit,
  requireFirebaseOrStaff,
  async (req, res) => {
    const language = req.body?.language as LanguageCode;
    const rawArticle = req.body?.article as ArticleRecord | undefined;
    if (!rawArticle || !rawArticle.title || !rawArticle.content) {
      res.status(400).json({ error: 'Article content is required for translation.' });
      return;
    }
    if (!TRANSLATION_LANGUAGES.some((l) => l.code === language) || language === 'en') {
      res.status(400).json({ error: 'Select a valid target translation language.' });
      return;
    }
    try {
      const translated = await translateArticleWithGemini(rawArticle, language);
      res.json({ translation: translated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Translation failed.';
      res.status(502).json({ error: message });
    }
  }
);

// ---------------------------------------------------------------------------
// AI MEMORY SYSTEM
// ---------------------------------------------------------------------------

app.get('/api/newsroom/memory', requireStaffAuth, (_req, res) => {
  res.json({ entries: db.aiMemory });
});

const memorySchema = z.object({
  type: z.enum([
    'short_term',
    'long_term',
    'semantic',
    'vector_note',
    'knowledge_graph',
    'journalist_preference',
    'editorial_style',
  ]),
  title: z.string().trim().min(3).max(120),
  content: z.string().trim().min(8).max(2000),
  tags: z.array(z.string().trim().max(40)).max(10).optional().default([]),
});

app.post(
  '/api/newsroom/memory',
  requireStaffAuth,
  requireRoles('super_admin', 'editor', 'ai_manager'),
  (req: AuthedRequest, res) => {
    const parsed = memorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid memory entry.' });
      return;
    }
    const entry: MemoryEntry = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      ...parsed.data,
      updatedBy: req.staffUser!.name,
      updatedAt: new Date().toISOString(),
    };
    db.aiMemory.unshift(entry);
    persistStore();

    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'memory_created',
      resource: `memory:${entry.id}`,
      details: `Added ${entry.type} memory "${entry.title}".`,
      ip: getClientIp(req),
    });

    res.status(201).json({ entry });
  }
);

app.delete(
  '/api/newsroom/memory/:id',
  requireStaffAuth,
  requireRoles('super_admin', 'ai_manager'),
  (req: AuthedRequest, res) => {
    const idx = db.aiMemory.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Memory entry not found.' });
      return;
    }
    const removed = db.aiMemory.splice(idx, 1)[0];
    persistStore();
    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'memory_deleted',
      resource: `memory:${removed.id}`,
      details: `Removed memory "${removed.title}".`,
      ip: getClientIp(req),
    });
    res.json({ deleted: true });
  }
);

// ---------------------------------------------------------------------------
// TEAM ACCESS, ADMIN APPROVAL & AUDIT LOGS
// ---------------------------------------------------------------------------

app.get(
  '/api/admin/users',
  requireStaffAuth,
  requireRoles('super_admin'),
  (_req, res) => {
    res.json({ users: db.users.map(sanitizeUser) });
  }
);

app.patch(
  '/api/admin/users/:id',
  requireStaffAuth,
  requireRoles('super_admin'),
  (req: AuthedRequest, res) => {
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Staff user not found.' });
      return;
    }
    const status = req.body?.status;
    const role = req.body?.role;
    if (status && ['pending', 'approved', 'rejected', 'suspended'].includes(status)) {
      if (target.id === req.staffUser!.sub && status !== 'approved') {
        res.status(400).json({ error: 'You cannot suspend or reject your own Super Admin account.' });
        return;
      }
      target.status = status;
    }
    if (role && ['super_admin', 'editor', 'journalist', 'ai_manager'].includes(role)) {
      target.role = role;
    }
    persistStore();

    addAuditLog({
      actorId: req.staffUser!.sub,
      actorEmail: req.staffUser!.email,
      actorRole: req.staffUser!.role,
      action: 'staff_updated',
      resource: `user:${target.id}`,
      details: `Set ${target.email} to role=${target.role}, status=${target.status}.`,
      ip: getClientIp(req),
    });

    res.json({ user: sanitizeUser(target) });
  }
);

app.get(
  '/api/admin/audit-logs',
  requireStaffAuth,
  requireRoles('super_admin', 'ai_manager'),
  (_req, res) => {
    res.json({ logs: db.auditLogs });
  }
);

// Advertising, Advertiser Wallet & Journalist Monetization API
registerAdRoutes(app);

// ---------------------------------------------------------------------------
// VITE DEV MIDDLEWARE / STATIC PRODUCTION FALLBACK
// ---------------------------------------------------------------------------

async function startServer() {
  startAdAutomationScheduler();
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ChronicleAI News Network server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ChronicleAI server:', err);
  process.exit(1);
});
