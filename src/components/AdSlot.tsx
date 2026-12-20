import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Play } from 'lucide-react';
import {
  safeExternalUrl,
  type AdPlacement,
  type ServedAd,
} from '../types.ts';

interface AdSlotProps {
  placement: AdPlacement;
  category?: string;
  articleSlug?: string;
  articleTitle?: string;
  keywords?: string[];
  authorId?: string;
  authorName?: string;
  authorEmail?: string;
  monetized?: boolean;
  excludeCampaignIds?: string[];
  useAi?: boolean;
  className?: string;
}

const ACCENT_STYLES: Record<NonNullable<ServedAd['accentTone']>, string> = {
  ink: 'bg-[#171412] text-[#FBF9F5]',
  lapis: 'bg-[#1B365D] text-[#F7F9FC]',
  crimson: 'bg-[#8B1E24] text-[#FDF8F8]',
  emerald: 'bg-[#1E4D3B] text-[#F5FBF8]',
};

const VISITOR_STORAGE_KEY = 'chronicle_ad_vid';

function getOrCreateVisitorId(): string {
  try {
    let existing = sessionStorage.getItem(VISITOR_STORAGE_KEY);
    if (!existing) {
      existing = `v-${Math.random().toString(36).slice(2, 12)}-${Date.now().toString(36)}`;
      sessionStorage.setItem(VISITOR_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return 'v-ephemeral';
  }
}

export function AdSlot({
  placement,
  category = '',
  articleSlug = '',
  articleTitle = '',
  keywords = [],
  authorId = '',
  authorName = '',
  authorEmail = '',
  monetized = false,
  excludeCampaignIds = [],
  useAi = false,
  className = '',
}: AdSlotProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [ad, setAd] = useState<ServedAd | null>(null);
  const [tracked, setTracked] = useState(false);

  // Lazy-load when approaching viewport
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Fetch contextually matched ad
  useEffect(() => {
    if (!shouldLoad) return;
    let active = true;
    setTracked(false);

    const params = new URLSearchParams({ placement });
    if (category) params.set('category', category);
    if (articleSlug) params.set('articleSlug', articleSlug);
    if (articleTitle) params.set('title', articleTitle);
    if (keywords.length > 0) params.set('keywords', keywords.slice(0, 12).join(','));
    if (authorId) params.set('authorId', authorId);
    if (authorName) params.set('authorName', authorName);
    if (authorEmail) params.set('authorEmail', authorEmail);
    if (monetized) params.set('monetized', '1');
    if (excludeCampaignIds.length > 0) params.set('exclude', excludeCampaignIds.join(','));
    if (useAi) params.set('ai', '1');

    fetch(`/api/ads/serve?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : { ad: null }))
      .then((data: { ad: ServedAd | null }) => {
        if (active) setAd(data.ad || null);
      })
      .catch(() => {
        if (active) setAd(null);
      });

    return () => {
      active = false;
    };
  }, [
    shouldLoad,
    placement,
    category,
    articleSlug,
    articleTitle,
    monetized,
    useAi,
  ]);

  // Verified viewable impression tracking (fires once when >= 50% visible)
  useEffect(() => {
    if (!ad || tracked || !containerRef.current) return;
    const el = containerRef.current;

    const sendImpression = () => {
      setTracked(true);
      void fetch('/api/ads/impression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          impressionToken: ad.impressionToken,
          eventId: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          visitorId: getOrCreateVisitorId(),
        }),
      }).catch(() => {});
    };

    if (typeof IntersectionObserver === 'undefined') {
      sendImpression();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.4)) {
          sendImpression();
          observer.disconnect();
        }
      },
      { threshold: [0.4] }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ad, tracked]);

  if (!ad) {
    return <div ref={containerRef} className={className} aria-hidden="true" />;
  }

  const safeDest = safeExternalUrl(ad.destinationUrl) || '#';
  const safeMedia = safeExternalUrl(ad.mediaUrl);
  const toneClass = ACCENT_STYLES[ad.accentTone || 'ink'];
  const isLeaderboard = placement === 'home_leaderboard' || placement === 'category_banner';
  const isRail = placement === 'article_rail';

  const handleClick = () => {
    void fetch('/api/ads/click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ impressionToken: ad.impressionToken }),
    }).catch(() => {});
  };

  return (
    <aside
      ref={containerRef}
      aria-label="Sponsored content"
      className={`border border-[var(--color-rule)] bg-[#F7F3EC] ${className}`}
    >
      <div className="px-4 py-2 border-b border-[var(--color-rule)] flex items-center justify-between gap-2 text-[11px] text-[var(--color-ink-muted)]">
        <span className="font-semibold tracking-wider uppercase text-[var(--color-ink)]">
          {ad.format === 'sponsored_article' ? 'Sponsored Briefing' : 'Advertisement'}
        </span>
        <span className="truncate">
          {ad.advertiserName}
          {ad.matchReason ? ` · ${ad.matchReason}` : ''}
        </span>
      </div>

      {isLeaderboard ? (
        <div className="p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            {safeMedia ? (
              <img
                src={safeMedia}
                alt={ad.headline}
                referrerPolicy="no-referrer"
                className="w-24 h-16 object-cover border border-[var(--color-rule)] shrink-0"
              />
            ) : (
              <div
                className={`w-16 h-16 shrink-0 flex items-center justify-center font-[var(--font-display)] text-lg font-bold ${toneClass}`}
                aria-hidden="true"
              >
                {ad.advertiserName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <p className="font-[var(--font-display)] text-lg md:text-xl font-semibold text-[var(--color-ink)] leading-snug">
                {ad.headline}
              </p>
              <p className="text-xs md:text-sm text-[var(--color-ink-muted)] line-clamp-2 max-w-2xl">
                {ad.bodyCopy}
              </p>
            </div>
          </div>

          <a
            href={safeDest}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={handleClick}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[var(--color-ink)] text-[var(--color-paper)] rounded hover:bg-[#2F2A26] whitespace-nowrap shrink-0 transition-colors"
          >
            {ad.ctaLabel}
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      ) : (
        <div className={isRail ? 'p-4 space-y-3' : 'p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center'}>
          <div className={isRail ? 'space-y-2.5' : 'md:col-span-4'}>
            {safeMedia ? (
              ad.format === 'video' ? (
                <div className="relative aspect-[16/9] bg-black overflow-hidden border border-[var(--color-rule)]">
                  <video
                    src={safeMedia}
                    controls
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <img
                  src={safeMedia}
                  alt={ad.headline}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[16/9] object-cover border border-[var(--color-rule)]"
                />
              )
            ) : (
              <div
                className={`w-full aspect-[16/9] p-4 flex flex-col justify-between ${toneClass}`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest opacity-80">
                  <span>{ad.targetCategories[0] || 'Sponsor'}</span>
                  {ad.format === 'video' && <Play className="w-3.5 h-3.5" />}
                </div>
                <p className="font-[var(--font-display)] text-lg font-semibold leading-tight">
                  {ad.advertiserName}
                </p>
              </div>
            )}
          </div>

          <div className={isRail ? 'space-y-2' : 'md:col-span-8 space-y-2'}>
            <h3 className="font-[var(--font-display)] text-lg font-semibold leading-snug text-[var(--color-ink)]">
              {ad.headline}
            </h3>
            <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
              {ad.bodyCopy}
            </p>
            <div className="pt-1">
              <a
                href={safeDest}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={handleClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[var(--color-ink)] bg-white text-[var(--color-ink)] rounded hover:bg-[var(--color-ink)] hover:text-white transition-colors whitespace-nowrap"
              >
                {ad.ctaLabel}
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
