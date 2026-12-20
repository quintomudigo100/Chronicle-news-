import { formatDistanceToNow } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import {
  FEATURED_INDUSTRIES,
  slugifyIndustry,
  type PublicArticle,
} from '../types.ts';
import { ArticleMedia } from './ArticleMedia.tsx';
import { AdSlot } from './AdSlot.tsx';

interface PublicHomePageProps {
  articles: PublicArticle[];
  onNavigate: (path: string) => void;
}

function formatPublished(dateStr?: string): string {
  if (!dateStr) return 'Recently published';
  try {
    return formatDistanceToNow(new Date(dateStr), { addSuffix: true });
  } catch {
    return 'Recently published';
  }
}

export function PublicHomePage({ articles, onNavigate }: PublicHomePageProps) {
  if (articles.length === 0) {
    return (
      <section className="max-w-[1240px] mx-auto px-5 md:px-8 py-20 text-center">
        <h1 className="font-[var(--font-display)] text-3xl font-semibold text-[var(--color-ink)]">
          Today’s edition is being prepared
        </h1>
        <p className="mt-3 text-[var(--color-ink-muted)] max-w-md mx-auto">
          New reports appear here immediately upon editorial publication.
        </p>
      </section>
    );
  }

  const lead = articles.find((a) => a.featuredImage && a.isBreaking) || articles[0];
  const secondary = articles
    .filter((a) => a.id !== lead.id && a.featuredImage)
    .slice(0, 4);
  const breaking = articles.filter((a) => a.id !== lead.id && (a.isBreaking || a.isTrending)).slice(0, 4);
  const dispatchIds = new Set([lead.id, ...secondary.map((s) => s.id)]);
  const wireDispatches = articles.filter((a) => !dispatchIds.has(a.id)).slice(0, 6);

  return (
    <div className="max-w-[1240px] mx-auto px-5 md:px-8 py-8 md:py-10 space-y-14">
      {/* Edition Dateline */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--color-ink)] text-xs text-[var(--color-ink-muted)]">
        <span className="font-medium text-[var(--color-ink)]">
          {new Date().toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}
        </span>
        <span>
          Global Edition · {articles.length} published report{articles.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Tier 1: Lead Story + Breaking / Trending Rail */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <article
          onClick={() => onNavigate(`/article/${lead.slug}`)}
          className="lg:col-span-8 group cursor-pointer flex flex-col"
        >
          <ArticleMedia
            src={lead.featuredImage}
            alt={lead.imageAlt || lead.title}
            industry={lead.industry}
            aspectClassName="aspect-[16/9]"
          />
          {lead.imageCaption && (
            <p className="mt-2 font-[var(--font-serif)] italic text-xs text-[var(--color-ink-muted)]">
              {lead.imageCaption}
            </p>
          )}
          <div className="mt-5 flex items-center gap-2 text-xs font-medium text-[var(--color-ink-muted)]">
            {lead.isBreaking ? (
              <span className="text-[var(--color-crimson)] font-semibold">Breaking</span>
            ) : (
              <span className="text-[var(--color-ink)] font-semibold">{lead.industry}</span>
            )}
            <span aria-hidden="true">·</span>
            <span>{lead.industry}</span>
            <span aria-hidden="true">·</span>
            <span>{formatPublished(lead.publishedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>{lead.readingTimeMinutes} min read</span>
          </div>
          <h1 className="mt-2 font-[var(--font-display)] text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.08] font-bold tracking-tight text-[var(--color-ink)] group-hover:text-[var(--color-crimson)] transition-colors">
            {lead.title}
          </h1>
          <p className="mt-3 font-[var(--font-serif)] text-lg leading-relaxed text-[#3A352F] max-w-3xl">
            {lead.deck}
          </p>
          <p className="mt-3 text-xs text-[var(--color-ink-muted)]">
            By <span className="font-semibold text-[var(--color-ink)]">{lead.authorName}</span> · {lead.authorTitle}
          </p>
        </article>

        {/* Right Rail: Breaking & Trending */}
        <aside className="lg:col-span-4 lg:border-l lg:border-[var(--color-rule)] lg:pl-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-ink)]">
              <h2 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-ink)]">
                Trending Dispatches
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/latest')}
                className="text-xs font-medium text-[var(--color-lapis)] hover:underline whitespace-nowrap shrink-0"
              >
                All latest
              </button>
            </div>

            <div className="divide-y divide-[var(--color-rule)]">
              {breaking.map((story, idx) => (
                <article
                  key={story.id}
                  onClick={() => onNavigate(`/article/${story.slug}`)}
                  className="py-5 group cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs text-[var(--color-ink-muted)]">
                    <span className="font-mono tabular-nums text-[var(--color-crimson)] font-medium">
                      0{idx + 1}.
                    </span>
                    <span className="font-medium text-[var(--color-ink)]">{story.industry}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatPublished(story.publishedAt)}</span>
                  </div>
                  <h3 className="mt-1.5 font-[var(--font-display)] text-xl font-semibold leading-snug text-[var(--color-ink)] group-hover:text-[var(--color-crimson)] transition-colors">
                    {story.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-[var(--color-ink-muted)] line-clamp-2 leading-relaxed">
                    {story.deck}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </aside>
      </section>

      <AdSlot
        placement="home_leaderboard"
        category={lead.industry}
        keywords={lead.keywords}
      />

      {/* Tier 2: Secondary Featured Grid */}
      {secondary.length > 0 && (
        <section className="pt-8 border-t border-[var(--color-ink)] space-y-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-[var(--font-display)] text-2xl font-semibold text-[var(--color-ink)]">
              Featured Reports
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/explore')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink)] hover:text-[var(--color-crimson)] whitespace-nowrap shrink-0"
            >
              Browse archive
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-7">
            {secondary.map((story) => (
              <article
                key={story.id}
                onClick={() => onNavigate(`/article/${story.slug}`)}
                className="group cursor-pointer flex flex-col"
              >
                <ArticleMedia
                  src={story.featuredImage}
                  alt={story.imageAlt || story.title}
                  industry={story.industry}
                  aspectClassName="aspect-[4/3]"
                />
                <div className="mt-3 flex items-center gap-1.5 text-xs text-[var(--color-ink-muted)]">
                  <span className="font-semibold text-[var(--color-ink)]">{story.industry}</span>
                  <span aria-hidden="true">·</span>
                  <span>{story.readingTimeMinutes} min</span>
                </div>
                <h3 className="mt-1.5 font-[var(--font-display)] text-lg font-semibold leading-snug text-[var(--color-ink)] group-hover:text-[var(--color-crimson)] transition-colors">
                  {story.title}
                </h3>
                <p className="mt-2 text-sm text-[var(--color-ink-muted)] leading-relaxed line-clamp-3">
                  {story.deck}
                </p>
                <p className="mt-auto pt-3 text-xs text-[var(--color-ink-muted)]">
                  {story.authorName} · {formatPublished(story.publishedAt)}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Tier 3: Featured Industries Bar + Latest Wire Rows */}
      <section className="pt-8 border-t border-[var(--color-rule)] grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-4 space-y-4">
          <h2 className="font-[var(--font-display)] text-2xl font-semibold text-[var(--color-ink)]">
            Industries
          </h2>
          <p className="text-sm text-[var(--color-ink-muted)] leading-relaxed">
            Explore dedicated newsroom beats covering global capital, regulation, science, and emerging digital networks.
          </p>
          <div className="divide-y divide-[var(--color-rule)] border-t border-b border-[var(--color-rule)]">
            {FEATURED_INDUSTRIES.map((industry) => {
              const count = articles.filter(
                (a) => a.industry === industry || a.secondaryIndustries.includes(industry)
              ).length;
              return (
                <button
                  key={industry}
                  type="button"
                  onClick={() => onNavigate(`/industry/${slugifyIndustry(industry)}`)}
                  className="w-full py-3 flex items-center justify-between text-sm hover:text-[var(--color-crimson)] transition-colors group"
                >
                  <span className="font-medium text-[var(--color-ink)] group-hover:text-[var(--color-crimson)]">
                    {industry} News
                  </span>
                  <span className="font-mono tabular-nums text-xs text-[var(--color-ink-muted)]">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-[var(--font-display)] text-2xl font-semibold text-[var(--color-ink)]">
              More from the Desk
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/latest')}
              className="text-xs font-medium text-[var(--color-lapis)] hover:underline whitespace-nowrap shrink-0"
            >
              View all news
            </button>
          </div>
          <div className="divide-y divide-[var(--color-rule)] border-t border-[var(--color-rule)]">
            {wireDispatches.map((story) => (
              <article
                key={story.id}
                onClick={() => onNavigate(`/article/${story.slug}`)}
                className="py-5 grid grid-cols-1 md:grid-cols-12 gap-4 group cursor-pointer"
              >
                <div className="md:col-span-3 text-xs text-[var(--color-ink-muted)] space-y-1">
                  <p className="font-semibold text-[var(--color-ink)]">{story.industry}</p>
                  <p>{formatPublished(story.publishedAt)}</p>
                  <p>{story.readingTimeMinutes} min read</p>
                </div>
                <div className="md:col-span-9 space-y-1.5">
                  <h3 className="font-[var(--font-display)] text-xl font-semibold leading-snug text-[var(--color-ink)] group-hover:text-[var(--color-crimson)] transition-colors">
                    {story.title}
                  </h3>
                  <p className="text-sm text-[var(--color-ink-muted)] leading-relaxed">
                    {story.deck}
                  </p>
                  <p className="text-xs text-[var(--color-ink-muted)] pt-0.5">
                    By {story.authorName}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <AdSlot
        placement="home_native"
        category="Business"
      />
    </div>
  );
}
