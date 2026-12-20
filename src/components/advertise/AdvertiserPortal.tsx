import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  LayoutDashboard,
  Megaphone,
  PlusSquare,
  Wallet,
  Bell,
  LogOut,
  Copy,
  Check,
  Pause,
  Play,
  Square,
  Send,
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
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AD_CATEGORIES,
  AUDIENCE_TYPES,
  CPM_RATE_KSH,
  FLOATLINK_DEPOSIT_EMAIL,
  GEOGRAPHIC_AUDIENCES,
  formatKsh,
  type AdCampaign,
  type AdFormat,
  type AdvertiserWallet,
  type AppNotification,
  type DepositRequest,
  type WalletLedgerEntry,
} from '../../types.ts';
import { auth, googleProvider } from '../../lib/firebase.ts';
import { ensureAdvertiserProfile } from '../../lib/firestoreDb.ts';

interface AdvertiserPortalProps {
  fbUser: User | null;
  onExitToPublic: () => void;
}

type Section = 'overview' | 'campaigns' | 'create' | 'wallet' | 'notifications';

interface AdvertiserDashboardData {
  cpmRateKsh: number;
  floatlinkEmail: string;
  wallet: AdvertiserWallet;
  summary: {
    totalCampaigns: number;
    activeCampaigns: number;
    totalImpressions: number;
    totalClicks: number;
    ctr: number;
    totalSpentKsh: number;
  };
  campaigns: Array<AdCampaign & { ctr: number; remainingImpressions: number }>;
  deposits: DepositRequest[];
  ledger: WalletLedgerEntry[];
  notifications: AppNotification[];
}

export function AdvertiserPortal({ fbUser, onExitToPublic }: AdvertiserPortalProps) {
  const [section, setSection] = useState<Section>('overview');
  const [data, setData] = useState<AdvertiserDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Campaign creation form state
  const defaultStart = new Date().toISOString().slice(0, 10);
  const defaultEnd = new Date(Date.now() + 7 * 24 * 3600_000).toISOString().slice(0, 10);
  const [campName, setCampName] = useState('');
  const [campFormat, setCampFormat] = useState<AdFormat>('banner');
  const [campHeadline, setCampHeadline] = useState('');
  const [campBody, setCampBody] = useState('');
  const [campMediaUrl, setCampMediaUrl] = useState('');
  const [campDestUrl, setCampDestUrl] = useState('');
  const [campCta, setCampCta] = useState('Learn More');
  const [campCategories, setCampCategories] = useState<string[]>(['Business', 'Technology']);
  const [campAudienceType, setCampAudienceType] = useState<string>('All Readers');
  const [campGeo, setCampGeo] = useState<string>('Global');
  const [campTopicsText, setCampTopicsText] = useState('');
  const [campKeywordsText, setCampKeywordsText] = useState('');
  const [campStart, setCampStart] = useState(defaultStart);
  const [campEnd, setCampEnd] = useState(defaultEnd);
  const [campDailyLimit, setCampDailyLimit] = useState('');
  const [campBudget, setCampBudget] = useState('2000');
  const [campTone, setCampTone] = useState<'ink' | 'lapis' | 'crimson' | 'emerald'>('ink');
  const [submittingCamp, setSubmittingCamp] = useState(false);

  // FloatLink deposit form state
  const [depAmount, setDepAmount] = useState('5000');
  const [depRef, setDepRef] = useState('');
  const [depNote, setDepNote] = useState('');
  const [submittingDep, setSubmittingDep] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!fbUser) return;
    setLoading(true);
    setError('');
    try {
      await ensureAdvertiserProfile(fbUser);
      const token = await fbUser.getIdToken();
      const res = await fetch('/api/ads/advertiser/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load advertiser workspace.');
      setData(json as AdvertiserDashboardData);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [fbUser]);

  useEffect(() => {
    if (fbUser) void loadDashboard();
  }, [fbUser, loadDashboard]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError((err as Error).message || 'Sign-in was cancelled or blocked.');
    } finally {
      setAuthBusy(false);
    }
  };

  if (!fbUser) {
    return (
      <div className="min-h-screen bg-[#F5F2EC] flex flex-col justify-center items-center p-6">
        <div className="w-full max-w-md bg-white border border-[var(--color-rule)] p-8 space-y-6">
          <div>
            <p className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
              ChronicleAI
            </p>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-lapis)] mt-1">
              Advertiser Ad Manager
            </p>
          </div>
          <p className="text-sm text-[var(--color-ink-muted)] leading-relaxed">
            Launch contextual banner, native, video, responsive, and sponsored campaigns across ChronicleAI News Network at a transparent rate of <strong className="text-[var(--color-ink)]">KSh{CPM_RATE_KSH} CPM</strong> (per 1,000 verified impressions).
          </p>
          {error && (
            <div className="p-3 bg-[#FAF1F1] border border-[var(--color-crimson)]/40 text-xs text-[var(--color-crimson)]">
              {error}
            </div>
          )}
          <button
            type="button"
            disabled={authBusy}
            onClick={() => void handleGoogleSignIn()}
            className="w-full py-2.5 px-4 bg-[var(--color-ink)] text-white text-sm font-semibold rounded hover:bg-[#2F2A26] disabled:opacity-60 transition-colors"
          >
            {authBusy ? 'Signing in…' : 'Continue with Google'}
          </button>
          <div className="pt-2 border-t border-[var(--color-rule)] flex items-center justify-between text-xs text-[var(--color-ink-muted)]">
            <span>FloatLink Wallet Billing (KSh)</span>
            <button
              type="button"
              onClick={onExitToPublic}
              className="text-[var(--color-lapis)] hover:underline font-medium"
            >
              Return to edition
            </button>
          </div>
        </div>
      </div>
    );
  }

  const toggleCategory = (cat: string) => {
    setCampCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat].slice(0, 10)
    );
  };

  const handleCreateCampaign = async (e: FormEvent, submitImmediately: boolean) => {
    e.preventDefault();
    setSubmittingCamp(true);
    setError('');
    setNotice('');
    try {
      if (campCategories.length === 0) {
        throw new Error('Select at least one target news category.');
      }
      const token = await fbUser.getIdToken();
      const budget = Number(campBudget);
      const daily = campDailyLimit.trim() ? Number(campDailyLimit) : undefined;
      const res = await fetch('/api/ads/campaigns', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: campName,
          format: campFormat,
          headline: campHeadline,
          bodyCopy: campBody,
          mediaUrl: campMediaUrl.trim(),
          destinationUrl: campDestUrl.trim(),
          ctaLabel: campCta.trim() || 'Learn More',
          targetCategories: campCategories,
          audienceType: campAudienceType,
          geographicAudience: campGeo,
          targetTopics: campTopicsText
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 20),
          targetKeywords: campKeywordsText
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
            .slice(0, 25),
          startDate: `${campStart}T00:00:00Z`,
          endDate: `${campEnd}T23:59:59Z`,
          dailySpendLimitKsh: daily && Number.isFinite(daily) && daily > 0 ? daily : undefined,
          totalBudgetKsh: budget,
          submitImmediately,
          accentTone: campTone,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not create campaign.');
      setCampName('');
      setCampHeadline('');
      setCampBody('');
      setCampMediaUrl('');
      setCampDestUrl('');
      setCampTopicsText('');
      setCampKeywordsText('');
      setCampAudienceType('All Readers');
      setCampGeo('Global');
      setNotice(
        submitImmediately
          ? 'Campaign submitted for admin approval.'
          : 'Campaign saved as draft.'
      );
      setSection('campaigns');
      await loadDashboard();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmittingCamp(false);
    }
  };

  const handleCampaignAction = async (id: string, action: 'submit' | 'pause' | 'resume' | 'stop') => {
    setError('');
    setNotice('');
    try {
      const token = await fbUser.getIdToken();
      const res = await fetch(`/api/ads/campaigns/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Action failed.');
      setNotice(`Campaign updated (${action}).`);
      await loadDashboard();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDepositSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingDep(true);
    setError('');
    setNotice('');
    try {
      const token = await fbUser.getIdToken();
      const res = await fetch('/api/ads/deposits', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amountKsh: Number(depAmount),
          payerReference: depRef.trim(),
          note: depNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not create deposit request.');
      setDepRef('');
      setDepNote('');
      setNotice(
        `Deposit request submitted. Send payment via FloatLink to ${FLOATLINK_DEPOSIT_EMAIL} so the administrator can verify and credit your wallet.`
      );
      await loadDashboard();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmittingDep(false);
    }
  };

  const handleMarkNotifRead = async (id: string) => {
    const token = await fbUser.getIdToken();
    await fetch(`/api/notifications/${id}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    await loadDashboard();
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(FLOATLINK_DEPOSIT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      setCopiedEmail(false);
    }
  };

  const budgetNumber = Number(campBudget) || 0;
  const estImpressions = budgetNumber >= 200 ? Math.floor((budgetNumber / CPM_RATE_KSH) * 1000) : 0;
  const unreadCount = (data?.notifications || []).filter((n) => !n.read).length;

  const navItems: Array<{ id: Section; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
    { id: 'create', label: 'New Campaign', icon: PlusSquare },
    { id: 'wallet', label: 'Wallet & FloatLink', icon: Wallet },
    { id: 'notifications', label: unreadCount > 0 ? `Notifications (${unreadCount})` : 'Notifications', icon: Bell },
  ];

  return (
    <div className="min-h-screen bg-[#F5F2EC] flex flex-col lg:flex-row">
      <aside className="lg:w-64 bg-[var(--color-ink)] text-[#EDE7DC] flex flex-col shrink-0">
        <div className="px-6 py-5 border-b border-white/10">
          <p className="font-[var(--font-display)] text-xl font-bold text-white">
            ChronicleAI
          </p>
          <p className="text-xs text-white/60 mt-0.5">Advertiser Ad Manager</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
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
            <p className="font-semibold text-white truncate">{fbUser.displayName || 'Advertiser'}</p>
            <p className="text-white/60 truncate">{fbUser.email}</p>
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
              onClick={() => void signOut(auth)}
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
            Ad Manager / {navItems.find((n) => n.id === section)?.label}
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-mono tabular-nums text-[var(--color-ink-muted)]">
              Wallet: <strong className="text-[var(--color-ink)]">{formatKsh(data?.wallet.currentBalanceKsh || 0)}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSection('wallet')}
              className="px-3 py-1.5 text-xs font-semibold border border-[var(--color-lapis)] text-[var(--color-lapis)] rounded hover:bg-[#F1F5FA] whitespace-nowrap"
            >
              Top Up Wallet
            </button>
            <button
              type="button"
              onClick={() => setSection('create')}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[var(--color-ink)] text-white rounded hover:bg-[#2F2A26] whitespace-nowrap"
            >
              Create Campaign
            </button>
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

          {loading && !data && (
            <div className="p-10 bg-white border border-[var(--color-rule)] text-xs text-[var(--color-ink-muted)]">
              Loading advertiser workspace…
            </div>
          )}

          {data && section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Wallet Balance', value: formatKsh(data.wallet.currentBalanceKsh) },
                  { label: 'Total Spent', value: formatKsh(data.summary.totalSpentKsh) },
                  { label: 'Verified Impressions', value: data.summary.totalImpressions.toLocaleString() },
                  { label: 'CTR / Clicks', value: `${data.summary.ctr}% (${data.summary.totalClicks})` },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white border border-[var(--color-rule)] p-5">
                    <p className="text-xs font-medium text-[var(--color-ink-muted)]">{kpi.label}</p>
                    <p className="mt-2 font-[var(--font-display)] text-2xl font-bold tabular-nums text-[var(--color-ink)]">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 bg-white border border-[var(--color-rule)] p-6">
                  <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)] mb-4">
                    Impressions by Campaign
                  </h2>
                  {data.campaigns.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <p className="text-sm text-[var(--color-ink-muted)]">
                        You have not created any campaigns yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSection('create')}
                        className="text-xs font-semibold text-[var(--color-lapis)] hover:underline"
                      >
                        Launch your first campaign at KSh{CPM_RATE_KSH} CPM
                      </button>
                    </div>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.campaigns.slice(0, 6)}>
                          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5C554C' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#5C554C' }} />
                          <Tooltip />
                          <Bar dataKey="impressions" fill="#1B365D" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 bg-white border border-[var(--color-rule)] p-6 space-y-4">
                  <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                    CPM Pricing & Expiration Rules
                  </h2>
                  <div className="space-y-3 text-xs text-[var(--color-ink-muted)] leading-relaxed">
                    <p>
                      <strong className="text-[var(--color-ink)]">Fixed CPM Rate:</strong> KSh{CPM_RATE_KSH} per 1,000 verified impressions (KSh0.20 per impression).
                    </p>
                    <p>
                      <strong className="text-[var(--color-ink)]">Automatic Expiration:</strong> Campaigns stop immediately when either purchased impressions are exhausted OR the end date is reached. Unused funds remain safely in your wallet.
                    </p>
                    <p>
                      <strong className="text-[var(--color-ink)]">Fraud Protection:</strong> Bot user agents, duplicate requests, and repeat frequency-capped views are excluded from billing automatically.
                    </p>
                  </div>
                </section>
              </div>
            </div>
          )}

          {data && section === 'campaigns' && (
            <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] font-semibold text-[var(--color-ink-muted)]">
                    <th className="py-3 px-4">Campaign</th>
                    <th className="py-3 px-4">Format</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Delivered / Cap</th>
                    <th className="py-3 px-4 text-right">Clicks / CTR</th>
                    <th className="py-3 px-4 text-right">Spent</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)]">
                  {data.campaigns.map((camp) => (
                    <tr key={camp.id}>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="font-semibold text-[var(--color-ink)] truncate">{camp.name}</p>
                        <p className="text-[var(--color-ink-muted)] truncate mt-0.5">
                          {camp.targetCategories.join(', ')}
                          {camp.expirationReason ? ` · ${camp.expirationReason.replace(/_/g, ' ')}` : ''}
                        </p>
                        <p className="text-[11px] text-[var(--color-ink-muted)] truncate mt-0.5">
                          {camp.audienceType || 'All Readers'} · {camp.geographicAudience || 'Global'}
                          {camp.targetTopics && camp.targetTopics.length > 0 ? ` · Topics: ${camp.targetTopics.join(', ')}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 capitalize text-[var(--color-ink-muted)] whitespace-nowrap">
                        {camp.format.replace('_', ' ')}
                      </td>
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">{camp.status}</td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                        {camp.impressions.toLocaleString()} / {camp.purchasedImpressions.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                        {camp.clicks} ({camp.ctr}%)
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                        {formatKsh(camp.spentKsh)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        {(camp.status === 'draft' || camp.status === 'rejected') && (
                          <button
                            type="button"
                            onClick={() => void handleCampaignAction(camp.id, 'submit')}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[var(--color-lapis)] text-[var(--color-lapis)] rounded"
                          >
                            <Send className="w-3 h-3" /> Submit
                          </button>
                        )}
                        {camp.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleCampaignAction(camp.id, 'pause')}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[var(--color-rule)] rounded"
                          >
                            <Pause className="w-3 h-3" /> Pause
                          </button>
                        )}
                        {camp.status === 'paused' && (
                          <button
                            type="button"
                            onClick={() => void handleCampaignAction(camp.id, 'resume')}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[#1F6A3B] text-[#1F6A3B] rounded"
                          >
                            <Play className="w-3 h-3" /> Resume
                          </button>
                        )}
                        {['active', 'paused', 'pending'].includes(camp.status) && (
                          <button
                            type="button"
                            onClick={() => void handleCampaignAction(camp.id, 'stop')}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[var(--color-crimson)] text-[var(--color-crimson)] rounded"
                          >
                            <Square className="w-3 h-3" /> Stop
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {data.campaigns.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[var(--color-ink-muted)]">
                        No campaigns found yet. Create your first campaign to reach readers across ChronicleAI.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {section === 'create' && (
            <form
              onSubmit={(e) => void handleCreateCampaign(e, true)}
              className="max-w-3xl bg-white border border-[var(--color-rule)] p-6 lg:p-8 space-y-5"
            >
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
                  Create Advertising Campaign
                </h1>
                <p className="text-xs text-[var(--color-ink-muted)] mt-1">
                  Billed strictly at KSh{CPM_RATE_KSH} per 1,000 verified impressions. Submitted campaigns enter admin review prior to serving.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Campaign Name</label>
                  <input
                    required
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    placeholder="Q1 Digital Exchange Launch"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Advertisement Format</label>
                  <select
                    value={campFormat}
                    onChange={(e) => setCampFormat(e.target.value as AdFormat)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                  >
                    <option value="banner">Banner Advertisement</option>
                    <option value="native">Native Advertisement</option>
                    <option value="video">Video Advertisement</option>
                    <option value="responsive">Responsive Advertisement</option>
                    <option value="sponsored_article">Sponsored Article Brief</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Ad Headline</label>
                <input
                  required
                  value={campHeadline}
                  onChange={(e) => setCampHeadline(e.target.value)}
                  placeholder="Zero-fee institutional settlement across East Africa"
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Description / Ad Copy</label>
                <textarea
                  required
                  rows={3}
                  value={campBody}
                  onChange={(e) => setCampBody(e.target.value)}
                  placeholder="Concise message explaining your product or briefing..."
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Destination URL (https://)</label>
                  <input
                    required
                    type="url"
                    value={campDestUrl}
                    onChange={(e) => setCampDestUrl(e.target.value)}
                    placeholder="https://yourcompany.com/landing"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">CTA Button Label</label>
                  <input
                    required
                    value={campCta}
                    onChange={(e) => setCampCta(e.target.value)}
                    placeholder="Learn More"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">
                    Image or Video Creative URL (optional, https://)
                  </label>
                  <input
                    type="url"
                    value={campMediaUrl}
                    onChange={(e) => setCampMediaUrl(e.target.value)}
                    placeholder="https://cdn.yourcompany.com/banner.jpg"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Card Tone</label>
                  <select
                    value={campTone}
                    onChange={(e) => setCampTone(e.target.value as 'ink' | 'lapis' | 'crimson' | 'emerald')}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                  >
                    <option value="ink">Archival Ink</option>
                    <option value="lapis">Lapis Blue</option>
                    <option value="crimson">Editorial Crimson</option>
                    <option value="emerald">Forest Emerald</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2">
                  Target News Categories ({campCategories.length} selected)
                </label>
                <div className="flex flex-wrap gap-2">
                  {AD_CATEGORIES.map((cat) => {
                    const selected = campCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleCategory(cat)}
                        className={`px-2.5 py-1 text-xs border rounded transition-colors ${
                          selected
                            ? 'bg-[var(--color-ink)] text-white border-[var(--color-ink)]'
                            : 'bg-white text-[var(--color-ink-muted)] border-[var(--color-rule)] hover:border-[var(--color-ink)]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Target Audience Type</label>
                  <select
                    value={campAudienceType}
                    onChange={(e) => setCampAudienceType(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                  >
                    {AUDIENCE_TYPES.map((aud) => (
                      <option key={aud} value={aud}>
                        {aud}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Geographic Audience</label>
                  <select
                    value={campGeo}
                    onChange={(e) => setCampGeo(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                  >
                    {GEOGRAPHIC_AUDIENCES.map((geo) => (
                      <option key={geo} value={geo}>
                        {geo}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Article Topics (comma-separated)
                  </label>
                  <input
                    value={campTopicsText}
                    onChange={(e) => setCampTopicsText(e.target.value)}
                    placeholder="Bitcoin adoption, mobile money, cloud GPU"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Matching Keywords (comma-separated)
                  </label>
                  <input
                    value={campKeywordsText}
                    onChange={(e) => setCampKeywordsText(e.target.value)}
                    placeholder="treasury, stablecoin, CBDC, Kenya"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Start Date</label>
                  <input
                    required
                    type="date"
                    value={campStart}
                    onChange={(e) => setCampStart(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">End Date</label>
                  <input
                    required
                    type="date"
                    value={campEnd}
                    onChange={(e) => setCampEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Total Budget (KSh)</label>
                  <input
                    required
                    type="number"
                    min={200}
                    step={200}
                    value={campBudget}
                    onChange={(e) => setCampBudget(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Daily Limit (optional)</label>
                  <input
                    type="number"
                    min={100}
                    value={campDailyLimit}
                    onChange={(e) => setCampDailyLimit(e.target.value)}
                    placeholder="No limit"
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="p-4 bg-[var(--color-paper)] border border-[var(--color-rule)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--color-ink-muted)]">
                  Estimated purchased impressions at KSh{CPM_RATE_KSH} CPM
                </span>
                <span className="font-mono tabular-nums text-base font-semibold text-[var(--color-ink)]">
                  {estImpressions.toLocaleString()} impressions
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submittingCamp}
                  className="px-5 py-2.5 bg-[var(--color-ink)] text-white text-xs font-semibold rounded hover:bg-[#2F2A26] disabled:opacity-60"
                >
                  {submittingCamp ? 'Submitting…' : 'Submit for Approval'}
                </button>
                <button
                  type="button"
                  disabled={submittingCamp}
                  onClick={(e) => void handleCreateCampaign(e as unknown as FormEvent, false)}
                  className="px-5 py-2.5 border border-[var(--color-rule)] bg-white text-[var(--color-ink)] text-xs font-semibold rounded hover:border-[var(--color-ink)] disabled:opacity-60"
                >
                  Save as Draft
                </button>
              </div>
            </form>
          )}

          {data && section === 'wallet' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Current Balance', value: formatKsh(data.wallet.currentBalanceKsh) },
                  { label: 'Total Deposited', value: formatKsh(data.wallet.totalDepositsKsh) },
                  { label: 'Total Spent', value: formatKsh(data.wallet.totalSpentKsh) },
                  { label: 'Refunds & Adjustments', value: formatKsh(data.wallet.totalRefundsKsh + data.wallet.totalAdjustmentsKsh) },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-[var(--color-rule)] p-5">
                    <p className="text-xs font-medium text-[var(--color-ink-muted)]">{k.label}</p>
                    <p className="mt-2 font-[var(--font-display)] text-2xl font-bold tabular-nums text-[var(--color-ink)]">
                      {k.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={(e) => void handleDepositSubmit(e)}
                  className="lg:col-span-5 bg-white border border-[var(--color-rule)] p-6 space-y-4 h-fit"
                >
                  <div>
                    <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                      Fund Wallet via FloatLink
                    </h2>
                    <p className="text-xs text-[var(--color-ink-muted)] mt-1 leading-relaxed">
                      Send your payment via FloatLink to the official email below, then submit the transaction reference for admin verification.
                    </p>
                  </div>

                  <div className="p-3 bg-[var(--color-paper)] border border-[var(--color-rule)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-ink-muted)]">
                        FloatLink Recipient Email
                      </p>
                      <p className="font-mono text-xs font-semibold text-[var(--color-ink)] truncate">
                        {FLOATLINK_DEPOSIT_EMAIL}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyEmail()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[var(--color-rule)] bg-white rounded hover:border-[var(--color-ink)] shrink-0"
                    >
                      {copiedEmail ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedEmail ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Deposit Amount (KSh)</label>
                    <input
                      required
                      type="number"
                      min={200}
                      value={depAmount}
                      onChange={(e) => setDepAmount(e.target.value)}
                      className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">FloatLink Payment Reference</label>
                    <input
                      required
                      value={depRef}
                      onChange={(e) => setDepRef(e.target.value)}
                      placeholder="e.g. FL-2026-98142"
                      className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Optional Note</label>
                    <input
                      value={depNote}
                      onChange={(e) => setDepNote(e.target.value)}
                      placeholder="Sender email or campaign label"
                      className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingDep}
                    className="w-full py-2.5 bg-[var(--color-ink)] text-white text-xs font-semibold rounded hover:bg-[#2F2A26] disabled:opacity-60"
                  >
                    {submittingDep ? 'Submitting…' : 'Submit Deposit Request'}
                  </button>
                </form>

                <div className="lg:col-span-7 space-y-6">
                  <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
                    <div className="px-5 py-3 border-b border-[var(--color-rule)]">
                      <h3 className="font-[var(--font-display)] text-base font-semibold">
                        Deposit Requests
                      </h3>
                    </div>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Reference</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                          <th className="py-2.5 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-rule)]">
                        {data.deposits.map((dep) => (
                          <tr key={dep.id}>
                            <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                              {format(new Date(dep.createdAt), 'MMM d, HH:mm')}
                            </td>
                            <td className="py-2.5 px-4 font-mono">{dep.payerReference}</td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                              {formatKsh(dep.amountKsh)}
                            </td>
                            <td className="py-2.5 px-4 font-mono">{dep.status}</td>
                          </tr>
                        ))}
                        {data.deposits.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-[var(--color-ink-muted)]">
                              No deposit requests submitted yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
                    <div className="px-5 py-3 border-b border-[var(--color-rule)]">
                      <h3 className="font-[var(--font-display)] text-base font-semibold">
                        Immutable Wallet Ledger
                      </h3>
                    </div>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Type</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                          <th className="py-2.5 px-4 text-right">Prev → New</th>
                          <th className="py-2.5 px-4">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-rule)]">
                        {data.ledger.map((l) => (
                          <tr key={l.id}>
                            <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                              {format(new Date(l.createdAt), 'MMM d, HH:mm')}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">{l.type}</td>
                            <td
                              className={`py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap ${
                                l.amountKsh >= 0 ? 'text-[#1F6A3B]' : 'text-[var(--color-crimson)]'
                              }`}
                            >
                              {l.amountKsh >= 0 ? '+' : ''}
                              {formatKsh(l.amountKsh)}
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap text-[var(--color-ink-muted)]">
                              {formatKsh(l.previousBalanceKsh)} → {formatKsh(l.newBalanceKsh)}
                            </td>
                            <td className="py-2.5 px-4 text-[var(--color-ink-muted)] max-w-xs truncate">
                              {l.reason}
                            </td>
                          </tr>
                        ))}
                        {data.ledger.length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-[var(--color-ink-muted)]">
                              No ledger transactions recorded yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {data && section === 'notifications' && (
            <div className="bg-white border border-[var(--color-rule)] divide-y divide-[var(--color-rule)]">
              {data.notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-5 flex items-start justify-between gap-4 ${n.read ? 'opacity-70' : ''}`}
                >
                  <div className="space-y-1">
                    <p className="text-xs font-mono text-[var(--color-ink-muted)]">
                      {format(new Date(n.createdAt), 'MMM d, yyyy · HH:mm')} · {n.kind}
                    </p>
                    <h3 className="text-sm font-semibold text-[var(--color-ink)]">{n.title}</h3>
                    <p className="text-xs text-[var(--color-ink-muted)]">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkNotifRead(n.id)}
                      className="text-xs font-medium text-[var(--color-lapis)] hover:underline whitespace-nowrap"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
              {data.notifications.length === 0 && (
                <p className="p-8 text-center text-xs text-[var(--color-ink-muted)]">
                  No notifications yet.
                </p>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
