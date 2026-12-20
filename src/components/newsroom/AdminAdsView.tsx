import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { format } from 'date-fns';
import { Download, Check, X, Pause, Play, Trash2, Plus } from 'lucide-react';
import {
  AD_CATEGORIES,
  formatKsh,
  type AdCampaign,
  type AdvertiserWallet,
  type AppNotification,
  type ArticleAdPolicy,
  type ArticleRecord,
  type CategoryRevenueRule,
  type DepositRequest,
  type JournalistWallet,
  type RevenueShareConfig,
  type WalletLedgerEntry,
  type WithdrawalRequest,
} from '../../types.ts';
import { auth } from '../../lib/firebase.ts';
import { publishArticleToFirestore, saveDraftArticle } from '../../lib/firestoreDb.ts';

interface AdminAdsOverview {
  cpmRateKsh: number;
  floatlinkEmail: string;
  revenue: {
    totalKsh: number;
    todayKsh: number;
    weekKsh: number;
    monthKsh: number;
    yearKsh: number;
    platformBalanceKsh: number;
    journalistPayableKsh: number;
  };
  wallets: {
    totalDepositsKsh: number;
    totalSpentKsh: number;
    totalBalancesKsh: number;
    list: AdvertiserWallet[];
  };
  campaignCounts: Record<string, number>;
  revenueByCategory: Array<{ category: string; revenueKsh: number }>;
  dailySeries: Array<{
    date: string;
    impressions: number;
    clicks: number;
    grossRevenueKsh: number;
    journalistShareKsh: number;
    platformShareKsh: number;
  }>;
  topAdvertisers: AdvertiserWallet[];
  campaigns: Array<AdCampaign & { ctr: number; remainingImpressions: number }>;
  depositRequests: DepositRequest[];
  withdrawalRequests: WithdrawalRequest[];
  journalistWallets: JournalistWallet[];
  revenueConfig?: RevenueShareConfig;
  articlePolicies?: ArticleAdPolicy[];
  advertiserStatuses?: Record<string, 'approved' | 'suspended'>;
  ledger: WalletLedgerEntry[];
  notifications: AppNotification[];
}

interface AdminAdsViewProps {
  articles?: ArticleRecord[];
  onArticleChange?: (updated: ArticleRecord) => void;
}

type SubTab = 'analytics' | 'campaigns' | 'approvals' | 'wallets' | 'rules' | 'ledger';

export function AdminAdsView({ articles = [], onArticleChange }: AdminAdsViewProps) {
  const [data, setData] = useState<AdminAdsOverview | null>(null);
  const [tab, setTab] = useState<SubTab>('analytics');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Manual wallet adjustment state
  const [adjAdvertiserId, setAdjAdvertiserId] = useState('');
  const [adjType, setAdjType] = useState<'Refund' | 'Adjustment'>('Refund');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Revenue share config editor state
  const [defaultJournalistPct, setDefaultJournalistPct] = useState<number>(60);
  const [categoryRules, setCategoryRules] = useState<CategoryRevenueRule[]>([]);
  const [newRuleCat, setNewRuleCat] = useState<string>('Cryptocurrency');
  const [newRulePct, setNewRulePct] = useState<number>(65);
  const [savingRules, setSavingRules] = useState(false);

  // Article moderation reason inputs keyed by slug
  const [blockReasons, setBlockReasons] = useState<Record<string, string>>({});
  const [busyModSlug, setBusyModSlug] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch('/api/ads/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load admin advertising overview.');
      setData(json as AdminAdsOverview);
      if (json.revenueConfig) {
        setDefaultJournalistPct(json.revenueConfig.defaultJournalistPercent);
        setCategoryRules(json.revenueConfig.categoryRules || []);
      }
      if (!adjAdvertiserId && json.wallets?.list?.length > 0) {
        setAdjAdvertiserId(json.wallets.list[0].advertiserId);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [adjAdvertiserId]);

  useEffect(() => {
    void load();
  }, [load]);

  const postAction = async (url: string, body: Record<string, unknown>, successMsg: string) => {
    setError('');
    setNotice('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Operation failed.');
      setNotice(successMsg);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleExportCsv = async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch('/api/ads/admin/export.csv', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not export ledger CSV.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chronicle-ad-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAdjustmentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await postAction(
      '/api/ads/admin/adjust',
      {
        advertiserId: adjAdvertiserId,
        type: adjType,
        amountKsh: Number(adjAmount),
        reason: adjReason.trim(),
      },
      'Wallet adjustment applied and logged to immutable ledger.'
    );
    setAdjAmount('');
    setAdjReason('');
  };

  const handleSaveRevenueRules = async (e: FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    setError('');
    setNotice('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch('/api/ads/admin/revenue-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          defaultJournalistPercent: defaultJournalistPct,
          categoryRules: categoryRules.map((r) => ({
            category: r.category,
            journalistPercent: r.journalistPercent,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save revenue share rules.');
      setNotice('Revenue sharing rules updated and applied to all future impressions.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingRules(false);
    }
  };

  const handleAddCategoryRule = () => {
    const cleanCat = newRuleCat.trim();
    if (!cleanCat) return;
    const jp = Math.max(0, Math.min(100, Math.round(newRulePct)));
    setCategoryRules((prev) => {
      const filtered = prev.filter((r) => r.category.toLowerCase() !== cleanCat.toLowerCase());
      return [...filtered, { category: cleanCat, journalistPercent: jp, platformPercent: 100 - jp }];
    });
  };

  const handleModerateArticle = async (art: ArticleRecord, block: boolean) => {
    setBusyModSlug(art.slug);
    setError('');
    setNotice('');
    try {
      const reason = (blockReasons[art.slug] || '').trim();
      const updated: ArticleRecord = {
        ...art,
        adminAdsBlocked: block,
        adminAdsBlockReason: block ? (reason || 'Disabled by administrator.') : '',
        updatedAt: new Date().toISOString(),
      };
      await saveDraftArticle(updated, false);
      if (updated.status === 'published') {
        await publishArticleToFirestore(updated);
      }
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch(`/api/ads/admin/articles/${encodeURIComponent(art.slug)}/moderate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          articleId: art.id,
          articleTitle: art.title,
          advertisementCategory: art.advertisementCategory || art.industry,
          adminAdsBlocked: block,
          reason,
          authorName: art.authorName,
          views: art.views || 0,
          readingTimeMinutes: art.readingTimeMinutes,
          publishedAt: art.publishedAt,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update moderation state.');
      onArticleChange?.(updated);
      setNotice(
        block
          ? `Disabled ads on "${art.title}".`
          : `Restored ad eligibility on "${art.title}".`
      );
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyModSlug('');
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[var(--color-rule)] p-8 text-xs text-[var(--color-ink-muted)]">
        Loading advertising revenue & operations…
      </div>
    );
  }

  const pendingDeposits = (data?.depositRequests || []).filter((d) => d.status === 'pending').length;
  const pendingWithdrawals = (data?.withdrawalRequests || []).filter((w) => w.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--color-rule)]">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
            Advertising Revenue & Payouts
          </h1>
          <p className="text-xs text-[var(--color-ink-muted)] mt-1">
            CPM Rate: <strong className="text-[var(--color-ink)]">KSh{data?.cpmRateKsh || 200}</strong> · Default Split: <strong className="text-[var(--color-ink)]">{data?.revenueConfig?.defaultJournalistPercent ?? 60}% Journalist / {data?.revenueConfig?.defaultPlatformPercent ?? 40}% Platform</strong> · FloatLink: <span className="font-mono">{data?.floatlinkEmail}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[var(--color-rule)] bg-white rounded hover:border-[var(--color-ink)]"
          >
            <Download className="w-3.5 h-3.5" /> Export Ledger CSV
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 text-xs font-medium border border-[var(--color-rule)] bg-white rounded hover:border-[var(--color-ink)]"
          >
            Refresh
          </button>
        </div>
      </div>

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

      <div className="flex flex-wrap gap-1 p-1 bg-white border border-[var(--color-rule)] w-fit rounded">
        {(
          [
            ['analytics', 'Revenue Analytics'],
            ['campaigns', `Campaigns (${data?.campaigns.length || 0})`],
            ['approvals', `Approvals (${pendingDeposits + pendingWithdrawals})`],
            ['wallets', 'Advertiser Wallets'],
            ['rules', 'Rules & Moderation'],
            ['ledger', 'Immutable Ledger'],
          ] as Array<[SubTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-[var(--color-ink)] text-white'
                : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {data && tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Today Revenue', value: formatKsh(data.revenue.todayKsh) },
              { label: '7-Day Revenue', value: formatKsh(data.revenue.weekKsh) },
              { label: '30-Day Revenue', value: formatKsh(data.revenue.monthKsh) },
              { label: 'Total Ad Revenue', value: formatKsh(data.revenue.totalKsh) },
              { label: 'Platform Share (40%)', value: formatKsh(data.revenue.platformBalanceKsh) },
            ].map((k) => (
              <div key={k.label} className="bg-white border border-[var(--color-rule)] p-4">
                <p className="text-[11px] font-medium text-[var(--color-ink-muted)]">{k.label}</p>
                <p className="mt-1.5 font-[var(--font-display)] text-xl font-bold tabular-nums text-[var(--color-ink)]">
                  {k.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Wallet Deposits', value: formatKsh(data.wallets.totalDepositsKsh) },
              { label: 'Total Wallet Spend', value: formatKsh(data.wallets.totalSpentKsh) },
              { label: 'Live Wallet Liability', value: formatKsh(data.wallets.totalBalancesKsh) },
              { label: 'Journalist Payable', value: formatKsh(data.revenue.journalistPayableKsh) },
            ].map((k) => (
              <div key={k.label} className="bg-white border border-[var(--color-rule)] p-4">
                <p className="text-[11px] font-medium text-[var(--color-ink-muted)]">{k.label}</p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--color-ink)]">
                  {k.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-[var(--color-rule)] p-6">
              <h2 className="font-[var(--font-display)] text-lg font-semibold mb-4">
                Daily Gross Ad Revenue (KSh)
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.dailySeries}>
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5C554C' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#5C554C' }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="grossRevenueKsh" stroke="#171412" strokeWidth={2} />
                    <Line type="monotone" dataKey="platformShareKsh" stroke="#1B365D" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="lg:col-span-5 bg-white border border-[var(--color-rule)] p-6">
              <h2 className="font-[var(--font-display)] text-lg font-semibold mb-4">
                Revenue by Category
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.revenueByCategory}>
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#5C554C' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#5C554C' }} />
                    <Tooltip />
                    <Bar dataKey="revenueKsh" fill="#8B1E24" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </div>
      )}

      {data && tab === 'campaigns' && (
        <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                <th className="py-3 px-4">Campaign / Advertiser</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Impressions</th>
                <th className="py-3 px-4 text-right">CTR</th>
                <th className="py-3 px-4 text-right">Spent</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-rule)]">
              {data.campaigns.map((camp) => (
                <tr key={camp.id}>
                  <td className="py-3 px-4 max-w-xs">
                    <p className="font-semibold text-[var(--color-ink)] truncate">{camp.name}</p>
                    <p className="text-[var(--color-ink-muted)] truncate">
                      {camp.advertiserName} · {camp.format}
                    </p>
                  </td>
                  <td className="py-3 px-4 font-mono whitespace-nowrap">{camp.status}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                    {camp.impressions.toLocaleString()} / {camp.purchasedImpressions.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                    {camp.ctr}%
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                    {formatKsh(camp.spentKsh)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                    {camp.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void postAction(
                              `/api/ads/admin/campaigns/${camp.id}/action`,
                              { action: 'approve' },
                              `Approved "${camp.name}".`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 bg-[#1F6A3B] text-white rounded"
                        >
                          <Check className="w-3 h-3" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void postAction(
                              `/api/ads/admin/campaigns/${camp.id}/action`,
                              { action: 'reject' },
                              `Rejected "${camp.name}".`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 border border-[var(--color-crimson)] text-[var(--color-crimson)] rounded"
                        >
                          <X className="w-3 h-3" /> Reject
                        </button>
                      </>
                    )}
                    {camp.status === 'active' && (
                      <button
                        type="button"
                        onClick={() =>
                          void postAction(
                            `/api/ads/admin/campaigns/${camp.id}/action`,
                            { action: 'pause' },
                            `Paused "${camp.name}".`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 border border-[var(--color-rule)] rounded"
                      >
                        <Pause className="w-3 h-3" /> Pause
                      </button>
                    )}
                    {camp.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() =>
                          void postAction(
                            `/api/ads/admin/campaigns/${camp.id}/action`,
                            { action: 'resume' },
                            `Resumed "${camp.name}".`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 border border-[#1F6A3B] text-[#1F6A3B] rounded"
                      >
                        <Play className="w-3 h-3" /> Resume
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete ${camp.name}`}
                      onClick={() =>
                        void postAction(
                          `/api/ads/admin/campaigns/${camp.id}/action`,
                          { action: 'delete' },
                          `Deleted "${camp.name}".`
                        )
                      }
                      className="p-1 text-[var(--color-ink-muted)] hover:text-[var(--color-crimson)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && tab === 'approvals' && (
        <div className="space-y-6">
          <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
            <div className="px-5 py-3 border-b border-[var(--color-rule)]">
              <h3 className="font-[var(--font-display)] text-base font-semibold">
                FloatLink Deposit Requests ({data.floatlinkEmail})
              </h3>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Advertiser</th>
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)]">
                {data.depositRequests.map((dep) => (
                  <tr key={dep.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                      {format(new Date(dep.createdAt), 'MMM d, HH:mm')}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium">{dep.advertiserName}</p>
                      <p className="text-[var(--color-ink-muted)]">{dep.advertiserEmail}</p>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{dep.payerReference}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                      {formatKsh(dep.amountKsh)}
                    </td>
                    <td className="py-2.5 px-4 font-mono">{dep.status}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      {dep.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void postAction(
                                `/api/ads/admin/deposits/${dep.id}/review`,
                                { decision: 'approved' },
                                `Approved KSh${dep.amountKsh} deposit.`
                              )
                            }
                            className="px-2.5 py-1 bg-[#1F6A3B] text-white rounded font-semibold"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void postAction(
                                `/api/ads/admin/deposits/${dep.id}/review`,
                                { decision: 'rejected' },
                                `Rejected deposit request.`
                              )
                            }
                            className="px-2.5 py-1 border border-[var(--color-crimson)] text-[var(--color-crimson)] rounded font-semibold"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {data.depositRequests.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[var(--color-ink-muted)]">
                      No FloatLink deposit requests pending.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
            <div className="px-5 py-3 border-b border-[var(--color-rule)]">
              <h3 className="font-[var(--font-display)] text-base font-semibold">
                Journalist Withdrawal Requests (M-Pesa / FloatLink)
              </h3>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Journalist</th>
                  <th className="py-2.5 px-4">Method & Destination</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)]">
                {data.withdrawalRequests.map((w) => (
                  <tr key={w.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                      {format(new Date(w.createdAt), 'MMM d, HH:mm')}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium">{w.journalistName}</p>
                      <p className="text-[var(--color-ink-muted)]">{w.journalistEmail}</p>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono uppercase">{w.method}</span> · {w.destination}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                      {formatKsh(w.amountKsh)}
                    </td>
                    <td className="py-2.5 px-4 font-mono">{w.status}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      {w.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void postAction(
                                `/api/ads/admin/withdrawals/${w.id}/review`,
                                { decision: 'approved' },
                                `Marked KSh${w.amountKsh} withdrawal as paid.`
                              )
                            }
                            className="px-2.5 py-1 bg-[#1F6A3B] text-white rounded font-semibold"
                          >
                            Approve & Pay
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void postAction(
                                `/api/ads/admin/withdrawals/${w.id}/review`,
                                { decision: 'rejected' },
                                `Rejected withdrawal and restored balance.`
                              )
                            }
                            className="px-2.5 py-1 border border-[var(--color-crimson)] text-[var(--color-crimson)] rounded font-semibold"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {data.withdrawalRequests.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[var(--color-ink-muted)]">
                      No journalist withdrawal requests pending.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && tab === 'wallets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-[var(--color-rule)] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                  <th className="py-3 px-4">Advertiser</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Deposited</th>
                  <th className="py-3 px-4 text-right">Spent</th>
                  <th className="py-3 px-4 text-right">Current Balance</th>
                  <th className="py-3 px-4 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)]">
                {data.wallets.list.map((w) => {
                  const status = data.advertiserStatuses?.[w.advertiserId] || 'approved';
                  return (
                    <tr key={w.advertiserId}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[var(--color-ink)]">{w.advertiserName}</p>
                        <p className="text-[var(--color-ink-muted)]">{w.advertiserEmail}</p>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <span className={status === 'suspended' ? 'text-[var(--color-crimson)] font-semibold' : 'text-[#1F6A3B]'}>
                          {status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right">
                        {formatKsh(w.totalDepositsKsh)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right">
                        {formatKsh(w.totalSpentKsh)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold">
                        {formatKsh(w.currentBalanceKsh)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {status === 'approved' ? (
                          <button
                            type="button"
                            onClick={() =>
                              void postAction(
                                `/api/ads/admin/advertisers/${w.advertiserId}/status`,
                                { status: 'suspended' },
                                `Suspended advertiser ${w.advertiserName}.`
                              )
                            }
                            className="px-2 py-1 text-[11px] font-semibold border border-[var(--color-crimson)] text-[var(--color-crimson)] rounded"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void postAction(
                                `/api/ads/admin/advertisers/${w.advertiserId}/status`,
                                { status: 'approved' },
                                `Approved advertiser ${w.advertiserName}.`
                              )
                            }
                            className="px-2 py-1 text-[11px] font-semibold bg-[#1F6A3B] text-white rounded"
                          >
                            Approve
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={(e) => void handleAdjustmentSubmit(e)}
            className="lg:col-span-4 bg-white border border-[var(--color-rule)] p-5 space-y-4 h-fit"
          >
            <h3 className="font-[var(--font-display)] text-base font-semibold">
              Manual Refund / Adjustment
            </h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Advertiser</label>
              <select
                value={adjAdvertiserId}
                onChange={(e) => setAdjAdvertiserId(e.target.value)}
                className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-xs bg-white"
              >
                {data.wallets.list.map((w) => (
                  <option key={w.advertiserId} value={w.advertiserId}>
                    {w.advertiserName} ({formatKsh(w.currentBalanceKsh)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Entry Type</label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as 'Refund' | 'Adjustment')}
                className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-xs bg-white"
              >
                <option value="Refund">Refund</option>
                <option value="Adjustment">Adjustment</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Delta Amount (KSh, negative to debit)</label>
              <input
                required
                type="number"
                step="0.01"
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                placeholder="500"
                className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Mandatory Reason</label>
              <input
                required
                minLength={4}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Campaign credit correction"
                className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 bg-[var(--color-ink)] text-white text-xs font-semibold rounded"
            >
              Record Adjustment
            </button>
          </form>
        </div>
      )}

      {data && tab === 'rules' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleSaveRevenueRules(e)}
            className="bg-white border border-[var(--color-rule)] p-6 space-y-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--color-rule)]">
              <div>
                <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                  Configurable Revenue Sharing Engine
                </h2>
                <p className="text-xs text-[var(--color-ink-muted)] mt-0.5">
                  Set the default Journalist / Platform split and optional category overrides. Shares always sum to 100%.
                </p>
              </div>
              <span className="font-mono text-xs text-[var(--color-ink-muted)] tabular-nums">
                Default: {defaultJournalistPct}% / {100 - defaultJournalistPct}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md">
              <div>
                <label className="block text-xs font-semibold mb-1">Default Journalist Share (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={defaultJournalistPct}
                  onChange={(e) =>
                    setDefaultJournalistPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                  }
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Default Platform Share (%)</label>
                <input
                  disabled
                  value={100 - defaultJournalistPct}
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm font-mono tabular-nums bg-[var(--color-paper)] text-[var(--color-ink-muted)]"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-[var(--color-rule)]">
              <p className="text-xs font-semibold text-[var(--color-ink)]">Category-Specific Rules</p>
              {categoryRules.length === 0 ? (
                <p className="text-xs text-[var(--color-ink-muted)]">
                  No category overrides configured. All categories use the default {defaultJournalistPct}% / {100 - defaultJournalistPct}% split.
                </p>
              ) : (
                <div className="divide-y divide-[var(--color-rule)] border border-[var(--color-rule)]">
                  {categoryRules.map((rule) => (
                    <div
                      key={rule.category}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <span className="font-semibold text-[var(--color-ink)]">{rule.category}</span>
                      <div className="flex items-center gap-4">
                        <span className="font-mono tabular-nums text-[#1F6A3B]">
                          Journalist {rule.journalistPercent}%
                        </span>
                        <span className="font-mono tabular-nums text-[var(--color-ink-muted)]">
                          Platform {rule.platformPercent}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCategoryRules((prev) =>
                              prev.filter((r) => r.category !== rule.category)
                            )
                          }
                          className="text-[var(--color-ink-muted)] hover:text-[var(--color-crimson)]"
                          aria-label={`Remove rule for ${rule.category}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Category</label>
                  <select
                    value={newRuleCat}
                    onChange={(e) => setNewRuleCat(e.target.value)}
                    className="px-3 py-2 border border-[var(--color-rule)] rounded text-xs bg-white"
                  >
                    {AD_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Journalist %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={newRulePct}
                    onChange={(e) =>
                      setNewRulePct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                    }
                    className="w-24 px-3 py-2 border border-[var(--color-rule)] rounded text-xs font-mono tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddCategoryRule}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-[var(--color-ink)] text-[var(--color-ink)] rounded hover:bg-[var(--color-paper)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add / Update Rule
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingRules}
                className="px-5 py-2 bg-[var(--color-ink)] text-white text-xs font-semibold rounded hover:bg-[#2F2A26] disabled:opacity-60"
              >
                {savingRules ? 'Saving rules…' : 'Save Revenue Share Rules'}
              </button>
            </div>
          </form>

          <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-[var(--color-rule)]">
              <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                Article Advertisement Moderation
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Remove or restore advertisements on any published article. Journalists cannot override an administrator block.
              </p>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                  <th className="py-2.5 px-4">Article</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Journalist Pref.</th>
                  <th className="py-2.5 px-4">Admin Status</th>
                  <th className="py-2.5 px-4">Reason (optional)</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)]">
                {articles
                  .filter((a) => a.status === 'published')
                  .map((art) => {
                    const pol = data.articlePolicies?.find((p) => p.articleSlug === art.slug);
                    const blocked = Boolean(pol?.adminAdsBlocked || art.adminAdsBlocked);
                    const busy = busyModSlug === art.slug;
                    return (
                      <tr key={art.id}>
                        <td className="py-3 px-4 max-w-xs">
                          <p className="font-semibold text-[var(--color-ink)] truncate">{art.title}</p>
                          <p className="text-[11px] text-[var(--color-ink-muted)]">
                            By {art.authorName}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {pol?.advertisementCategory || art.advertisementCategory || art.industry}
                        </td>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          {art.monetizationEnabled !== false ? 'Enabled' : 'Disabled'}
                        </td>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          {blocked ? (
                            <span className="text-[var(--color-crimson)] font-semibold">Blocked</span>
                          ) : (
                            <span className="text-[#1F6A3B]">Allowed</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <input
                            value={blockReasons[art.slug] ?? pol?.adminAdsBlockReason ?? art.adminAdsBlockReason ?? ''}
                            onChange={(e) =>
                              setBlockReasons((prev) => ({
                                ...prev,
                                [art.slug]: e.target.value,
                              }))
                            }
                            placeholder="Editorial policy note"
                            className="w-48 px-2 py-1 border border-[var(--color-rule)] rounded text-xs"
                          />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {blocked ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleModerateArticle(art, false)}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-[#1F6A3B] text-white rounded disabled:opacity-60"
                            >
                              Restore Ads
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleModerateArticle(art, true)}
                              className="px-2.5 py-1 text-[11px] font-semibold border border-[var(--color-crimson)] text-[var(--color-crimson)] rounded disabled:opacity-60"
                            >
                              Disable Ads
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {articles.filter((a) => a.status === 'published').length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[var(--color-ink-muted)]">
                      No published articles available for moderation yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && tab === 'ledger' && (
        <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Account</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4 text-right">Prev → New</th>
                <th className="py-2.5 px-4">Reason</th>
                <th className="py-2.5 px-4">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-rule)]">
              {data.ledger.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {format(new Date(l.createdAt), 'MMM d, HH:mm')}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className="capitalize">{l.accountType}</span> · {l.accountEmail}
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
                  <td className="py-2.5 px-4 max-w-xs truncate">{l.reason}</td>
                  <td className="py-2.5 px-4 font-mono text-[var(--color-ink-muted)] whitespace-nowrap">
                    {l.actor}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
