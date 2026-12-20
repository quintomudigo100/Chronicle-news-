import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { format } from 'date-fns';
import { ArrowLeft, Check, Copy, ExternalLink, Globe } from 'lucide-react';
import {
  safeExternalUrl,
  slugifyIndustry,
  type PublicArticle,
} from '../types.ts';
import { ArticleMedia } from './ArticleMedia.tsx';
import { AdSlot } from './AdSlot.tsx';
import {
  getPublishedArticleBySlugFromFirestore,
  listPublishedArticlesFromFirestore,
} from '../lib/firestoreDb.ts';

interface PublicArticlePageProps {
  slug: string;
  onNavigate: (path: string) => void;
}

export function PublicArticlePage({ slug, onNavigate }: PublicArticlePageProps) {
  const [article, setArticle] = useState<PublicArticle | null>(null);
  const [related, setRelated] = useState<PublicArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeLang, setActiveLang] = useState<string>('en');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setActiveLang('en');

    const load = async () => {
      try {
        const fsArticle = await getPublishedArticleBySlugFromFirestore(slug);
        if (fsArticle && active) {
          setArticle(fsArticle);
          const allPub = await listPublishedArticlesFromFirestore();
          const rel = allPub
            .filter((a) => a.id !== fsArticle.id)
            .sort((a, b) => Number(b.industry === fsArticle.industry) - Number(a.industry === fsArticle.industry))
            .slice(0, 4);
          if (active) setRelated(rel);
          window.scrollTo({ top: 0, behavior: 'auto' });
          return;
        }
      } catch {
        // Fall through to bundled public API edition
      }

      try {
        const res = await fetch(`/api/public/articles/${encodeURIComponent(slug)}`);
        if (!res.ok) throw new Error('Report not found.');
        const data = (await res.json()) as {
          article: PublicArticle;
          related: PublicArticle[];
        };
        if (!active) return;
        setArticle(data.article);
        setRelated(data.related);
        window.scrollTo({ top: 0, behavior: 'auto' });
      } catch {
        if (active) setError('This article could not be found in the published archive.');
      }
    };

    void load().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[960px] mx-auto px-5 md:px-8 py-16 space-y-5 animate-pulse">
        <div className="h-4 w-40 bg-[var(--color-paper-muted)] rounded" />
        <div className="h-12 w-3/4 bg-[var(--color-paper-muted)] rounded" />
        <div className="h-80 w-full bg-[var(--color-paper-muted)] rounded" />
      </div>
    );
  }

  if (error || !article) {
    return (
      <div className="max-w-[760px] mx-auto px-5 md:px-8 py-20 text-center space-y-4">
        <h1 className="font-[var(--font-display)] text-3xl font-semibold text-[var(--color-ink)]">
          Article unavailable
        </h1>
        <p className="text-[var(--color-ink-muted)]">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[var(--color-ink)] text-[var(--color-paper)] rounded-md"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to front page
        </button>
      </div>
    );
  }

  const availableTranslations = Object.values(article.translations || {});
  const translated = activeLang !== 'en' ? article.translations[activeLang] : null;
  const displayTitle = translated ? translated.title : article.title;
  const displayDeck = translated ? translated.deck : article.deck;
  const displayContent = translated ? translated.content : article.content;

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-8 md:py-12">
      <button
        type="button"
        onClick={() => onNavigate(`/industry/${slugifyIndustry(article.industry)}`)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] mb-6"
      >
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        {article.industry} Desk
      </button>

      {/* Article Masthead */}
      <header className="max-w-4xl space-y-4 pb-8 border-b border-[var(--color-ink)]">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--color-ink-muted)]">
          {article.isBreaking && (
            <>
              <span className="text-[var(--color-crimson)] font-semibold">Breaking</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="font-semibold text-[var(--color-ink)]">{article.industry}</span>
          {article.secondaryIndustries.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{article.secondaryIndustries.join(' / ')}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{article.readingTimeMinutes} min read</span>
        </div>

        <h1 className="font-[var(--font-display)] text-[clamp(2rem,4vw,3.4rem)] leading-[1.08] font-bold tracking-tight text-[var(--color-ink)]">
          {displayTitle}
        </h1>

        <p className="font-[var(--font-serif)] text-xl leading-relaxed text-[#3A352F] max-w-3xl">
          {displayDeck}
        </p>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 text-sm">
          <div>
            <p className="font-semibold text-[var(--color-ink)]">
              By {article.authorName}
              <span className="font-normal text-[var(--color-ink-muted)]">
                {' '}· {article.authorTitle}
              </span>
            </p>
            <p className="text-xs font-mono tabular-nums text-[var(--color-ink-muted)] mt-0.5">
              {article.publishedAt
                ? format(new Date(article.publishedAt), 'MMMM d, yyyy · HH:mm')
                : 'Published'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {availableTranslations.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs">
                <Globe className="w-3.5 h-3.5 text-[var(--color-ink-muted)]" aria-hidden="true" />
                <select
                  aria-label="Reading language"
                  value={activeLang}
                  onChange={(e) => setActiveLang(e.target.value)}
                  className="px-2 py-1.5 bg-white border border-[var(--color-rule)] rounded text-xs font-medium text-[var(--color-ink)]"
                >
                  <option value="en">English</option>
                  {availableTranslations.map((t) => (
                    <option key={t.language} value={t.language}>
                      {t.languageLabel}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[var(--color-rule)] bg-white text-[var(--color-ink)] rounded-md hover:border-[var(--color-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Link copied' : 'Share link'}
            </button>
          </div>
        </div>
      </header>

      {/* Featured Image */}
      {article.featuredImage && (
        <figure className="mt-8">
          <ArticleMedia
            src={article.featuredImage}
            alt={article.imageAlt || article.title}
            industry={article.industry}
            aspectClassName="aspect-[16/9]"
          />
          {article.imageCaption && (
            <figcaption className="mt-2.5 font-[var(--font-serif)] italic text-xs text-[var(--color-ink-muted)]">
              {article.imageCaption}
            </figcaption>
          )}
        </figure>
      )}

      {/* Asymmetric Reading Canvas: 70% Essay / 30% Margin Rail */}
      <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div
          className="lg:col-span-8 max-w-[68ch] article-prose"
          dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
        >
          <ReactMarkdown
            components={{
              a: ({ href, children }) => {
                const safe = safeExternalUrl(href);
                if (!safe) return <span>{children}</span>;
                return (
                  <a href={safe} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                );
              },
            }}
          >
            {displayContent}
          </ReactMarkdown>

          {/* Keywords row — unboxed editorial metadata */}
          {article.keywords.length > 0 && (
            <div className="mt-12 pt-5 border-t border-[var(--color-rule)] text-xs text-[var(--color-ink-muted)]">
              <span className="font-semibold text-[var(--color-ink)] mr-2">Topics:</span>
              {article.keywords.join(' · ')}
            </div>
          )}

          {article.monetizationEnabled !== false && !article.adminAdsBlocked && (
            <AdSlot
              placement="article_inline"
              category={article.advertisementCategory || article.industry}
              articleSlug={article.slug}
              articleTitle={article.title}
              keywords={article.keywords}
              authorId={article.authorId || article.authorName}
              authorName={article.authorName}
              monetized={true}
              useAi={true}
              className="mt-10"
            />
          )}
        </div>

        <aside className="lg:col-span-4 space-y-8 lg:border-l lg:border-[var(--color-rule)] lg:pl-8">
          {/* Citations */}
          {article.citations && article.citations.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)] pb-2 border-b border-[var(--color-ink)]">
                Sources & Citations
              </h2>
              <ul className="space-y-3">
                {article.citations.map((cite, idx) => {
                  const safe = safeExternalUrl(cite.url);
                  return (
                    <li key={`${cite.url}-${idx}`} className="text-xs leading-relaxed">
                      <p className="font-semibold text-[var(--color-ink)]">
                        {idx + 1}. {cite.title}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-[var(--color-ink-muted)] mt-0.5">
                        <span>{cite.publisher || 'Verified source'}</span>
                        {safe && (
                          <a
                            href={safe}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--color-lapis)] hover:underline whitespace-nowrap shrink-0"
                          >
                            Source
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {article.monetizationEnabled !== false && !article.adminAdsBlocked && (
            <AdSlot
              placement="article_rail"
              category={article.advertisementCategory || article.industry}
              articleSlug={article.slug}
              articleTitle={article.title}
              keywords={article.keywords}
              authorId={article.authorId || article.authorName}
              authorName={article.authorName}
              monetized={true}
            />
          )}

          {/* Related Articles */}
          {related.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)] pb-2 border-b border-[var(--color-ink)]">
                Related Reports
              </h2>
              <div className="divide-y divide-[var(--color-rule)]">
                {related.map((rel) => (
                  <article
                    key={rel.id}
                    onClick={() => onNavigate(`/article/${rel.slug}`)}
                    className="py-4 group cursor-pointer"
                  >
                    <p className="text-xs text-[var(--color-ink-muted)]">
                      {rel.industry} · {rel.readingTimeMinutes} min read
                    </p>
                    <h3 className="mt-1 font-[var(--font-display)] text-base font-semibold leading-snug text-[var(--color-ink)] group-hover:text-[var(--color-crimson)] transition-colors">
                      {rel.title}
                    </h3>
                  </article>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
