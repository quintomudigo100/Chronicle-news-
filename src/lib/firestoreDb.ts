import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  calculateReadingTime,
  type AdvertiserProfile,
  type ArticleRecord,
  type AuditLogEntry,
  type MemoryEntry,
  type PipelineJob,
  type PublicArticle,
  type StaffRole,
  type StaffUserPublic,
} from '../types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

const BOOTSTRAP_ADMIN_EMAIL = 'mudigoomondi@gmail.com';
const inFlightStaffProfiles = new Map<string, Promise<StaffUserPublic>>();
const inFlightAdvertiserProfiles = new Map<string, Promise<AdvertiserProfile>>();

function ensureMinLen(raw: string | null | undefined, min: number, fallback: string, max: number): string {
  const trimmed = (raw || '').trim();
  if (trimmed.length >= min) return trimmed.slice(0, max);
  return fallback.slice(0, max);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function cleanId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120) || 'doc-item';
}

function cleanSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 130) || 'article'
  );
}

// ---------------------------------------------------------------------------
// Public Reader Queries (Bounded with limit, zero auth required)
// ---------------------------------------------------------------------------

export async function listPublishedArticlesFromFirestore(): Promise<PublicArticle[]> {
  const path = 'public_articles';
  try {
    const q = query(
      collection(db, path),
      orderBy('publishedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        slug: String(data.slug || d.id),
        title: String(data.title || ''),
        deck: String(data.deck || ''),
        content: String(data.content || ''),
        featuredImage: typeof data.featuredImage === 'string' ? data.featuredImage : undefined,
        imageCaption: typeof data.imageCaption === 'string' ? data.imageCaption : undefined,
        imageAlt: typeof data.imageAlt === 'string' ? data.imageAlt : undefined,
        industry: (data.industry as PublicArticle['industry']) || 'Business',
        secondaryIndustries: Array.isArray(data.secondaryIndustries)
          ? (data.secondaryIndustries as PublicArticle['secondaryIndustries'])
          : [],
        authorId: typeof data.authorId === 'string' ? data.authorId : undefined,
        authorName: String(data.authorName || 'ChronicleAI Desk'),
        authorTitle: String(data.authorTitle || 'Staff Correspondent'),
        isBreaking: Boolean(data.isBreaking),
        isTrending: Boolean(data.isTrending),
        monetizationEnabled: data.monetizationEnabled !== false,
        advertisementCategory: typeof data.advertisementCategory === 'string' ? data.advertisementCategory : undefined,
        adminAdsBlocked: Boolean(data.adminAdsBlocked),
        readingTimeMinutes: Number(data.readingTimeMinutes || 4),
        keywords: Array.isArray(data.keywords) ? (data.keywords as string[]) : [],
        citations: Array.isArray(data.citations) ? (data.citations as PublicArticle['citations']) : [],
        seo: data.seo as PublicArticle['seo'],
        views: Number(data.views || 0),
        publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : undefined,
        translations: (data.translations as PublicArticle['translations']) || {},
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getPublishedArticleBySlugFromFirestore(
  slug: string
): Promise<PublicArticle | null> {
  const path = 'public_articles';
  try {
    const q = query(
      collection(db, path),
      where('slug', '==', slug),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const list = snap.docs.map((d) => d.data() as Record<string, unknown>);
    const data = list[0];
    return {
      id: String(data.id || snap.docs[0].id),
      slug: String(data.slug || slug),
      title: String(data.title || ''),
      deck: String(data.deck || ''),
      content: String(data.content || ''),
      featuredImage: typeof data.featuredImage === 'string' ? data.featuredImage : undefined,
      imageCaption: typeof data.imageCaption === 'string' ? data.imageCaption : undefined,
      imageAlt: typeof data.imageAlt === 'string' ? data.imageAlt : undefined,
      industry: (data.industry as PublicArticle['industry']) || 'Business',
      secondaryIndustries: Array.isArray(data.secondaryIndustries)
        ? (data.secondaryIndustries as PublicArticle['secondaryIndustries'])
        : [],
      authorId: typeof data.authorId === 'string' ? data.authorId : undefined,
      authorName: String(data.authorName || 'ChronicleAI Desk'),
      authorTitle: String(data.authorTitle || 'Staff Correspondent'),
      isBreaking: Boolean(data.isBreaking),
      isTrending: Boolean(data.isTrending),
      monetizationEnabled: data.monetizationEnabled !== false,
      advertisementCategory: typeof data.advertisementCategory === 'string' ? data.advertisementCategory : undefined,
      adminAdsBlocked: Boolean(data.adminAdsBlocked),
      readingTimeMinutes: Number(data.readingTimeMinutes || 4),
      keywords: Array.isArray(data.keywords) ? (data.keywords as string[]) : [],
      citations: Array.isArray(data.citations) ? (data.citations as PublicArticle['citations']) : [],
      seo: data.seo as PublicArticle['seo'],
      views: Number(data.views || 0),
      publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : undefined,
      translations: (data.translations as PublicArticle['translations']) || {},
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Staff Profile & RBAC (PII isolated)
// ---------------------------------------------------------------------------

function mapStaffProfileData(data: Record<string, unknown>, fallbackId: string): StaffUserPublic {
  return {
    id: String(data.uid || fallbackId),
    email: String(data.email || ''),
    name: String(data.name || ''),
    title: String(data.title || ''),
    role: data.role as StaffRole,
    status: data.status as StaffUserPublic['status'],
    twoFactorEnabled: Boolean(data.twoFactorEnabled),
    createdAt: timestampToIso(data.createdAt),
    lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : undefined,
  };
}

export function ensureStaffProfile(fbUser: User): Promise<StaffUserPublic> {
  const existingPromise = inFlightStaffProfiles.get(fbUser.uid);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<StaffUserPublic> => {
    const path = `staff_profiles/${fbUser.uid}`;
    const ref = doc(db, 'staff_profiles', fbUser.uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        return mapStaffProfileData(snap.data() as Record<string, unknown>, fbUser.uid);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    const isBootstrapAdmin =
      fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && fbUser.emailVerified;

    const newProfile = {
      uid: fbUser.uid,
      email: (fbUser.email || '').slice(0, 160),
      name: ensureMinLen(fbUser.displayName || fbUser.email?.split('@')[0], 2, 'Journalist', 100),
      title: isBootstrapAdmin ? 'Editor-in-Chief' : 'Staff Correspondent',
      role: (isBootstrapAdmin ? 'super_admin' : 'journalist') as StaffRole,
      status: (isBootstrapAdmin ? 'approved' : 'pending') as StaffUserPublic['status'],
      twoFactorEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: new Date().toISOString(),
    };

    try {
      await setDoc(ref, newProfile);
    } catch (error) {
      // Handle cross-tab concurrent creation gracefully if document now exists
      try {
        const retrySnap = await getDoc(ref);
        if (retrySnap.exists()) {
          return mapStaffProfileData(retrySnap.data() as Record<string, unknown>, fbUser.uid);
        }
      } catch {
        // Fall through to structured error handling
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      id: newProfile.uid,
      email: newProfile.email,
      name: newProfile.name,
      title: newProfile.title,
      role: newProfile.role,
      status: newProfile.status,
      twoFactorEnabled: false,
      createdAt: new Date().toISOString(),
      lastLoginAt: newProfile.lastLoginAt,
    };
  })().finally(() => {
    inFlightStaffProfiles.delete(fbUser.uid);
  });

  inFlightStaffProfiles.set(fbUser.uid, task);
  return task;
}

export async function listStaffProfiles(): Promise<StaffUserPublic[]> {
  const path = 'staff_profiles';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.uid || d.id),
        email: String(data.email || ''),
        name: String(data.name || ''),
        title: String(data.title || ''),
        role: data.role as StaffRole,
        status: data.status as StaffUserPublic['status'],
        twoFactorEnabled: Boolean(data.twoFactorEnabled),
        createdAt: timestampToIso(data.createdAt),
        lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateStaffProfileAdmin(
  uid: string,
  patch: { role?: StaffRole; status?: StaffUserPublic['status'] }
): Promise<void> {
  const path = `staff_profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'staff_profiles', uid), {
      ...(patch.role ? { role: patch.role } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Newsroom Drafts & Published Sync
// ---------------------------------------------------------------------------

function sanitizeDraftPayload(article: ArticleRecord, isCreate: boolean): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: cleanId(article.id),
    slug: cleanSlug(article.slug || article.title),
    title: ensureMinLen(article.title, 4, 'News Report', 220),
    deck: (article.deck || '').slice(0, 600),
    content: (article.content || '').slice(0, 40000),
    industry: ensureMinLen(article.industry, 2, 'Business', 60),
    secondaryIndustries: (article.secondaryIndustries || []).slice(0, 6),
    authorId: article.authorId.slice(0, 128),
    authorName: ensureMinLen(article.authorName, 2, 'ChronicleAI Desk', 100),
    authorTitle: (article.authorTitle || 'Staff Correspondent').slice(0, 100),
    status: article.status,
    priority: article.priority,
    isBreaking: Boolean(article.isBreaking),
    isTrending: Boolean(article.isTrending),
    monetizationEnabled: article.monetizationEnabled !== false,
    readingTimeMinutes: Math.max(1, Math.min(120, Number(article.readingTimeMinutes || calculateReadingTime(article.content || '')))),
    keywords: (article.keywords || []).slice(0, 20),
    backgroundInfo: (article.backgroundInfo || '').slice(0, 4000),
    referenceSources: (article.referenceSources || []).slice(0, 20),
    citations: (article.citations || []).slice(0, 30),
    translations: article.translations || {},
    views: Math.max(0, Number(article.views || 0)),
    updatedAt: serverTimestamp(),
  };

  if (article.featuredImage) payload.featuredImage = article.featuredImage.slice(0, 400);
  if (article.imageCaption) payload.imageCaption = article.imageCaption.slice(0, 300);
  if (article.imageAlt) payload.imageAlt = article.imageAlt.slice(0, 300);
  if (article.advertisementCategory) payload.advertisementCategory = article.advertisementCategory.slice(0, 60);
  if (typeof article.adminAdsBlocked === 'boolean') payload.adminAdsBlocked = article.adminAdsBlocked;
  if (article.adminAdsBlockReason) payload.adminAdsBlockReason = article.adminAdsBlockReason.slice(0, 300);
  if (article.backgroundContext) payload.backgroundContext = article.backgroundContext.slice(0, 4000);
  if (article.structure) payload.structure = article.structure;
  if (article.seo) payload.seo = article.seo;
  if (article.editingReview) payload.editingReview = article.editingReview;
  if (article.factCheck) payload.factCheck = article.factCheck;
  if (article.compliance) payload.compliance = article.compliance;
  if (article.imageDirection) payload.imageDirection = article.imageDirection;
  if (article.publishChannels) payload.publishChannels = article.publishChannels;
  if (article.publishedAt) payload.publishedAt = article.publishedAt.slice(0, 64);
  if (article.scheduledFor) payload.scheduledFor = article.scheduledFor.slice(0, 64);
  if (article.pipelineJobId) payload.pipelineJobId = article.pipelineJobId.slice(0, 128);
  if (isCreate) payload.createdAt = serverTimestamp();

  return payload;
}

export async function listDraftArticles(): Promise<ArticleRecord[]> {
  const path = 'draft_articles';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        ...(data as unknown as ArticleRecord),
        id: String(data.id || d.id),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
        secondaryIndustries: Array.isArray(data.secondaryIndustries) ? data.secondaryIndustries : [],
        keywords: Array.isArray(data.keywords) ? data.keywords : [],
        referenceSources: Array.isArray(data.referenceSources) ? data.referenceSources : [],
        citations: Array.isArray(data.citations) ? data.citations : [],
        translations: (data.translations as ArticleRecord['translations']) || {},
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveDraftArticle(article: ArticleRecord, isCreate = false): Promise<void> {
  const id = cleanId(article.id);
  const path = `draft_articles/${id}`;
  try {
    const ref = doc(db, 'draft_articles', id);
    if (isCreate) {
      await setDoc(ref, sanitizeDraftPayload({ ...article, id }, true));
    } else {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, sanitizeDraftPayload({ ...article, id }, false));
      } else {
        await setDoc(ref, sanitizeDraftPayload({ ...article, id }, true));
      }
    }
  } catch (error) {
    handleFirestoreError(error, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function publishArticleToFirestore(article: ArticleRecord): Promise<ArticleRecord> {
  const id = cleanId(article.id);
  const nowIso = new Date().toISOString();
  const updated: ArticleRecord = {
    ...article,
    id,
    slug: cleanSlug(article.slug || article.title),
    status: 'published',
    publishedAt: nowIso,
    scheduledFor: undefined,
    updatedAt: nowIso,
    publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
  };

  await saveDraftArticle(updated, false);

  const pubPath = `public_articles/${id}`;
  const pubPayload: Record<string, unknown> = {
    id,
    slug: updated.slug,
    title: ensureMinLen(updated.title, 4, 'ChronicleAI Report', 220),
    deck: ensureMinLen(updated.deck || updated.title, 4, 'ChronicleAI newsroom report.', 600),
    content: ensureMinLen(updated.content, 10, 'Report published by ChronicleAI News Network.', 40000),
    industry: ensureMinLen(updated.industry, 2, 'Business', 60),
    secondaryIndustries: (updated.secondaryIndustries || []).slice(0, 6),
    authorId: updated.authorId.slice(0, 128),
    authorName: ensureMinLen(updated.authorName, 2, 'ChronicleAI Desk', 100),
    authorTitle: (updated.authorTitle || 'Staff Correspondent').slice(0, 100),
    isBreaking: Boolean(updated.isBreaking),
    isTrending: Boolean(updated.isTrending),
    monetizationEnabled: updated.monetizationEnabled !== false,
    readingTimeMinutes: Math.max(1, Math.min(120, Number(updated.readingTimeMinutes || 4))),
    keywords: (updated.keywords || []).slice(0, 20),
    citations: (updated.citations || []).slice(0, 30),
    views: Math.max(0, Number(updated.views || 0)),
    publishedAt: nowIso,
    updatedAt: serverTimestamp(),
    translations: updated.translations || {},
  };
  if (updated.featuredImage) pubPayload.featuredImage = updated.featuredImage.slice(0, 400);
  if (updated.imageCaption) pubPayload.imageCaption = updated.imageCaption.slice(0, 300);
  if (updated.imageAlt) pubPayload.imageAlt = updated.imageAlt.slice(0, 300);
  if (updated.advertisementCategory) pubPayload.advertisementCategory = updated.advertisementCategory.slice(0, 60);
  if (typeof updated.adminAdsBlocked === 'boolean') pubPayload.adminAdsBlocked = updated.adminAdsBlocked;
  if (updated.seo) pubPayload.seo = updated.seo;

  try {
    await setDoc(doc(db, 'public_articles', id), pubPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pubPath);
  }

  return updated;
}

export async function updateArticleMonetizationInFirestore(
  article: ArticleRecord,
  patch: { monetizationEnabled: boolean; advertisementCategory: string }
): Promise<void> {
  const id = cleanId(article.id);
  const draftPath = `draft_articles/${id}`;
  const updateBody = {
    monetizationEnabled: Boolean(patch.monetizationEnabled),
    advertisementCategory: ensureMinLen(patch.advertisementCategory, 2, article.industry || 'Business', 60),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'draft_articles', id), updateBody);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, draftPath);
  }

  if (article.status === 'published') {
    const pubPath = `public_articles/${id}`;
    try {
      const pubRef = doc(db, 'public_articles', id);
      const snap = await getDoc(pubRef);
      if (snap.exists()) {
        await updateDoc(pubRef, updateBody);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, pubPath);
    }
  }
}

export async function deleteArticleFromFirestore(articleId: string): Promise<void> {
  const id = cleanId(articleId);
  try {
    await deleteDoc(doc(db, 'draft_articles', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `draft_articles/${id}`);
  }
  try {
    const pubRef = doc(db, 'public_articles', id);
    const snap = await getDoc(pubRef);
    if (snap.exists()) {
      await deleteDoc(pubRef);
    }
  } catch {
    // Public doc may not exist for unpublished drafts
  }
}

// ---------------------------------------------------------------------------
// Pipeline Jobs, AI Memory & Audit Logs
// ---------------------------------------------------------------------------

export async function listPipelineJobsFromFirestore(): Promise<PipelineJob[]> {
  const path = 'pipeline_jobs';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        ...(data as unknown as PipelineJob),
        id: String(data.id || d.id),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
        steps: Array.isArray(data.steps) ? (data.steps as PipelineJob['steps']) : [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertPipelineJobToFirestore(job: PipelineJob): Promise<void> {
  const id = cleanId(job.id);
  const path = `pipeline_jobs/${id}`;
  const ref = doc(db, 'pipeline_jobs', id);
  const basePayload: Record<string, unknown> = {
    id,
    articleId: cleanId(job.articleId),
    headline: job.headline.slice(0, 220),
    priority: job.priority,
    requestedBy: job.requestedBy.slice(0, 128),
    requestedByName: job.requestedByName.slice(0, 100),
    status: job.status,
    steps: job.steps.slice(0, 20),
    updatedAt: serverTimestamp(),
  };
  if (job.industryPreference) basePayload.industryPreference = job.industryPreference.slice(0, 60);
  if (job.error) basePayload.error = job.error.slice(0, 1000);
  if (job.completedAt) basePayload.completedAt = job.completedAt.slice(0, 64);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, basePayload);
    } else {
      await setDoc(ref, { ...basePayload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listAiMemoryFromFirestore(): Promise<MemoryEntry[]> {
  const path = 'ai_memory';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        type: data.type as MemoryEntry['type'],
        title: String(data.title || ''),
        content: String(data.content || ''),
        tags: Array.isArray(data.tags) ? (data.tags as string[]) : [],
        updatedBy: String(data.updatedBy || 'Editorial Desk'),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAiMemoryToFirestore(entry: MemoryEntry): Promise<void> {
  const id = cleanId(entry.id);
  const path = `ai_memory/${id}`;
  try {
    await setDoc(doc(db, 'ai_memory', id), {
      id,
      type: entry.type,
      title: entry.title.slice(0, 140),
      content: entry.content.slice(0, 2000),
      tags: (entry.tags || []).slice(0, 15),
      updatedBy: entry.updatedBy.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAiMemoryFromFirestore(id: string): Promise<void> {
  const safeId = cleanId(id);
  try {
    await deleteDoc(doc(db, 'ai_memory', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ai_memory/${safeId}`);
  }
}

export async function writeAuditLogToFirestore(entry: {
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resource: string;
  details: string;
}): Promise<void> {
  const id = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `audit_logs/${id}`;
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      actorUid: entry.actorUid.slice(0, 128),
      actorEmail: entry.actorEmail.slice(0, 160),
      actorRole: entry.actorRole.slice(0, 40),
      action: entry.action.slice(0, 80),
      resource: entry.resource.slice(0, 140),
      details: entry.details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listAuditLogsFromFirestore(): Promise<AuditLogEntry[]> {
  const path = 'audit_logs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        actorId: String(data.actorUid || ''),
        actorEmail: String(data.actorEmail || ''),
        actorRole: String(data.actorRole || ''),
        action: String(data.action || ''),
        resource: String(data.resource || ''),
        details: String(data.details || ''),
        ip: 'cloud',
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// One-time seeding triggered strictly by Super Admin action (guarded by sentinel doc)
export async function seedNewsroomEditionIfNeeded(adminUid: string): Promise<boolean> {
  const sentinelRef = doc(db, 'meta', 'seed_v1');
  try {
    const sentinel = await getDoc(sentinelRef);
    if (sentinel.exists()) return false;
  } catch {
    // Proceed only if Super Admin can read/create sentinel
  }

  const res = await fetch('/api/public/articles?limit=12');
  if (!res.ok) return false;
  const data = (await res.json()) as { articles: PublicArticle[] };
  const seedArticles = (data.articles || []).slice(0, 10);

  for (const pub of seedArticles) {
    const draftRecord: ArticleRecord = {
      ...pub,
      authorId: adminUid,
      status: 'published',
      priority: pub.isBreaking ? 'urgent' : 'normal',
      backgroundInfo: '',
      referenceSources: [],
      createdAt: pub.publishedAt || new Date().toISOString(),
      updatedAt: pub.publishedAt || new Date().toISOString(),
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    };
    await publishArticleToFirestore(draftRecord);
  }

  try {
    await setDoc(sentinelRef, {
      seeded: true,
      seededBy: adminUid,
      seededAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'meta/seed_v1');
  }
  return true;
}

// ---------------------------------------------------------------------------
// Advertiser Profile Persistence (Owner & Super Admin isolated)
// ---------------------------------------------------------------------------

function mapAdvertiserProfileData(data: Record<string, unknown>, fallbackUid: string): AdvertiserProfile {
  return {
    uid: String(data.uid || fallbackUid),
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    companyName: String(data.companyName || ''),
    phone: String(data.phone || ''),
    website: String(data.website || ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export function ensureAdvertiserProfile(fbUser: User): Promise<AdvertiserProfile> {
  const existingPromise = inFlightAdvertiserProfiles.get(fbUser.uid);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<AdvertiserProfile> => {
    const path = `advertiser_profiles/${fbUser.uid}`;
    const ref = doc(db, 'advertiser_profiles', fbUser.uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        return mapAdvertiserProfileData(snap.data() as Record<string, unknown>, fbUser.uid);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    const displayName = ensureMinLen(
      fbUser.displayName || fbUser.email?.split('@')[0],
      2,
      'Advertiser',
      100
    );
    const email = (fbUser.email || '').slice(0, 160);
    try {
      await setDoc(ref, {
        uid: fbUser.uid,
        email,
        displayName,
        companyName: '',
        phone: '',
        website: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        const retrySnap = await getDoc(ref);
        if (retrySnap.exists()) {
          return mapAdvertiserProfileData(retrySnap.data() as Record<string, unknown>, fbUser.uid);
        }
      } catch {
        // Fall through to structured error handling
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    const now = new Date().toISOString();
    return {
      uid: fbUser.uid,
      email,
      displayName,
      companyName: '',
      phone: '',
      website: '',
      createdAt: now,
      updatedAt: now,
    };
  })().finally(() => {
    inFlightAdvertiserProfiles.delete(fbUser.uid);
  });

  inFlightAdvertiserProfiles.set(fbUser.uid, task);
  return task;
}

export async function updateAdvertiserProfileInFirestore(
  uid: string,
  patch: { displayName: string; companyName: string; phone: string; website: string }
): Promise<void> {
  const path = `advertiser_profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'advertiser_profiles', uid), {
      displayName: patch.displayName.slice(0, 100),
      companyName: patch.companyName.slice(0, 120),
      phone: patch.phone.slice(0, 40),
      website: patch.website.slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
