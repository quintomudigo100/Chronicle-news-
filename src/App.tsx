import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import type { PublicArticle, StaffUserPublic } from './types.ts';
import { auth } from './lib/firebase.ts';
import {
  ensureStaffProfile,
  listPublishedArticlesFromFirestore,
} from './lib/firestoreDb.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PublicHeader } from './components/PublicHeader.tsx';
import { PublicFooter } from './components/PublicFooter.tsx';
import { PublicHomePage } from './components/PublicHomePage.tsx';
import { PublicLatestPage } from './components/PublicLatestPage.tsx';
import { PublicExplorerPage } from './components/PublicExplorerPage.tsx';
import { PublicIndustryPage } from './components/PublicIndustryPage.tsx';
import { PublicArticlePage } from './components/PublicArticlePage.tsx';
import { NewsroomAuth } from './components/newsroom/NewsroomAuth.tsx';
import { NewsroomPortal } from './components/newsroom/NewsroomPortal.tsx';
import { AdvertiserPortal } from './components/advertise/AdvertiserPortal.tsx';

function getCurrentRoute(): string {
  return `${window.location.pathname || '/'}${window.location.search || ''}`;
}

function getPathname(route: string): string {
  return route.split('?')[0] || '/';
}

function getQueryParam(route: string, key: string): string | null {
  const qIndex = route.indexOf('?');
  if (qIndex === -1) return null;
  return new URLSearchParams(route.slice(qIndex + 1)).get(key);
}

function ChronicleApp() {
  const [route, setRoute] = useState<string>(getCurrentRoute);
  const [publicArticles, setPublicArticles] = useState<PublicArticle[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);

  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [staffUser, setStaffUser] = useState<StaffUserPublic | null>(null);

  const pathname = getPathname(route);

  useEffect(() => {
    const onPopState = () => setRoute(getCurrentRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Subscribe once to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user || !user.emailVerified) {
        setFbUser(null);
        setStaffUser(null);
        setAuthReady(true);
        return;
      }
      setFbUser(user);
      if (!window.location.pathname.startsWith('/newsroom')) {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Load verified staff profile when entering /newsroom
  useEffect(() => {
    if (!pathname.startsWith('/newsroom')) return;
    if (!fbUser || !fbUser.emailVerified) {
      setStaffUser(null);
      setAuthReady(true);
      return;
    }
    if (staffUser && staffUser.id === fbUser.uid && staffUser.status === 'approved') {
      setAuthReady(true);
      return;
    }
    let active = true;
    ensureStaffProfile(fbUser)
      .then((profile) => {
        if (!active) return;
        setStaffUser(profile.status === 'approved' ? profile : null);
      })
      .catch(() => {
        if (active) setStaffUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [fbUser, pathname, staffUser]);

  const navigate = (path: string) => {
    const current = getCurrentRoute();
    if (current !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    if (pathname.startsWith('/newsroom') || pathname.startsWith('/advertise')) return;
    let active = true;
    setLoadingPublic(true);

    const loadPublic = async () => {
      try {
        const fsArticles = await listPublishedArticlesFromFirestore();
        if (fsArticles.length > 0 && active) {
          setPublicArticles(fsArticles);
          return;
        }
      } catch {
        // Fallback to starter edition when Firestore is not yet seeded
      }
      try {
        const res = await fetch('/api/public/articles?limit=60');
        const data = (await res.json()) as { articles: PublicArticle[] };
        if (active) setPublicArticles(data.articles || []);
      } catch {
        if (active) setPublicArticles([]);
      }
    };

    void loadPublic().finally(() => {
      if (active) setLoadingPublic(false);
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  // Private Journalist & Admin Portal (/newsroom)
  if (pathname.startsWith('/newsroom')) {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-[#F5F2EC] flex items-center justify-center p-6">
          <p className="text-sm text-[var(--color-ink-muted)]">Checking newsroom session…</p>
        </div>
      );
    }
    if (!staffUser) {
      return (
        <NewsroomAuth
          onAuthenticated={(_token, user) => {
            setStaffUser(user);
          }}
          onExitToPublic={() => navigate('/')}
          onOpenAdvertiser={() => navigate('/advertise')}
        />
      );
    }
    return (
      <NewsroomPortal
        user={staffUser}
        initialSection={getQueryParam(route, 'section')}
        onSignOut={() => {
          void signOut(auth);
          setStaffUser(null);
        }}
        onExitToPublic={() => navigate('/')}
      />
    );
  }

  // Dedicated Advertiser Ad Manager Portal (/advertise)
  if (pathname.startsWith('/advertise')) {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-[#F5F2EC] flex items-center justify-center p-6">
          <p className="text-sm text-[var(--color-ink-muted)]">Checking advertiser session…</p>
        </div>
      );
    }
    return (
      <AdvertiserPortal
        fbUser={fbUser}
        onExitToPublic={() => navigate('/')}
      />
    );
  }

  // Public Reader Website
  let pageContent = <PublicHomePage articles={publicArticles} onNavigate={navigate} />;

  if (pathname === '/latest') {
    pageContent = <PublicLatestPage articles={publicArticles} onNavigate={navigate} />;
  } else if (pathname === '/explore') {
    pageContent = <PublicExplorerPage onNavigate={navigate} />;
  } else if (pathname.startsWith('/industry/')) {
    const slug = pathname.replace('/industry/', '').split('/')[0] || 'business';
    pageContent = (
      <PublicIndustryPage
        industrySlug={slug}
        articles={publicArticles}
        onNavigate={navigate}
      />
    );
  } else if (pathname.startsWith('/article/')) {
    const slug = pathname.replace('/article/', '').split('/')[0] || '';
    pageContent = <PublicArticlePage slug={slug} onNavigate={navigate} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-paper)] text-[var(--color-ink)]">
      <PublicHeader currentPath={route} onNavigate={navigate} />
      <main className="flex-1">
        {loadingPublic && route === '/' && publicArticles.length === 0 ? (
          <div className="max-w-[1240px] mx-auto px-5 md:px-8 py-12 space-y-6 animate-pulse">
            <div className="h-96 bg-[var(--color-paper-muted)]" />
            <div className="h-8 w-2/3 bg-[var(--color-paper-muted)]" />
          </div>
        ) : (
          pageContent
        )}
      </main>
      <PublicFooter onNavigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ChronicleApp />
    </ErrorBoundary>
  );
}
