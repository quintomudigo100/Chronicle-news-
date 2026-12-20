import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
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
  AD_CATEGORIES,
  formatKsh,
  type AppNotification,
  type ArticleAdPolicy,
  type ArticleRecord,
  type JournalistArticleEarning,
  type JournalistWallet,
  type RevenueShareConfig,
  type StaffUserPublic,
  type WalletLedgerEntry,
  type WithdrawalMethod,
  type WithdrawalRequest,
} from '../../types.ts';
import { auth } from '../../lib/firebase.ts';
import {
  updateArticleMonetizationInFirestore,
  writeAuditLogToFirestore,
} from '../../lib/firestoreDb.ts';

interface JournalistMonetizationViewProps {
  currentUser: StaffUserPublic;
  articles: ArticleRecord[];
  onArticleChange: (updated: ArticleRecord) => void;
}

interface EarningRow extends JournalistArticleEarning {
  clicks?: number;
  ctr?: number;
  category?: string;
}

interface JournalistMonetizationData {
  wallet: JournalistWallet;
  articles: EarningRow[];
  articlePolicies?: ArticleAdPolicy[];
  withdrawals: WithdrawalRequest[];
  ledger: WalletLedgerEntry[];
  notifications: AppNotification[];
  monthlyRevenue: Array<{ month: string; revenueKsh: number }>;
  revenueConfig?: RevenueShareConfig;
  splitRatio: { journalist: number; platform: number };
  cpmRateKsh: number;
}

export function JournalistMonetizationView({
  currentUser,
  articles,
  onArticleChange,
}: JournalistMonetizationViewProps) {
  const [data, setData] = useState<JournalistMonetizationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busySlug, setBusySlug] = useState('');

  // Withdrawal form
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<WithdrawalMethod>('mpesa');
  const [destination, setDestination] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch('/api/monetization/journalist', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load monetization earnings.');
      setData(json as JournalistMonetizationData);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleWithdraw = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch('/api/monetization/withdrawals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amountKsh: Number(amount),
          method,
          destination: destination.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Withdrawal request failed.');
      setAmount('');
      setDestination('');
      setNotice('Withdrawal request submitted for administrator review and payout.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePolicyUpdate = async (
    article: ArticleRecord,
    patch: { monetizationEnabled?: boolean; advertisementCategory?: string }
  ) => {
    setBusySlug(article.slug);
    setError('');
    setNotice('');
    try {
      const nextEnabled =
        typeof patch.monetizationEnabled === 'boolean'
          ? patch.monetizationEnabled
          : article.monetizationEnabled !== false;
      const nextCategory =
        patch.advertisementCategory || article.advertisementCategory || article.industry;

      const updated: ArticleRecord = {
        ...article,
        monetizationEnabled: nextEnabled,
        advertisementCategory: nextCategory,
        updatedAt: new Date().toISOString(),
      };

      await updateArticleMonetizationInFirestore(updated, {
        monetizationEnabled: nextEnabled,
        advertisementCategory: nextCategory,
      });

      const token = await auth.currentUser?.getIdToken();
      if (token) {
        await fetch(`/api/monetization/articles/${encodeURIComponent(article.slug)}/policy`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            articleId: updated.id,
            articleTitle: updated.title,
            advertisementCategory: nextCategory,
            advertisementEnabled: nextEnabled,
            authorName: updated.authorName,
            views: updated.views || 0,
            readingTimeMinutes: updated.readingTimeMinutes,
            publishedAt: updated.publishedAt,
          }),
        });
      }

      await writeAuditLogToFirestore({
        actorUid: currentUser.id,
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        action: 'article_monetization_updated',
        resource: `article:${updated.id}`,
        details: `Set ads ${nextEnabled ? 'enabled' : 'disabled'} (${nextCategory}) on "${updated.title}".`,
      });

      onArticleChange(updated);
      setNotice(
        `"${updated.title}" advertisements ${nextEnabled ? 'enabled' : 'disabled'} (${nextCategory}).`
      );
      await load();
    } catch (err) {
      setError((err as Error).message || 'Could not update article monetization settings.');
    } finally {
      setBusySlug('');
    }
  };

  const managedArticles = useMemo(() => {
    const canViewAll = currentUser.role === 'super_admin' || currentUser.role === 'editor';
    const earningMap = new Map<string, EarningRow>();
    for (const e of data?.articles || []) {
      earningMap.set(e.articleSlug, e);
    }
    const policyMap = new Map<string, ArticleAdPolicy>();
    for (const p of data?.articlePolicies || []) {
      policyMap.set(p.articleSlug, p);
    }

    const published = articles.filter((a) => {
      if (a.status !== 'published') return false;
      if (canViewAll) return true;
      return a.authorId === currentUser.id || a.authorName === currentUser.name;
    });

    const rows = published.map((art) => {
      const earn = earningMap.get(art.slug);
      const pol = policyMap.get(art.slug);
      const impressions = earn?.impressions || 0;
      const clicks = earn?.clicks || 0;
      const ctr = impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0;
      const revenueKsh = earn?.journalistRevenueKsh || 0;
      const platformKsh = earn?.platformRevenueKsh || 0;
      const adCategory = pol?.advertisementCategory || art.advertisementCategory || art.industry;
      const adsEnabled =
        typeof pol?.advertisementEnabled === 'boolean'
          ? pol.advertisementEnabled
          : art.monetizationEnabled !== false;
      const adminBlocked = Boolean(pol?.adminAdsBlocked || art.adminAdsBlocked);
      const adminBlockReason = pol?.adminAdsBlockReason || art.adminAdsBlockReason || '';

      return {
        article: art,
        impressions,
        clicks,
        ctr,
        revenueKsh,
        platformKsh,
        adCategory,
        adsEnabled,
        adminBlocked,
        adminBlockReason,
      };
    });

    rows.sort((a, b) => {
      if (b.revenueKsh !== a.revenueKsh) return b.revenueKsh - a.revenueKsh;
      return (b.article.views || 0) - (a.article.views || 0);
    });

    return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [articles, currentUser, data?.articles, data?.articlePolicies]);

  const metrics = useMemo(() => {
    const totalImpressions = (data?.articles || []).reduce((s, a) => s + a.impressions, 0);
    const totalClicks = (data?.articles || []).reduce((s, a) => s + (a.clicks || 0), 0);
    const avgCtr =
      totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 10000) / 100 : 0;

    const categoryMap = new Map<string, { category: string; revenueKsh: number; views: number }>();
    for (const row of managedArticles) {
      const existing = categoryMap.get(row.adCategory) || {
        category: row.adCategory,
        revenueKsh: 0,
        views: 0,
      };
      existing.revenueKsh = Math.round((existing.revenueKsh + row.revenueKsh) * 100) / 100;
      existing.views += row.article.views || 0;
      categoryMap.set(row.adCategory, existing);
    }
    const categoryPerformance = Array.from(categoryMap.values())
      .sort((a, b) => b.revenueKsh - a.revenueKsh || b.views - a.views)
      .slice(0, 8);

    const topEarning = [...managedArticles].slice(0, 5);
    const mostViewed = [...managedArticles]
      .sort((a, b) => (b.article.views || 0) - (a.article.views || 0))
      .slice(0, 5);

    return {
      totalImpressions,
      totalClicks,
      avgCtr,
      categoryPerformance,
      topEarning,
      mostViewed,
    };
  }, [data?.articles, managedArticles]);

  const getSplitLabel = (category: string): string => {
    const rules = data?.revenueConfig?.categoryRules || [];
    const matched = rules.find((r) => r.category.toLowerCase() === category.toLowerCase());
    if (matched) return `${matched.journalistPercent}/${matched.platformPercent}`;
    const jp = data?.splitRatio.journalist ?? 60;
    const pp = data?.splitRatio.platform ?? 40;
    return `${jp}/${pp}`;
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[var(--color-rule)] p-8 text-xs text-[var(--color-ink-muted)]">
        Loading monetization dashboard…
      </div>
    );
  }

  const defaultJ = data?.splitRatio.journalist ?? 60;
  const defaultP = data?.splitRatio.platform ?? 40;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[var(--color-rule)]">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
            Journalist Monetization & Article Ads
          </h1>
          <p className="text-xs text-[var(--color-ink-muted)] mt-1">
            Default split: <strong className="text-[var(--color-ink)]">{defaultJ}% Journalist / {defaultP}% Platform</strong> at KSh{data?.cpmRateKsh || 200} CPM.
            {data?.revenueConfig?.categoryRules && data.revenueConfig.categoryRules.length > 0 && (
              <>
                {' '}Category rates:{' '}
                {data.revenueConfig.categoryRules
                  .map((r) => `${r.category} ${r.journalistPercent}/${r.platformPercent}`)
                  .join(' · ')}.
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="px-3 py-1.5 text-xs font-medium border border-[var(--color-rule)] bg-white rounded hover:border-[var(--color-ink)]"
        >
          Refresh Earnings
        </button>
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

      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            {[
              { label: 'Total Impressions', value: metrics.totalImpressions.toLocaleString() },
              { label: 'Total Clicks', value: metrics.totalClicks.toLocaleString() },
              { label: 'Avg CTR', value: `${metrics.avgCtr}%` },
              { label: 'Total Earnings', value: formatKsh(data.wallet.totalEarningsKsh) },
              { label: 'Available Balance', value: formatKsh(data.wallet.availableBalanceKsh) },
              { label: 'Pending Payouts', value: formatKsh(data.wallet.pendingWithdrawalsKsh) },
              { label: 'Paid Earnings', value: formatKsh(data.wallet.paidWithdrawalsKsh) },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-[var(--color-rule)] p-4">
                <p className="text-[11px] font-medium text-[var(--color-ink-muted)]">{kpi.label}</p>
                <p className="mt-1.5 font-[var(--font-display)] text-lg font-bold tabular-nums text-[var(--color-ink)]">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          {/* Published Articles Monetization Management Table */}
          <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-[var(--color-rule)] flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                  Published Articles & Ad Selection
                </h2>
                <p className="text-xs text-[var(--color-ink-muted)]">
                  Toggle advertisements per article and choose the matching ad category. Disabled or admin-blocked articles display zero ads.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--color-ink-muted)]">
                {managedArticles.filter((r) => r.adsEnabled && !r.adminBlocked).length} / {managedArticles.length} eligible for ads
              </span>
            </div>

            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                  <th className="py-2.5 px-3 text-center">Rank</th>
                  <th className="py-2.5 px-3">Article</th>
                  <th className="py-2.5 px-3">Ad Category</th>
                  <th className="py-2.5 px-3">Published</th>
                  <th className="py-2.5 px-3 text-right">Views</th>
                  <th className="py-2.5 px-3 text-right">Read</th>
                  <th className="py-2.5 px-3">Advertisements</th>
                  <th className="py-2.5 px-3 text-right">Impr.</th>
                  <th className="py-2.5 px-3 text-right">Clicks / CTR</th>
                  <th className="py-2.5 px-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)]">
                {managedArticles.map((row) => {
                  const isBusy = busySlug === row.article.slug;
                  return (
                    <tr key={row.article.id} className="hover:bg-[var(--color-paper)]/60">
                      <td className="py-3 px-3 font-mono tabular-nums text-center text-[var(--color-ink-muted)]">
                        #{row.rank}
                      </td>
                      <td className="py-3 px-3 max-w-xs">
                        <p className="font-semibold text-[var(--color-ink)] truncate">
                          {row.article.title}
                        </p>
                        <p className="text-[11px] text-[var(--color-ink-muted)] truncate">
                          {row.article.industry} · Split {getSplitLabel(row.adCategory)}
                        </p>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Ad category for ${row.article.title}`}
                          disabled={isBusy}
                          value={row.adCategory}
                          onChange={(e) =>
                            void handlePolicyUpdate(row.article, {
                              advertisementCategory: e.target.value,
                            })
                          }
                          className="px-2 py-1 border border-[var(--color-rule)] rounded text-xs bg-white text-[var(--color-ink)] disabled:opacity-60"
                        >
                          {Array.from(new Set([row.article.industry, row.adCategory, ...AD_CATEGORIES])).map(
                            (cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            )
                          )}
                        </select>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap text-[var(--color-ink-muted)]">
                        {row.article.publishedAt
                          ? format(new Date(row.article.publishedAt), 'MMM d, yyyy')
                          : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right">
                        {(row.article.views || 0).toLocaleString()}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right text-[var(--color-ink-muted)] whitespace-nowrap">
                        {row.article.readingTimeMinutes}m
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {row.adminBlocked ? (
                          <span
                            title={row.adminBlockReason || 'Blocked by administrator'}
                            className="inline-block px-2 py-1 text-[11px] font-semibold bg-[#FAF1F1] border border-[var(--color-crimson)]/40 text-[var(--color-crimson)] rounded"
                          >
                            Blocked by Admin
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handlePolicyUpdate(row.article, {
                                monetizationEnabled: !row.adsEnabled,
                              })
                            }
                            className={`px-2.5 py-1 text-[11px] font-semibold border rounded transition-colors disabled:opacity-60 ${
                              row.adsEnabled
                                ? 'bg-[#EFF6F1] border-[#1F6A3B] text-[#1F6A3B] hover:bg-[#DFEFE5]'
                                : 'bg-white border-[var(--color-rule)] text-[var(--color-ink-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]'
                            }`}
                          >
                            {isBusy ? 'Saving…' : row.adsEnabled ? 'Enabled' : 'Disabled'}
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right">
                        {row.impressions.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap text-[var(--color-ink-muted)]">
                        {row.clicks} ({row.ctr}%)
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right font-semibold text-[#1F6A3B] whitespace-nowrap">
                        {formatKsh(row.revenueKsh)}
                      </td>
                    </tr>
                  );
                })}
                {managedArticles.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-[var(--color-ink-muted)]">
                      No published articles available yet. Publish a report to manage its advertisement monetization settings.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Analytics Row: Monthly Trend + Best Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white border border-[var(--color-rule)] p-6">
              <h2 className="font-[var(--font-display)] text-lg font-semibold mb-4">
                Monthly Revenue Trend (KSh)
              </h2>
              {data.monthlyRevenue.length === 0 ? (
                <p className="py-12 text-center text-xs text-[var(--color-ink-muted)]">
                  Revenue populates automatically as readers view ads inside your monetized articles.
                </p>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.monthlyRevenue}>
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#5C554C' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#5C554C' }} />
                      <Tooltip />
                      <Bar dataKey="revenueKsh" fill="#1E4D3B" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="lg:col-span-6 bg-white border border-[var(--color-rule)] p-6">
              <h2 className="font-[var(--font-display)] text-lg font-semibold mb-4">
                Best Performing Categories
              </h2>
              {metrics.categoryPerformance.length === 0 ? (
                <p className="py-12 text-center text-xs text-[var(--color-ink-muted)]">
                  Category rankings appear once published articles are available.
                </p>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.categoryPerformance}>
                      <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#5C554C' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#5C554C' }} />
                      <Tooltip />
                      <Bar dataKey="revenueKsh" fill="#1B365D" name="Revenue (KSh)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Highlights & Withdrawal Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-4 bg-white border border-[var(--color-rule)] p-5 space-y-3">
              <h3 className="font-[var(--font-display)] text-base font-semibold pb-2 border-b border-[var(--color-rule)]">
                Top Earning Articles
              </h3>
              <ul className="divide-y divide-[var(--color-rule)] text-xs">
                {metrics.topEarning.map((row) => (
                  <li key={row.article.id} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-[var(--color-ink)]">
                      {row.article.title}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#1F6A3B] shrink-0">
                      {formatKsh(row.revenueKsh)}
                    </span>
                  </li>
                ))}
                {metrics.topEarning.length === 0 && (
                  <li className="py-4 text-[var(--color-ink-muted)]">No earnings yet.</li>
                )}
              </ul>
            </section>

            <section className="lg:col-span-4 bg-white border border-[var(--color-rule)] p-5 space-y-3">
              <h3 className="font-[var(--font-display)] text-base font-semibold pb-2 border-b border-[var(--color-rule)]">
                Most Viewed Articles
              </h3>
              <ul className="divide-y divide-[var(--color-rule)] text-xs">
                {metrics.mostViewed.map((row) => (
                  <li key={row.article.id} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-[var(--color-ink)]">
                      {row.article.title}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--color-ink-muted)] shrink-0">
                      {(row.article.views || 0).toLocaleString()} views
                    </span>
                  </li>
                ))}
                {metrics.mostViewed.length === 0 && (
                  <li className="py-4 text-[var(--color-ink-muted)]">No views recorded yet.</li>
                )}
              </ul>
            </section>

            <form
              onSubmit={(e) => void handleWithdraw(e)}
              className="lg:col-span-4 bg-white border border-[var(--color-rule)] p-5 space-y-3.5 h-fit"
            >
              <div>
                <h3 className="font-[var(--font-display)] text-base font-semibold">
                  Request Withdrawal
                </h3>
                <p className="text-[11px] text-[var(--color-ink-muted)] mt-0.5">
                  M-Pesa or FloatLink. Minimum KSh100.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Amount (KSh)</label>
                <input
                  required
                  type="number"
                  min={100}
                  max={Math.max(100, Math.floor(data.wallet.availableBalanceKsh))}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="1000"
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Payout Method</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as WithdrawalMethod)}
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
                >
                  <option value="mpesa">M-Pesa Mobile Money</option>
                  <option value="floatlink">FloatLink Account</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {method === 'mpesa' ? 'M-Pesa Phone Number' : 'FloatLink Email Address'}
                </label>
                <input
                  required
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder={method === 'mpesa' ? '+254 7XX XXX XXX' : 'you@example.com'}
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || data.wallet.availableBalanceKsh < 100}
                className="w-full py-2.5 bg-[var(--color-ink)] text-white text-xs font-semibold rounded hover:bg-[#2F2A26] disabled:opacity-50"
              >
                {submitting ? 'Submitting…' : 'Submit Withdrawal Request'}
              </button>
            </form>
          </div>

          <div className="bg-white border border-[var(--color-rule)] overflow-x-auto">
            <div className="px-5 py-3 border-b border-[var(--color-rule)]">
              <h3 className="font-[var(--font-display)] text-base font-semibold">
                Withdrawal History
              </h3>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-muted)]">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4">Destination</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)]">
                {data.withdrawals.map((w) => (
                  <tr key={w.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                      {format(new Date(w.createdAt), 'MMM d, HH:mm')}
                    </td>
                    <td className="py-2.5 px-4 uppercase font-mono">{w.method}</td>
                    <td className="py-2.5 px-4">{w.destination}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                      {formatKsh(w.amountKsh)}
                    </td>
                    <td className="py-2.5 px-4 font-mono">{w.status}</td>
                  </tr>
                ))}
                {data.withdrawals.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[var(--color-ink-muted)]">
                      No withdrawal requests submitted yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
