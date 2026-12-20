import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  LayoutDashboard,
  PenSquare,
  Activity,
  FileText,
  Brain,
  Users,
  ShieldAlert,
  LogOut,
  Plus,
  Trash2,
  Database,
  DollarSign,
  Megaphone,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { format } from 'date-fns';
import {
  INDUSTRIES,
  type ArticleRecord,
  type AuditLogEntry,
  type MemoryEntry,
  type MemoryType,
  type PipelineJob,
  type PriorityLevel,
  type StaffRole,
  type StaffUserPublic,
} from '../../types.ts';
import { auth } from '../../lib/firebase.ts';
import {
  addAiMemoryToFirestore,
  deleteAiMemoryFromFirestore,
  listAiMemoryFromFirestore,
  listAuditLogsFromFirestore,
  listDraftArticles,
  listPipelineJobsFromFirestore,
  listStaffProfiles,
  saveDraftArticle,
  seedNewsroomEditionIfNeeded,
  updateStaffProfileAdmin,
  upsertPipelineJobToFirestore,
  writeAuditLogToFirestore,
} from '../../lib/firestoreDb.ts';
import { PipelineMonitorView } from './PipelineMonitorView.tsx';
import { ArticleEditorView } from './ArticleEditorView.tsx';
import { JournalistMonetizationView } from './JournalistMonetizationView.tsx';
import { AdminAdsView } from './AdminAdsView.tsx';

interface NewsroomPortalProps {
  user: StaffUserPublic;
  initialSection?: string | null;
  onSignOut: () => void;
  onExitToPublic: () => void;
}

type Section =
  | 'overview'
  | 'create'
  | 'pipeline'
  | 'drafts'
  | 'monetization'
  | 'ads_admin'
  | 'memory'
  | 'team'
  | 'audit';

function resolveAllowedSection(requested: string | null | undefined, role: StaffRole): Section {
  if (!requested) return 'overview';
  const valid: Section[] = [
    'overview',
    'create',
    'pipeline',
    'drafts',
    'monetization',
    'ads_admin',
    'memory',
    'team',
    'audit',
  ];
  if (!valid.includes(requested as Section)) return 'overview';
  const s = requested as Section;
  if (s === 'create' && !['super_admin', 'editor', 'journalist'].includes(role)) return 'overview';
  if (s === 'monetization' && !['super_admin', 'editor', 'journalist'].includes(role)) return 'overview';
  if (s === 'ads_admin' && role !== 'super_admin') return 'overview';
  if (s === 'team' && role !== 'super_admin') return 'overview';
  if (s === 'audit' && !['super_admin', 'ai_manager'].includes(role)) return 'overview';
  return s;
}

export function NewsroomPortal({
  user,
  initialSection,
  onSignOut,
  onExitToPublic,
}: NewsroomPortalProps) {
  const [section, setSection] = useState<Section>(() => resolveAllowedSection(initialSection, user.role));

  useEffect(() => {
    if (initialSection) {
      setSection(resolveAllowedSection(initialSection, user.role));
    }
  }, [initialSection, user.role]);
  const [articles, setArticles] = useState<ArticleRecord[]>([]);
  const [draftFilter, setDraftFilter] = useState('all');
  const [jobs, setJobs] = useState<PipelineJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const [memory, setMemory] = useState<MemoryEntry[]>([]);
  const [staffList, setStaffList] = useState<StaffUserPublic[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Create article brief form
  const [headline, setHeadline] = useState('');
  const [backgroundInfo, setBackgroundInfo] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [sourcesText, setSourcesText] = useState('');
  const [industryPreference, setIndustryPreference] = useState('Cryptocurrency');
  const [priority, setPriority] = useState<PriorityLevel>('normal');
  const [launching, setLaunching] = useState(false);

  // AI Memory form
  const [memType, setMemType] = useState<MemoryType>('editorial_style');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [draftsData, jobsData, memData] = await Promise.all([
        listDraftArticles(),
        listPipelineJobsFromFirestore(),
        listAiMemoryFromFirestore(),
      ]);
      setArticles(draftsData);
      setJobs(jobsData);
      setMemory(memData);

      if (user.role === 'super_admin') {
        const usersData = await listStaffProfiles();
        setStaffList(usersData);
      }
      if (user.role === 'super_admin' || user.role === 'ai_manager') {
        const logsData = await listAuditLogsFromFirestore();
        setAuditLogs(logsData);
      }
    } catch (err) {
      setError((err as Error).message || 'Failed to load newsroom data from Firestore.');
    }
  }, [user.role]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSeedEdition = async () => {
    setSeeding(true);
    setError('');
    setNotice('');
    try {
      const didSeed = await seedNewsroomEditionIfNeeded(user.id);
      if (didSeed) {
        await writeAuditLogToFirestore({
          actorUid: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: 'edition_seeded',
          resource: 'meta:seed_v1',
          details: 'Imported initial broadsheet edition into Firestore.',
        });
        setNotice('Initial broadsheet edition synced to Firestore.');
      } else {
        setNotice('Initial broadsheet edition was already synced.');
      }
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSeeding(false);
    }
  };

  const handleLaunchPipeline = async (e: FormEvent) => {
    e.preventDefault();
    setLaunching(true);
    setError('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Authentication expired. Sign in again.');

      const keywords = keywordsText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const referenceSources = sourcesText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch('/api/ai/pipeline/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          headline,
          backgroundInfo,
          keywords,
          referenceSources,
          industryPreference,
          priority,
          authorName: user.name,
          authorTitle: user.title,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start pipeline.');

      await saveDraftArticle(data.article as ArticleRecord, true);
      await upsertPipelineJobToFirestore(data.job as PipelineJob);
      await writeAuditLogToFirestore({
        actorUid: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'pipeline_started',
        resource: `job:${data.job.id}`,
        details: `Launched 14-agent pipeline for "${headline}".`,
      });

      setJobs((prev) => [data.job, ...prev]);
      setArticles((prev) => [data.article, ...prev]);
      setSelectedJobId(data.job.id);
      setHeadline('');
      setBackgroundInfo('');
      setKeywordsText('');
      setSourcesText('');
      setSection('pipeline');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLaunching(false);
    }
  };

  const handleAddMemory = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const entry: MemoryEntry = {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: memType,
        title: memTitle.trim(),
        content: memContent.trim(),
        tags: [],
        updatedBy: user.name,
        updatedAt: new Date().toISOString(),
      };
      await addAiMemoryToFirestore(entry);
      await writeAuditLogToFirestore({
        actorUid: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'memory_created',
        resource: `memory:${entry.id}`,
        details: `Added ${entry.type} memory "${entry.title}".`,
      });
      setMemory((prev) => [entry, ...prev]);
      setMemTitle('');
      setMemContent('');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDeleteMemory = async (id: string, title: string) => {
    try {
      await deleteAiMemoryFromFirestore(id);
      await writeAuditLogToFirestore({
        actorUid: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'memory_deleted',
        resource: `memory:${id}`,
        details: `Removed memory "${title}".`,
      });
      setMemory((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleUpdateStaff = async (
    staffId: string,
    email: string,
    patch: { status?: StaffUserPublic['status']; role?: StaffRole }
  ) => {
    try {
      await updateStaffProfileAdmin(staffId, patch);
      await writeAuditLogToFirestore({
        actorUid: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'staff_updated',
        resource: `staff:${staffId}`,
        details: `Updated ${email} permissions.`,
      });
      setStaffList((prev) =>
        prev.map((u) => (u.id === staffId ? { ...u, ...patch } : u))
      );
    } catch (err) {
      setError((err as Error).message);
    }
  };

  // Compute Overview metrics client-side from bounded Firestore reads
  const totalArticles = articles.length;
  const publishedCount = articles.filter((a) => a.status === 'published').length;
  const reviewDraftCount = articles.filter((a) => a.status === 'in_review' || a.status === 'draft').length;
  const totalViews = articles.reduce((sum, a) => sum + (a.views || 0), 0);

  const industryMap = new Map<string, { industry: string; views: number }>();
  for (const a of articles) {
    const prev = industryMap.get(a.industry) || { industry: a.industry, views: 0 };
    prev.views += a.views || 0;
    industryMap.set(a.industry, prev);
  }
  const industryBreakdown = Array.from(industryMap.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 8);

  const navItems: Array<{ id: Section; label: string; icon: typeof LayoutDashboard; show: boolean }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, show: true },
    {
      id: 'create',
      label: 'Create Article',
      icon: PenSquare,
      show: ['super_admin', 'editor', 'journalist'].includes(user.role),
    },
    { id: 'pipeline', label: 'Pipeline Monitor', icon: Activity, show: true },
    { id: 'drafts', label: 'Drafts & Desk', icon: FileText, show: true },
    {
      id: 'monetization',
      label: 'Monetization',
      icon: DollarSign,
      show: ['super_admin', 'editor', 'journalist'].includes(user.role),
    },
    {
      id: 'ads_admin',
      label: 'Ad Revenue & Payouts',
      icon: Megaphone,
      show: user.role === 'super_admin',
    },
    { id: 'memory', label: 'AI Memory', icon: Brain, show: true },
    { id: 'team', label: 'Team & Access', icon: Users, show: user.role === 'super_admin' },
    {
      id: 'audit',
      label: 'Audit Logs',
      icon: ShieldAlert,
      show: user.role === 'super_admin' || user.role === 'ai_manager',
    },
  ];

  const editingArticle = editingArticleId
    ? articles.find((a) => a.id === editingArticleId) || null
    : null;

  const filteredArticles =
    draftFilter === 'all' ? articles : articles.filter((a) => a.status === draftFilter);

  return (
    <div className="min-h-screen bg-[#F5F2EC] flex flex-col lg:flex-row">
      <aside className="lg:w-64 bg-[var(--color-ink)] text-[#EDE7DC] flex flex-col shrink-0">
        <div className="px-6 py-5 border-b border-white/10">
          <p className="font-[var(--font-display)] text-xl font-bold text-white">
            ChronicleAI
          </p>
          <p className="text-xs text-white/60 mt-0.5">Editorial Newsroom</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== 'drafts') setEditingArticleId(null);
                    setSection(item.id);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded transition-colors ${
                    active
                      ? 'bg-white/12 text-white'
                      : 'text-white/70 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div>
            <p className="font-semibold text-white truncate">{user.name}</p>
            <p className="text-white/60 capitalize">{user.role.replace('_', ' ')}</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExitToPublic}
              className="text-white/70 hover:text-white underline underline-offset-2"
            >
              Public site
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1 text-white/70 hover:text-white"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <header className="bg-white border-b border-[var(--color-rule)] px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <p className="text-sm font-semibold text-[var(--color-ink)] truncate">
            Newsroom / {navItems.find((n) => n.id === section)?.label}
          </p>
          <div className="flex items-center gap-3 shrink-0">
            {user.role === 'super_admin' && articles.length === 0 && (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedEdition()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[var(--color-lapis)] text-[var(--color-lapis)] rounded hover:bg-[#F1F5FA] whitespace-nowrap disabled:opacity-60"
              >
                <Database className="w-3.5 h-3.5" />
                {seeding ? 'Syncing…' : 'Sync Initial Edition'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadAll()}
              className="px-3 py-1.5 text-xs font-medium border border-[var(--color-rule)] rounded hover:border-[var(--color-ink)] whitespace-nowrap"
            >
              Refresh
            </button>
            {['super_admin', 'editor', 'journalist'].includes(user.role) && (
              <button
                type="button"
                onClick={() => {
                  setEditingArticleId(null);
                  setSection('create');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[var(--color-ink)] text-white rounded hover:bg-[#2E2925] whitespace-nowrap"
              >
                New Article
              </button>
            )}
          </div>
        </header>

        <div className="p-6 lg:p-8 max-w-[1320px] space-y-6">
          {error && (
            <div className="p-3 bg-[#FAF1F1] border border-[var(--color-crimson)]/40 text-xs text-[var(--color-crimson)]">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 bg-[#EFF6F1] border border-[#2F6846]/30 text-xs text-[#1F4B31]">
              {notice}
            </div>
          )}

          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Articles', value: totalArticles },
                  { label: 'Published', value: publishedCount },
                  { label: 'In Review & Drafts', value: reviewDraftCount },
                  { label: 'Recorded Reads', value: totalViews.toLocaleString() },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white border border-[var(--color-rule)] p-5">
                    <p className="text-xs font-medium text-[var(--color-ink-muted)]">{kpi.label}</p>
                    <p className="mt-2 font-[var(--font-display)] text-3xl font-bold tabular-nums text-[var(--color-ink)]">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              {user.role === 'super_admin' && articles.length === 0 && (
                <div className="bg-white border border-[var(--color-rule)] p-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 max-w-xl">
                    <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                      Firestore newsroom is ready
                    </h2>
                    <p className="text-xs text-[var(--color-ink-muted)]">
                      Import the starter broadsheet edition once into Firestore so editors can review, translate, and update every report directly in the cloud database.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeedEdition()}
                    className="px-4 py-2 text-xs font-semibold bg-[var(--color-ink)] text-white rounded hover:bg-[#2E2925] disabled:opacity-60 whitespace-nowrap"
                  >
                    {seeding ? 'Syncing edition…' : 'Sync Initial Edition'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 bg-white border border-[var(--color-rule)] p-6">
                  <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)] mb-4">
                    Readership by Industry Beat
                  </h2>
                  {industryBreakdown.length === 0 ? (
                    <p className="text-xs text-[var(--color-ink-muted)] py-16 text-center">
                      Sync the initial edition or publish an article to display readership analytics.
                    </p>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={industryBreakdown}>
                          <XAxis dataKey="industry" tick={{ fontSize: 11, fill: '#5C554C' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#5C554C' }} />
                          <Tooltip />
                          <Bar dataKey="views" fill="#171412" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 bg-white border border-[var(--color-rule)] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                      Recent Pipeline Jobs
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('pipeline')}
                      className="text-xs font-medium text-[var(--color-lapis)] hover:underline"
                    >
                      Open monitor
                    </button>
                  </div>
                  {jobs.length === 0 ? (
                    <p className="text-xs text-[var(--color-ink-muted)] py-6">
                      No AI generation jobs run yet. Create a headline to start the 14-agent newsroom pipeline.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--color-rule)]">
                      {jobs.slice(0, 6).map((j) => (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => {
                            setSelectedJobId(j.id);
                            setSection('pipeline');
                          }}
                          className="w-full text-left py-3 hover:bg-[var(--color-paper)]"
                        >
                          <p className="text-sm font-semibold text-[var(--color-ink)] truncate">
                            {j.headline}
                          </p>
                          <p className="text-xs font-mono tabular-nums text-[var(--color-ink-muted)] mt-0.5">
                            {j.status} · {format(new Date(j.createdAt), 'MMM d, HH:mm')}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {section === 'create' && (
            <form
              onSubmit={(e) => void handleLaunchPipeline(e)}
              className="max-w-3xl bg-white border border-[var(--color-rule)] p-6 lg:p-8 space-y-5"
            >
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
                  Start AI Newsroom Pipeline
                </h1>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                  Enter a headline and reporting brief. All 14 agents will research via live web search, verify sources, build the outline, draft prose, classify, check SEO/compliance, and store the draft in Firestore for your approval.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                  Article Headline
                </label>
                <input
                  required
                  minLength={6}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Bitcoin adoption increases among African businesses"
                  className="w-full px-3.5 py-2.5 border border-[var(--color-rule)] rounded text-base font-[var(--font-display)] focus:outline-none focus:border-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                  Background Information & Reporting Angle
                </label>
                <textarea
                  rows={4}
                  value={backgroundInfo}
                  onChange={(e) => setBackgroundInfo(e.target.value)}
                  placeholder="Context, key regions, organizations to focus on, or policy events to verify..."
                  className="w-full px-3.5 py-2 border border-[var(--color-rule)] rounded text-sm focus:outline-none focus:border-[var(--color-ink)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                    Keywords (comma-separated)
                  </label>
                  <input
                    value={keywordsText}
                    onChange={(e) => setKeywordsText(e.target.value)}
                    placeholder="Bitcoin, cross-border payments, Africa, fintech"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm focus:outline-none focus:border-[var(--color-ink)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                    Industry Preference
                  </label>
                  <select
                    value={industryPreference}
                    onChange={(e) => setIndustryPreference(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                  >
                    {INDUSTRIES.map((ind) => (
                      <option key={ind} value={ind}>
                        {ind}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                    Reference Sources (one URL per line)
                  </label>
                  <textarea
                    rows={2}
                    value={sourcesText}
                    onChange={(e) => setSourcesText(e.target.value)}
                    placeholder="https://www.imf.org/..."
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-xs font-mono focus:outline-none focus:border-[var(--color-ink)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                    Priority Level
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                  >
                    <option value="urgent">Urgent (Breaking)</option>
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={launching}
                  className="px-6 py-3 bg-[var(--color-ink)] text-white text-sm font-semibold rounded hover:bg-[#2F2A26] disabled:opacity-60 transition-colors"
                >
                  {launching ? 'Starting agents…' : 'Generate Article with AI Agents'}
                </button>
              </div>
            </form>
          )}

          {section === 'pipeline' && (
            <PipelineMonitorView
              jobs={jobs}
              selectedJobId={selectedJobId}
              onSelectJob={setSelectedJobId}
              onJobUpdated={(updatedJob, completedArticle) => {
                setJobs((prev) =>
                  prev.map((j) => (j.id === updatedJob.id ? updatedJob : j))
                );
                if (completedArticle) {
                  setArticles((prev) => {
                    const exists = prev.some((a) => a.id === completedArticle.id);
                    return exists
                      ? prev.map((a) => (a.id === completedArticle.id ? completedArticle : a))
                      : [completedArticle, ...prev];
                  });
                }
              }}
              onOpenArticle={(articleId) => {
                setEditingArticleId(articleId);
                setSection('drafts');
              }}
            />
          )}

          {section === 'drafts' && (
            editingArticle ? (
              <ArticleEditorView
                article={editingArticle}
                currentUser={user}
                onBack={() => setEditingArticleId(null)}
                onArticleChange={(updated) =>
                  setArticles((prev) =>
                    prev.map((a) => (a.id === updated.id ? updated : a))
                  )
                }
                onDeleted={(deletedId) => {
                  setArticles((prev) => prev.filter((a) => a.id !== deletedId));
                  setEditingArticleId(null);
                }}
              />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[var(--color-rule)] w-fit rounded">
                  {[
                    ['all', 'All'],
                    ['in_review', 'In review'],
                    ['draft', 'Drafts'],
                    ['in_pipeline', 'Running'],
                    ['scheduled', 'Scheduled'],
                    ['published', 'Published'],
                    ['rejected', 'Rejected'],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDraftFilter(val)}
                      className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                        draftFilter === val
                          ? 'bg-[var(--color-ink)] text-white'
                          : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[var(--color-rule)] text-xs font-semibold text-[var(--color-ink-muted)] bg-[var(--color-paper)]">
                        <th className="py-3 px-4">Headline</th>
                        <th className="py-3 px-4">Industry</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Author</th>
                        <th className="py-3 px-4 text-right">Reads</th>
                        <th className="py-3 px-4 text-right">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-rule)]">
                      {filteredArticles.map((art) => (
                        <tr
                          key={art.id}
                          onClick={() => setEditingArticleId(art.id)}
                          className="hover:bg-[var(--color-paper)] cursor-pointer"
                        >
                          <td className="py-3.5 px-4 font-medium text-[var(--color-ink)] max-w-md truncate">
                            {art.title}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[var(--color-ink-muted)] whitespace-nowrap">
                            {art.industry}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono text-[var(--color-ink)] whitespace-nowrap">
                            {art.status.replace('_', ' ')}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[var(--color-ink-muted)] whitespace-nowrap">
                            {art.authorName}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-right">
                            {(art.views || 0).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-right text-[var(--color-ink-muted)] whitespace-nowrap">
                            {format(new Date(art.updatedAt), 'MMM d, HH:mm')}
                          </td>
                        </tr>
                      ))}
                      {filteredArticles.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-xs text-[var(--color-ink-muted)]">
                            No articles match this status filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}

          {section === 'monetization' && (
            <JournalistMonetizationView
              currentUser={user}
              articles={articles}
              onArticleChange={(updated) =>
                setArticles((prev) =>
                  prev.map((a) => (a.id === updated.id ? updated : a))
                )
              }
            />
          )}

          {section === 'ads_admin' && user.role === 'super_admin' && (
            <AdminAdsView
              articles={articles}
              onArticleChange={(updated) =>
                setArticles((prev) =>
                  prev.map((a) => (a.id === updated.id ? updated : a))
                )
              }
            />
          )}

          {section === 'memory' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white border border-[var(--color-rule)] divide-y divide-[var(--color-rule)]">
                <div className="px-6 py-4 border-b border-[var(--color-rule)]">
                  <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                    Active Newsroom Memory
                  </h2>
                  <p className="text-xs text-[var(--color-ink-muted)] mt-0.5">
                    Persistent editorial directives stored in Firestore.
                  </p>
                </div>
                {memory.length === 0 ? (
                  <p className="p-6 text-xs text-[var(--color-ink-muted)]">
                    No memory rules stored yet. Add your first editorial style directive on the right.
                  </p>
                ) : (
                  memory.map((entry) => (
                    <div key={entry.id} className="p-5 flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-xs font-mono text-[var(--color-crimson)]">
                          {entry.type.replace(/_/g, ' ')}
                        </p>
                        <h3 className="text-sm font-semibold text-[var(--color-ink)]">
                          {entry.title}
                        </h3>
                        <p className="text-xs text-[var(--color-ink-muted)] leading-relaxed">
                          {entry.content}
                        </p>
                      </div>
                      {(user.role === 'super_admin' || user.role === 'ai_manager') && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMemory(entry.id, entry.title)}
                          aria-label={`Delete ${entry.title}`}
                          className="p-1.5 text-[var(--color-ink-muted)] hover:text-[var(--color-crimson)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              {['super_admin', 'editor', 'ai_manager'].includes(user.role) && (
                <form
                  onSubmit={(e) => void handleAddMemory(e)}
                  className="lg:col-span-5 bg-white border border-[var(--color-rule)] p-6 space-y-4 h-fit"
                >
                  <h3 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                    Add Memory Rule
                  </h3>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                      Memory Category
                    </label>
                    <select
                      value={memType}
                      onChange={(e) => setMemType(e.target.value as MemoryType)}
                      className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                    >
                      <option value="editorial_style">Editorial style memory</option>
                      <option value="journalist_preference">Journalist preference memory</option>
                      <option value="short_term">Short-term memory</option>
                      <option value="long_term">Long-term memory</option>
                      <option value="semantic">Semantic memory</option>
                      <option value="vector_note">Vector memory note</option>
                      <option value="knowledge_graph">Knowledge graph memory</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                      Title
                    </label>
                    <input
                      required
                      value={memTitle}
                      onChange={(e) => setMemTitle(e.target.value)}
                      className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1">
                      Directive / Context
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={memContent}
                      onChange={(e) => setMemContent(e.target.value)}
                      className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--color-ink)] text-white text-xs font-semibold rounded"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save to Memory
                  </button>
                </form>
              )}
            </div>
          )}

          {section === 'team' && user.role === 'super_admin' && (
            <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-semibold text-[var(--color-ink-muted)]">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)]">
                  {staffList.map((member) => (
                    <tr key={member.id}>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-[var(--color-ink)]">{member.name}</p>
                        <p className="text-xs text-[var(--color-ink-muted)]">{member.email}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={member.role}
                          onChange={(e) =>
                            void handleUpdateStaff(member.id, member.email, {
                              role: e.target.value as StaffRole,
                            })
                          }
                          className="px-2 py-1 border border-[var(--color-rule)] rounded text-xs bg-white"
                        >
                          <option value="super_admin">Super Admin</option>
                          <option value="editor">Editor</option>
                          <option value="journalist">Journalist</option>
                          <option value="ai_manager">AI Manager</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono">{member.status}</td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        {member.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateStaff(member.id, member.email, { status: 'approved' })
                            }
                            className="px-2.5 py-1 text-xs font-semibold bg-[#1F6A3B] text-white rounded"
                          >
                            Approve
                          </button>
                        )}
                        {member.id !== user.id && member.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateStaff(member.id, member.email, { status: 'suspended' })
                            }
                            className="px-2.5 py-1 text-xs font-semibold border border-[var(--color-crimson)] text-[var(--color-crimson)] rounded"
                          >
                            Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'audit' && (
            <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] font-semibold text-[var(--color-ink-muted)]">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Resource</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)]">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 px-4 font-mono tabular-nums text-[var(--color-ink-muted)] whitespace-nowrap">
                        {format(new Date(log.createdAt), 'MMM d, HH:mm:ss')}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium text-[var(--color-ink)]">{log.actorEmail}</span>
                        <span className="text-[var(--color-ink-muted)] ml-1">({log.actorRole})</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[var(--color-lapis)] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 font-mono text-[var(--color-ink-muted)] whitespace-nowrap">
                        {log.resource}
                      </td>
                      <td className="py-3 px-4 text-[var(--color-ink)]">{log.details}</td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-[var(--color-ink-muted)]">
                        No audit entries recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
