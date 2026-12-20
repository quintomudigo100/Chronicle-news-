import { Search, Menu, X, ChevronDown, PenSquare, ShieldCheck, Megaphone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface PublicHeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

const NAV_LINKS = [
  { label: 'Latest', path: '/latest' },
  { label: 'Explore', path: '/explore' },
  { label: 'Markets', path: '/industry/finance' },
  { label: 'Technology', path: '/industry/technology' },
  { label: 'Science', path: '/industry/science' },
];

const PORTAL_LINKS = [
  {
    label: 'Journalist Portal',
    description: 'Write, run AI pipeline & manage article ads',
    path: '/newsroom?section=create',
    icon: PenSquare,
  },
  {
    label: 'Admin Console',
    description: 'Team approvals, revenue rules & payouts',
    path: '/newsroom?section=ads_admin',
    icon: ShieldCheck,
  },
  {
    label: 'Advertiser Portal',
    description: 'Create campaigns & manage FloatLink wallet',
    path: '/advertise',
    icon: Megaphone,
  },
];

export function PublicHeader({ currentPath, onNavigate }: PublicHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [portalsOpen, setPortalsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPortalsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPortalsOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleLink = (path: string) => {
    setMobileOpen(false);
    setPortalsOpen(false);
    onNavigate(path);
  };

  return (
    <header className="sticky top-0 z-30 bg-[var(--color-paper)]/95 backdrop-blur-sm border-b border-[var(--color-rule)]">
      <div className="max-w-[1240px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleLink('/');
          }}
          className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-[var(--color-ink)] whitespace-nowrap shrink-0"
        >
          ChronicleAI
        </a>

        {/* Zone 2: 5 single-line text navigation links */}
        <nav
          aria-label="Primary sections"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--color-ink-muted)]"
        >
          {NAV_LINKS.map((item) => {
            const active = currentPath.split('?')[0] === item.path;
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleLink(item.path);
                }}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[var(--color-ink)] ${
                  active
                    ? 'text-[var(--color-ink)] underline underline-offset-8 decoration-[var(--color-crimson)] decoration-2'
                    : ''
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Portals menu + Search Archive */}
        <div className="flex items-center gap-2 shrink-0">
          <div ref={menuRef} className="relative hidden md:block">
            <button
              type="button"
              aria-expanded={portalsOpen}
              aria-haspopup="menu"
              onClick={() => setPortalsOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--color-ink)] border border-[var(--color-rule)] bg-white rounded-md hover:border-[var(--color-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              Portals
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${portalsOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {portalsOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-72 bg-white border border-[var(--color-rule)] shadow-lg rounded-md py-1.5 z-40"
              >
                {PORTAL_LINKS.map((portal) => {
                  const Icon = portal.icon;
                  return (
                    <a
                      key={portal.path}
                      role="menuitem"
                      href={portal.path}
                      onClick={(e) => {
                        e.preventDefault();
                        handleLink(portal.path);
                      }}
                      className="flex items-start gap-3 px-4 py-2.5 hover:bg-[var(--color-paper)] transition-colors"
                    >
                      <Icon className="w-4 h-4 mt-0.5 text-[var(--color-crimson)] shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--color-ink)]">{portal.label}</p>
                        <p className="text-[11px] text-[var(--color-ink-muted)] mt-0.5">{portal.description}</p>
                      </div>
                    </a>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleLink('/explore')}
            className="hidden md:inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--color-paper)] bg-[var(--color-ink)] rounded-md hover:bg-[#2F2A26] transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            Search Archive
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2.5 text-[var(--color-ink)] rounded-md hover:bg-[var(--color-paper-muted)]"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[var(--color-rule)] bg-[var(--color-paper)] px-5 py-4 space-y-2">
          {NAV_LINKS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => handleLink(item.path)}
              className={`block w-full text-left py-2.5 text-base font-medium border-b border-[var(--color-rule)]/60 ${
                currentPath.split('?')[0] === item.path ? 'text-[var(--color-crimson)]' : 'text-[var(--color-ink)]'
              }`}
            >
              {item.label}
            </button>
          ))}

          <div className="pt-3 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
              Portals
            </p>
            {PORTAL_LINKS.map((portal) => {
              const Icon = portal.icon;
              return (
                <button
                  key={portal.path}
                  type="button"
                  onClick={() => handleLink(portal.path)}
                  className="w-full flex items-center gap-2.5 py-2 text-left text-sm font-medium text-[var(--color-ink)] hover:text-[var(--color-crimson)]"
                >
                  <Icon className="w-4 h-4 text-[var(--color-crimson)] shrink-0" aria-hidden="true" />
                  <span>{portal.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => handleLink('/explore')}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-[var(--color-paper)] bg-[var(--color-ink)] rounded-md"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            Search Archive
          </button>
        </div>
      )}
    </header>
  );
}
