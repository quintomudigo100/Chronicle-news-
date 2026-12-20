import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  X,
  Globe,
  Send,
  Calendar,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import {
  AD_CATEGORIES,
  INDUSTRIES,
  TRANSLATION_LANGUAGES,
  calculateReadingTime,
  safeExternalUrl,
  type ArticleRecord,
  type LanguageCode,
  type StaffUserPublic,
} from '../../types.ts';
import { auth } from '../../lib/firebase.ts';
import {
  deleteArticleFromFirestore,
  publishArticleToFirestore,
  saveDraftArticle,
  writeAuditLogToFirestore,
} from '../../lib/firestoreDb.ts';

interface ArticleEditorViewProps {
  article: ArticleRecord;
  currentUser: StaffUserPublic;
  onBack: () => void;
  onArticleChange: (updated: ArticleRecord) => void;
  onDeleted: (articleId: string) => void;
}

type InspectorTab = 'review' | 'seo' | 'media' | 'translations';

export function ArticleEditorView({
  article,
  currentUser,
  onBack,
  onArticleChange,
  onDeleted,
}: ArticleEditorViewProps) {
  const [title, setTitle] = useState(article.title);
  const [deck, setDeck] = useState(article.deck);
  const [content, setContent] = useState(article.content);
  const [industry, setIndustry] = useState(article.industry);
  const [featuredImage, setFeaturedImage] = useState(article.featuredImage || '');
  const [imageCaption, setImageCaption] = useState(article.imageCaption || '');
  const [isBreaking, setIsBreaking] = useState(article.isBreaking);
  const [isTrending, setIsTrending] = useState(article.isTrending);
  const [monetizationEnabled, setMonetizationEnabled] = useState(article.monetizationEnabled !== false);
  const [advertisementCategory, setAdvertisementCategory] = useState(
    article.advertisementCategory || article.industry
  );
  const [scheduleDate, setScheduleDate] = useState('');
  const [targetLang, setTargetLang] = useState<LanguageCode>('fr');
  const [tab, setTab] = useState<InspectorTab>('review');

  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const canPublish = currentUser.role === 'super_admin' || currentUser.role === 'editor';

  const buildMergedArticle = (overrides: Partial<ArticleRecord> = {}): ArticleRecord => ({
    ...article,
    title,
    deck,
    content,
    industry,
    featuredImage: featuredImage.trim() || undefined,
    imageCaption: imageCaption.trim() || undefined,
    isBreaking,
    isTrending,
    monetizationEnabled,
    advertisementCategory,
    readingTimeMinutes: calculateReadingTime(content || ''),
    updatedAt: new Date().toISOString(),
    ...overrides,
  });

  const syncArticleAdPolicy = async (art: ArticleRecord) => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      await fetch(`/api/monetization/articles/${encodeURIComponent(art.slug)}/policy`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          articleId: art.id,
          articleTitle: art.title,
          advertisementCategory: art.advertisementCategory || art.industry,
          advertisementEnabled: art.monetizationEnabled !== false,
          authorName: art.authorName,
          views: art.views || 0,
          readingTimeMinutes: art.readingTimeMinutes,
          publishedAt: art.publishedAt,
        }),
      });
    } catch {
      // Non-fatal; Firestore remains updated
    }
  };

  const handleSave = async () => {
    setBusy('save');
    setError('');
    setFeedback('');
    try {
      const updated = buildMergedArticle();
      await saveDraftArticle(updated, false);
      await syncArticleAdPolicy(updated);
      await writeAuditLogToFirestore({
        actorUid: currentUser.id,
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        action: 'article_updated',
        resource: `article:${updated.id}`,
        details: `Saved draft changes for "${updated.title}".`,
      });
      onArticleChange(updated);
      setFeedback('Draft saved to Firestore.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const handleSuggestion = async (suggestion: string, action: 'accept' | 'reject') => {
    if (!article.editingReview) return;
    setError('');
    const accepted = new Set(article.editingReview.acceptedSuggestions);
    const rejected = new Set(article.editingReview.rejectedSuggestions);
    if (action === 'accept') {
      accepted.add(suggestion);
      rejected.delete(suggestion);
    } else {
      rejected.add(suggestion);
      accepted.delete(suggestion);
    }
    const updated = buildMergedArticle({
      editingReview: {
        ...article.editingReview,
        acceptedSuggestions: Array.from(accepted),
        rejectedSuggestions: Array.from(rejected),
      },
    });
    try {
      await saveDraftArticle(updated, false);
      onArticleChange(updated);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handlePublish = async () => {
    setBusy('publish');
    setError('');
    setFeedback('');
    try {
      const draft = buildMergedArticle();
      const published = await publishArticleToFirestore(draft);
      await syncArticleAdPolicy(published);
      await writeAuditLogToFirestore({
        actorUid: currentUser.id,
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        action: 'article_published',
        resource: `article:${published.id}`,
        details: `Published "${published.title}" to public Firestore edition.`,
      });
      onArticleChange(published);
      setFeedback('Published live to the public ChronicleAI edition.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const handleSchedule = async () => {
    if (!scheduleDate) {
      setError('Select a date and time before scheduling.');
      return;
    }
    setBusy('schedule');
    setError('');
    setFeedback('');
    try {
      const iso = new Date(scheduleDate).toISOString();
      const updated = buildMergedArticle({ status: 'scheduled', scheduledFor: iso });
      await saveDraftArticle(updated, false);
      await writeAuditLogToFirestore({
        actorUid: currentUser.id,
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        action: 'article_scheduled',
        resource: `article:${updated.id}`,
        details: `Scheduled "${updated.title}" for ${iso}.`,
      });
      onArticleChange(updated);
      setFeedback(`Scheduled for publication on ${new Date(scheduleDate).toLocaleString()}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const handleReject = async () => {
    setBusy('reject');
    setError('');
    try {
      const updated = buildMergedArticle({ status: 'rejected' });
      await saveDraftArticle(updated, false);
      await writeAuditLogToFirestore({
        actorUid: currentUser.id,
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        action: 'article_rejected',
        resource: `article:${updated.id}`,
        details: `Marked "${updated.title}" as rejected.`,
      });
      onArticleChange(updated);
      setFeedback('Article marked as rejected.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const handleDelete = async () => {
    setBusy('delete');
    setError('');
    try {
      await deleteArticleFromFirestore(article.id);
      await writeAuditLogToFirestore({
        actorUid: currentUser.id,
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        action: 'article_deleted',
        resource: `article:${article.id}`,
        details: `Deleted article "${article.title}".`,
      });
      onDeleted(article.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const handleTranslate = async () => {
    setBusy('translate');
    setError('');
    setFeedback('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Authentication expired.');
      const res = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          language: targetLang,
          article: buildMergedArticle(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Translation failed.');

      const updated = buildMergedArticle({
        translations: {
          ...article.translations,
          [targetLang]: data.translation,
        },
      });
      await saveDraftArticle(updated, false);
      if (updated.status === 'published') {
        await publishArticleToFirestore(updated);
      }
      await writeAuditLogToFirestore({
        actorUid: currentUser.id,
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        action: 'article_translated',
        resource: `article:${updated.id}`,
        details: `Translated "${updated.title}" into ${data.translation.languageLabel}.`,
      });
      onArticleChange(updated);
      setFeedback(`Translated into ${data.translation.languageLabel} and saved to Firestore.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--color-rule)]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to desk
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono text-[var(--color-ink-muted)] mr-2">
            Status: <strong className="text-[var(--color-ink)]">{article.status}</strong>
          </span>
          <button
            type="button"
            disabled={busy !== ''}
            onClick={() => void handleSave()}
            className="px-3.5 py-2 text-xs font-semibold border border-[var(--color-rule)] bg-white text-[var(--color-ink)] rounded hover:border-[var(--color-ink)] disabled:opacity-60"
          >
            {busy === 'save' ? 'Saving…' : 'Save Draft'}
          </button>
          {canPublish && (
            <>
              <button
                type="button"
                disabled={busy !== ''}
                onClick={() => void handleReject()}
                className="px-3.5 py-2 text-xs font-semibold border border-[var(--color-rule)] bg-white text-[var(--color-crimson)] rounded hover:border-[var(--color-crimson)] disabled:opacity-60"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={busy !== ''}
                onClick={() => void handlePublish()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[var(--color-ink)] text-[var(--color-paper)] rounded hover:bg-[#2F2A26] disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {busy === 'publish' ? 'Publishing…' : 'Approve & Publish'}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={busy !== ''}
            onClick={() => void handleDelete()}
            aria-label="Delete article"
            className="p-2 text-[var(--color-ink-muted)] hover:text-[var(--color-crimson)] border border-[var(--color-rule)] bg-white rounded"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-[#FAF1F1] border border-[var(--color-crimson)]/40 text-xs text-[var(--color-crimson)]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 bg-[#EFF6F1] border border-[#2F6846]/30 text-xs text-[#1F4B31]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-[var(--color-rule)] p-6 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-[var(--color-ink-muted)] mb-1">
              Headline
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2.5 border border-[var(--color-rule)] rounded font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ink)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--color-ink-muted)] mb-1">
              Deck / Summary
            </label>
            <textarea
              rows={2}
              value={deck}
              onChange={(e) => setDeck(e.target.value)}
              className="w-full px-3 py-2 border border-[var(--color-rule)] rounded font-[var(--font-serif)] text-base text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ink)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-muted)] mb-1">
                Primary Industry
              </label>
              <select
                value={industry}
                onChange={(e) => setIndustry(e.target.value as ArticleRecord['industry'])}
                className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm bg-white"
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-[var(--color-ink)] pb-2.5">
              <input
                type="checkbox"
                checked={isBreaking}
                onChange={(e) => setIsBreaking(e.target.checked)}
              />
              Mark as Breaking
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-[var(--color-ink)] pb-2.5">
              <input
                type="checkbox"
                checked={isTrending}
                onChange={(e) => setIsTrending(e.target.checked)}
              />
              Mark as Trending
            </label>
          </div>

          <div className="p-4 bg-[var(--color-paper)] border border-[var(--color-rule)] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[var(--color-ink)]">
                  Enable Advertisement Monetization
                </p>
                <p className="text-[11px] text-[var(--color-ink-muted)] mt-0.5">
                  Allows matched advertiser campaigns on this article and shares verified CPM revenue with the author.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-ink)] shrink-0">
                <input
                  type="checkbox"
                  checked={monetizationEnabled}
                  onChange={(e) => setMonetizationEnabled(e.target.checked)}
                />
                {monetizationEnabled ? 'Enabled' : 'Disabled'}
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--color-rule)]">
              <label className="text-[11px] font-semibold text-[var(--color-ink-muted)]">
                Ad Matching Category
              </label>
              <select
                value={advertisementCategory}
                onChange={(e) => setAdvertisementCategory(e.target.value)}
                className="px-2.5 py-1.5 border border-[var(--color-rule)] rounded text-xs bg-white text-[var(--color-ink)]"
              >
                {Array.from(new Set([article.industry, ...AD_CATEGORIES])).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            {article.adminAdsBlocked && (
              <div className="p-2.5 bg-[#FAF1F1] border border-[var(--color-crimson)]/40 text-[11px] text-[var(--color-crimson)]">
                <strong>Ads blocked by administrator.</strong>{' '}
                {article.adminAdsBlockReason || 'Advertising is temporarily disabled on this article by editorial moderation.'}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--color-ink-muted)] mb-1">
              Article Body (Markdown)
            </label>
            <textarea
              rows={18}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full px-3 py-2.5 border border-[var(--color-rule)] rounded font-mono text-xs leading-relaxed text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ink)]"
            />
          </div>

          {canPublish && (
            <div className="pt-4 border-t border-[var(--color-rule)] flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-semibold text-[var(--color-ink-muted)] mb-1">
                  Schedule Publication
                </label>
                <input
                  type="datetime-local"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-sm"
                />
              </div>
              <button
                type="button"
                disabled={busy !== ''}
                onClick={() => void handleSchedule()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-[var(--color-ink)] text-[var(--color-ink)] rounded hover:bg-[var(--color-paper-muted)]"
              >
                <Calendar className="w-3.5 h-3.5" />
                Schedule
              </button>
            </div>
          )}
        </div>

        <aside className="xl:col-span-5 bg-white border border-[var(--color-rule)] flex flex-col">
          <div className="flex border-b border-[var(--color-rule)] text-xs font-semibold">
            {(
              [
                ['review', 'Quality & Legal'],
                ['seo', 'SEO & Schema'],
                ['media', 'Art Direction'],
                ['translations', 'Translate'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex-1 py-3 px-2 whitespace-nowrap border-b-2 transition-colors ${
                  tab === key
                    ? 'border-[var(--color-crimson)] text-[var(--color-ink)]'
                    : 'border-transparent text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-5 space-y-6 text-xs leading-relaxed">
            {tab === 'review' && (
              <>
                {article.editingReview ? (
                  <section className="space-y-3">
                    <h3 className="font-semibold text-sm text-[var(--color-ink)]">
                      Editing Agent Suggestions
                    </h3>
                    <p className="text-[var(--color-ink-muted)]">
                      {article.editingReview.toneAssessment}
                    </p>
                    <ul className="space-y-2">
                      {article.editingReview.suggestions.map((s) => {
                        const accepted = article.editingReview?.acceptedSuggestions.includes(s);
                        const rejected = article.editingReview?.rejectedSuggestions.includes(s);
                        return (
                          <li
                            key={s}
                            className="p-3 bg-[var(--color-paper)] border border-[var(--color-rule)] space-y-2"
                          >
                            <p className="text-[var(--color-ink)]">{s}</p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleSuggestion(s, 'accept')}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border ${
                                  accepted
                                    ? 'bg-[#EFF6F1] border-[#1F6A3B] text-[#1F6A3B]'
                                    : 'bg-white border-[var(--color-rule)] text-[var(--color-ink)]'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                                {accepted ? 'Accepted' : 'Accept'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSuggestion(s, 'reject')}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border ${
                                  rejected
                                    ? 'bg-[#FAF1F1] border-[var(--color-crimson)] text-[var(--color-crimson)]'
                                    : 'bg-white border-[var(--color-rule)] text-[var(--color-ink-muted)]'
                                }`}
                              >
                                <X className="w-3 h-3" />
                                {rejected ? 'Rejected' : 'Reject'}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : (
                  <p className="text-[var(--color-ink-muted)]">
                    No AI editing suggestions recorded for this article.
                  </p>
                )}

                {article.factCheck && (
                  <section className="space-y-2 pt-4 border-t border-[var(--color-rule)]">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-sm text-[var(--color-ink)]">
                        Fact Checking Agent
                      </h3>
                      <span className="font-mono text-[var(--color-lapis)]">
                        {article.factCheck.verdict.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[var(--color-ink-muted)]">{article.factCheck.summary}</p>
                    <div className="space-y-2 pt-1">
                      {article.factCheck.checks.map((c, idx) => (
                        <div key={idx} className="p-2.5 border border-[var(--color-rule)]">
                          <p className="font-medium text-[var(--color-ink)]">{c.claim}</p>
                          <p className="text-[var(--color-ink-muted)] mt-0.5">
                            {c.status} · {c.note}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {article.compliance && (
                  <section className="space-y-2 pt-4 border-t border-[var(--color-rule)]">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-sm text-[var(--color-ink)]">
                        Compliance Agent
                      </h3>
                      <span className="font-mono text-[#1F6A3B]">
                        {article.compliance.verdict.replace('_', ' ')}
                      </span>
                    </div>
                    <p><strong>Copyright:</strong> {article.compliance.copyrightNote}</p>
                    <p><strong>Defamation:</strong> {article.compliance.defamationNote}</p>
                    <p><strong>Privacy:</strong> {article.compliance.privacyNote}</p>
                    <p><strong>Standards:</strong> {article.compliance.editorialStandardsNote}</p>
                  </section>
                )}

                {article.citations.length > 0 && (
                  <section className="space-y-2 pt-4 border-t border-[var(--color-rule)]">
                    <h3 className="font-semibold text-sm text-[var(--color-ink)]">
                      Grounded Citations
                    </h3>
                    <ul className="space-y-1.5">
                      {article.citations.map((c, idx) => {
                        const safe = safeExternalUrl(c.url);
                        return (
                          <li key={idx} className="flex items-center justify-between gap-2">
                            <span className="truncate">{c.title}</span>
                            {safe && (
                              <a
                                href={safe}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[var(--color-lapis)] shrink-0 inline-flex items-center gap-0.5 hover:underline"
                              >
                                Link <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </>
            )}

            {tab === 'seo' && (
              <div className="space-y-4">
                <div>
                  <p className="font-semibold text-[var(--color-ink)]">URL Slug</p>
                  <p className="font-mono text-[var(--color-lapis)] mt-0.5">/{article.slug}</p>
                </div>
                {article.seo ? (
                  <>
                    <div>
                      <p className="font-semibold text-[var(--color-ink)]">SEO Title</p>
                      <p className="mt-0.5 text-[var(--color-ink-muted)]">{article.seo.seoTitle}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-[var(--color-ink)]">Meta Description</p>
                      <p className="mt-0.5 text-[var(--color-ink-muted)]">
                        {article.seo.metaDescription}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[var(--color-ink)]">Keywords</p>
                      <p className="mt-0.5 text-[var(--color-ink-muted)]">
                        {article.seo.keywords.join(' · ')}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[var(--color-ink)] mb-1">JSON-LD Schema</p>
                      <pre className="p-3 bg-[var(--color-paper)] border border-[var(--color-rule)] overflow-x-auto font-mono text-[11px]">
                        {JSON.stringify(article.seo.schemaJsonLd, null, 2)}
                      </pre>
                    </div>
                  </>
                ) : (
                  <p className="text-[var(--color-ink-muted)]">
                    SEO metadata is populated automatically when running the AI pipeline.
                  </p>
                )}
              </div>
            )}

            {tab === 'media' && (
              <div className="space-y-4">
                <div>
                  <label className="block font-semibold text-[var(--color-ink)] mb-1">
                    Featured Image URL (HTTPS or generated asset path)
                  </label>
                  <input
                    value={featuredImage}
                    onChange={(e) => setFeaturedImage(e.target.value)}
                    placeholder="/src/assets/images/..."
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-ink)] mb-1">
                    Caption
                  </label>
                  <input
                    value={imageCaption}
                    onChange={(e) => setImageCaption(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--color-rule)] rounded text-xs"
                  />
                </div>
                {article.imageDirection && (
                  <div className="space-y-3 pt-3 border-t border-[var(--color-rule)]">
                    <h3 className="font-semibold text-sm text-[var(--color-ink)]">
                      Agent 7 Art-Direction Briefs
                    </h3>
                    <div>
                      <p className="font-semibold">Featured (16:9)</p>
                      <p className="text-[var(--color-ink-muted)] mt-0.5">
                        {article.imageDirection.featuredPrompt}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold">Thumbnail (4:3)</p>
                      <p className="text-[var(--color-ink-muted)] mt-0.5">
                        {article.imageDirection.thumbnailPrompt}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold">Social Card (16:9)</p>
                      <p className="text-[var(--color-ink-muted)] mt-0.5">
                        {article.imageDirection.socialPrompt}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'translations' && (
              <div className="space-y-4">
                <p className="text-[var(--color-ink-muted)]">
                  Run Agent 13 (Translation Agent) to publish multilingual editions directly alongside the English article.
                </p>
                <div className="flex items-center gap-2">
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value as LanguageCode)}
                    className="flex-1 px-3 py-2 border border-[var(--color-rule)] rounded bg-white text-xs"
                  >
                    {TRANSLATION_LANGUAGES.filter((l) => l.code !== 'en').map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy !== ''}
                    onClick={() => void handleTranslate()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--color-ink)] text-[var(--color-paper)] rounded text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {busy === 'translate' ? 'Translating…' : 'Translate'}
                  </button>
                </div>

                <div className="space-y-3 pt-2 border-t border-[var(--color-rule)]">
                  {Object.values(article.translations || {}).length === 0 ? (
                    <p className="text-[var(--color-ink-muted)]">No translations generated yet.</p>
                  ) : (
                    Object.values(article.translations).map((tr) => (
                      <div key={tr.language} className="p-3 border border-[var(--color-rule)] space-y-1">
                        <p className="font-semibold text-[var(--color-ink)]">{tr.languageLabel}</p>
                        <p className="font-[var(--font-display)] text-sm text-[var(--color-ink)]">
                          {tr.title}
                        </p>
                        <p className="text-[var(--color-ink-muted)] line-clamp-2">{tr.deck}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
