import { slugifyIndustry, FEATURED_INDUSTRIES } from '../types.ts';

interface PublicFooterProps {
  onNavigate: (path: string) => void;
}

export function PublicFooter({ onNavigate }: PublicFooterProps) {
  return (
    <footer className="mt-20 border-t border-[var(--color-ink)] bg-[var(--color-paper-muted)]/60">
      <div className="max-w-[1240px] mx-auto px-5 md:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-[var(--color-rule)]">
          <div className="md:col-span-4 space-y-3">
            <p className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-[var(--color-ink)]">
              ChronicleAI News Network
            </p>
            <p className="text-sm text-[var(--color-ink-muted)] leading-relaxed max-w-md">
              Independent international reporting covering global markets, policy, science, energy, and digital infrastructure.
            </p>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <p className="text-xs font-semibold tracking-wider uppercase text-[var(--color-ink)]">
              Editions
            </p>
            <ul className="space-y-2 text-sm text-[var(--color-ink-muted)]">
              <li>
                <button type="button" onClick={() => onNavigate('/')} className="hover:text-[var(--color-ink)]">
                  Front Page
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/latest')} className="hover:text-[var(--color-ink)]">
                  Latest News
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/explore')} className="hover:text-[var(--color-ink)]">
                  Archive Explorer
                </button>
              </li>
              <li>
                <a href="/api/rss.xml" target="_blank" rel="noreferrer" className="hover:text-[var(--color-ink)]">
                  RSS Feed
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <p className="text-xs font-semibold tracking-wider uppercase text-[var(--color-ink)]">
              Portals
            </p>
            <ul className="space-y-2 text-sm text-[var(--color-ink-muted)]">
              <li>
                <button type="button" onClick={() => onNavigate('/newsroom?section=create')} className="hover:text-[var(--color-ink)]">
                  Journalist Portal
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/newsroom?section=ads_admin')} className="hover:text-[var(--color-ink)]">
                  Admin Console
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/advertise')} className="hover:text-[var(--color-ink)]">
                  Advertiser Portal
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <p className="text-xs font-semibold tracking-wider uppercase text-[var(--color-ink)]">
              Core Beats
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-[var(--color-ink-muted)]">
              {FEATURED_INDUSTRIES.map((industry) => (
                <button
                  key={industry}
                  type="button"
                  onClick={() => onNavigate(`/industry/${slugifyIndustry(industry)}`)}
                  className="text-left hover:text-[var(--color-ink)]"
                >
                  {industry}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[var(--color-ink-muted)]">
          <p>© {new Date().getFullYear()} ChronicleAI News Network. All rights reserved.</p>
          <p>Published edition · Verified public archive</p>
        </div>
      </div>
    </footer>
  );
}
