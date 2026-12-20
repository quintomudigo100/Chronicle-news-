import { format } from 'date-fns';
import type { PublicArticle } from '../types.ts';
import { ArticleMedia } from './ArticleMedia.tsx';
import { AdSlot } from './AdSlot.tsx';

interface PublicLatestPageProps {
  articles: PublicArticle[];
  onNavigate: (path: string) => void;
}

export function PublicLatestPage({ articles, onNavigate }: PublicLatestPageProps) {
  return (
    <div className="max-w-[1120px] mx-auto px-5 md:px-8 py-10 space-y-8">
      <header className="pb-6 border-b border-[var(--color-ink)]">
        <p className="text-xs font-semibold tracking-wider uppercase text-[var(--color-crimson)]">
          Wire Edition
        </p>
        <h1 className="mt-1 font-[var(--font-display)] text-4xl font-bold tracking-tight text-[var(--color-ink)]">
          Latest News
        </h1>
        <p className="mt-2 text-[var(--color-ink-muted)] max-w-2xl">
          Chronological dispatches published across global business, technology, science, policy, and digital economy desks.
        </p>
      </header>

      <AdSlot placement="latest_native" category="Business" />

      {articles.length === 0 ? (
        <p className="py-12 text-center text-[var(--color-ink-muted)]">
          No published reports available yet.
        </p>
      ) : (
        <div className="divide-y divide-[var(--color-rule)]">
          {articles.map((article) => (
            <article
              key={article.id}
              onClick={() => onNavigate(`/article/${article.slug}`)}
              className="py-7 grid grid-cols-1 md:grid-cols-12 gap-6 items-start group cursor-pointer"
            >
              <div className="md:col-span-3 text-xs text-[var(--color-ink-muted)] space-y-1">
                <p className="font-mono tabular-nums text-[var(--color-ink)]">
                  {article.publishedAt
                    ? format(new Date(article.publishedAt), 'MMM d, yyyy · HH:mm')
                    : 'Just published'}
                </p>
                <p className="font-semibold text-[var(--color-crimson)]">{article.industry}</p>
                <p>{article.readingTimeMinutes} min read</p>
              </div>

              <div className={article.featuredImage ? 'md:col-span-6 space-y-2' : 'md:col-span-9 space-y-2'}>
                <h2 className="font-[var(--font-display)] text-2xl font-semibold leading-snug text-[var(--color-ink)] group-hover:text-[var(--color-crimson)] transition-colors">
                  {article.title}
                </h2>
                <p className="font-[var(--font-serif)] text-base leading-relaxed text-[#3A352F]">
                  {article.deck}
                </p>
                <p className="text-xs text-[var(--color-ink-muted)] pt-1">
                  By {article.authorName} · {article.authorTitle}
                </p>
              </div>

              {article.featuredImage && (
                <div className="md:col-span-3">
                  <ArticleMedia
                    src={article.featuredImage}
                    alt={article.imageAlt || article.title}
                    industry={article.industry}
                    aspectClassName="aspect-[4/3]"
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
