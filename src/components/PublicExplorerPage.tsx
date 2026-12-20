import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { format } from 'date-fns';
import {
  INDUSTRIES,
  slugifyIndustry,
  type PublicArticle,
} from '../types.ts';
import { ArticleMedia } from './ArticleMedia.tsx';
import { AdSlot } from './AdSlot.tsx';

interface PublicExplorerPageProps {
  onNavigate: (path: string) => void;
}

export function PublicExplorerPage({ onNavigate }: PublicExplorerPageProps) {
  const [queryText, setQueryText] = useState('');
  const [industry, setIndustry] = useState('all');
  const [author, setAuthor] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [results, setResults] = useState<PublicArticle[]>([]);
  const [authors, setAuthors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (queryText.trim()) params.set('q', queryText.trim());
        if (industry !== 'all') params.set('industry', industry);
        if (author !== 'all') params.set('author', author);
        if (dateRange !== 'all') params.set('dateRange', dateRange);
        const res = await fetch(`/api/public/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Unable to load archive results.');
        const data = (await res.json()) as {
          articles: PublicArticle[];
          authors: string[];
        };
        setResults(data.articles);
        setAuthors(data.authors);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('Search archive is temporarily unavailable.');
        }
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [queryText, industry, author, dateRange]);

  const hasFilters = queryText.trim() !== '' || industry !== 'all' || author !== 'all' || dateRange !== 'all';

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-10 space-y-8">
      <header className="pb-6 border-b border-[var(--color-ink)]">
        <p className="text-xs font-semibold tracking-wider uppercase text-[var(--color-crimson)]">
          Searchable Archive
        </p>
        <h1 className="mt-1 font-[var(--font-display)] text-4xl font-bold tracking-tight text-[var(--color-ink)]">
          Explore Reports
        </h1>
        <p className="mt-2 text-[var(--color-ink-muted)] max-w-2xl">
          Search every published ChronicleAI report by keyword, topic phrase, industry beat, publication window, or correspondent.
        </p>
      </header>

      {/* Search & Filter Toolbar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pb-6 border-b border-[var(--color-rule)]">
        <div className="md:col-span-5 relative">
          <Search
            className="w-4 h-4 text-[var(--color-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search headlines, topics, or keywords..."
            aria-label="Search archive"
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-[var(--color-rule)] rounded-md text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:outline-none focus:border-[var(--color-ink)]"
          />
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter by industry"
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            className="w-full px-3 py-2.5 bg-white border border-[var(--color-rule)] rounded-md text-sm text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ink)]"
          >
            <option value="all">All industries</option>
            {INDUSTRIES.map((ind) => (
              <option key={ind} value={slugifyIndustry(ind)}>
                {ind}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter by date"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="w-full px-3 py-2.5 bg-white border border-[var(--color-rule)] rounded-md text-sm text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ink)]"
          >
            <option value="all">Any date</option>
            <option value="24h">Past 24 hours</option>
            <option value="7d">Past 7 days</option>
            <option value="30d">Past 30 days</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter by author"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            className="w-full px-3 py-2.5 bg-white border border-[var(--color-rule)] rounded-md text-sm text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ink)]"
          >
            <option value="all">All authors</option>
            {authors.map((a) => (
              <option key={a} value={a.toLowerCase()}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-[var(--color-ink-muted)]">
        <span className="font-mono tabular-nums">
          {loading ? 'Searching archive…' : `${results.length} matching article${results.length === 1 ? '' : 's'}`}
        </span>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              setIndustry('all');
              setAuthor('all');
              setDateRange('all');
            }}
            className="inline-flex items-center gap-1 font-medium text-[var(--color-crimson)] hover:underline"
          >
            <X className="w-3.5 h-3.5" />
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 border border-[var(--color-crimson)]/40 bg-[#FAF1F1] text-sm text-[var(--color-crimson)] rounded-md">
          {error}
        </div>
      )}

      {!loading && results.length === 0 ? (
        <div className="py-16 text-center space-y-2 border-t border-[var(--color-rule)]">
          <p className="font-[var(--font-display)] text-2xl font-semibold text-[var(--color-ink)]">
            No matching reports found
          </p>
          <p className="text-sm text-[var(--color-ink-muted)]">
            Try broadening your keywords or selecting a different industry beat.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
          {results.map((article) => (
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

      <AdSlot
        placement="search_native"
        category={industry !== 'all' ? industry : ''}
        keywords={queryText.trim() ? queryText.trim().split(/\s+/).slice(0, 6) : []}
      />
    </div>
  );
}
