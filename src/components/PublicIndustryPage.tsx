import { format } from 'date-fns';
import {
  FEATURED_INDUSTRIES,
  INDUSTRIES,
  slugifyIndustry,
  type PublicArticle,
} from '../types.ts';
import { ArticleMedia } from './ArticleMedia.tsx';
import { AdSlot } from './AdSlot.tsx';

interface PublicIndustryPageProps {
  industrySlug: string;
  articles: PublicArticle[];
  onNavigate: (path: string) => void;
}

export function PublicIndustryPage({
  industrySlug,
  articles,
  onNavigate,
}: PublicIndustryPageProps) {
  const matchedIndustry =
    INDUSTRIES.find((ind) => slugifyIndustry(ind) === industrySlug) || 'Business';

  const filtered = articles.filter(
    (a) =>
      slugifyIndustry(a.industry) === industrySlug ||
      a.secondaryIndustries.some((sec) => slugifyIndustry(sec) === industrySlug)
  );

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-10 space-y-8">
      <header className="pb-6 border-b border-[var(--color-ink)] space-y-4">
        <div>
          <p className="text-xs font-semibold tracking-wider uppercase text-[var(--color-crimson)]">
            Industry Desk
          </p>
          <h1 className="mt-1 font-[var(--font-display)] text-4xl font-bold tracking-tight text-[var(--color-ink)]">
            {matchedIndustry} News
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[var(--color-ink-muted)] pt-1">
          {FEATURED_INDUSTRIES.map((ind) => {
            const slug = slugifyIndustry(ind);
            const active = slug === industrySlug;
            return (
              <button
                key={ind}
                type="button"
                onClick={() => onNavigate(`/industry/${slug}`)}
                className={`whitespace-nowrap shrink-0 pb-1 transition-colors ${
                  active
                    ? 'text-[var(--color-ink)] border-b-2 border-[var(--color-crimson)]'
                    : 'hover:text-[var(--color-ink)]'
                }`}
              >
                {ind}
              </button>
            );
          })}
        </div>
      </header>

      <AdSlot placement="category_banner" category={matchedIndustry} />

      {filtered.length === 0 ? (
        <div className="py-16 text-center space-y-3">
          <p className="font-[var(--font-display)] text-2xl font-semibold text-[var(--color-ink)]">
            No {matchedIndustry.toLowerCase()} reports published yet
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/explore')}
            className="text-sm font-medium text-[var(--color-lapis)] hover:underline"
          >
            Browse the full archive
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
          {filtered.map((article) => (
            <article
              key={article.id}
              onClick={() => onNavigate(`/article/${article.slug}`)}
              className="group cursor-pointer flex flex-col border-b border-[var(--color-rule)] pb-6"
            >
              <ArticleMedia
                src={article.featuredImage}
                alt={article.imageAlt || article.title}
                industry={article.industry}
                aspectClassName="aspect-[4/3]"
              />
              <div className="mt-3 flex items-center gap-2 text-xs text-[var(--color-ink-muted)]">
                <span className="font-semibold text-[var(--color-ink)]">{article.industry}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {article.publishedAt
                    ? format(new Date(article.publishedAt), 'MMM d, yyyy')
                    : 'Recent'}
                </span>
              </div>
              <h2 className="mt-1.5 font-[var(--font-display)] text-xl font-semibold leading-snug text-[var(--color-ink)] group-hover:text-[var(--color-crimson)] transition-colors">
                {article.title}
              </h2>
              <p className="mt-2 text-sm text-[var(--color-ink-muted)] leading-relaxed line-clamp-3">
                {article.deck}
              </p>
              <p className="mt-auto pt-3 text-xs text-[var(--color-ink-muted)]">
                By {article.authorName} · {article.readingTimeMinutes} min read
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
