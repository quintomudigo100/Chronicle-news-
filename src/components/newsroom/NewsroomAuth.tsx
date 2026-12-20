import { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import type { StaffUserPublic } from '../../types.ts';
import { auth, googleProvider } from '../../lib/firebase.ts';
import { ensureStaffProfile, writeAuditLogToFirestore } from '../../lib/firestoreDb.ts';

interface NewsroomAuthProps {
  onAuthenticated: (token: string, user: StaffUserPublic) => void;
  onExitToPublic: () => void;
  onOpenAdvertiser?: () => void;
}

export function NewsroomAuth({ onAuthenticated, onExitToPublic, onOpenAdvertiser }: NewsroomAuthProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [pendingNotice, setPendingNotice] = useState('');

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setError('');
    setPendingNotice('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        await signOut(auth);
        setError('Your Google account email must be verified before entering the newsroom.');
        return;
      }
      const profile = await ensureStaffProfile(cred.user);

      if (profile.status !== 'approved') {
        await signOut(auth);
        setPendingNotice(
          profile.status === 'pending'
            ? `Your account (${profile.email}) is registered as pending. A Super Admin must approve it in Team & Access before entering the newsroom.`
            : `Access for ${profile.email} is currently ${profile.status}. Contact a newsroom administrator.`
        );
        return;
      }

      const idToken = await cred.user.getIdToken();
      await writeAuditLogToFirestore({
        actorUid: profile.id,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'login_google_success',
        resource: `staff:${profile.id}`,
        details: 'Verified Google Sign-In completed for private newsroom.',
      });

      onAuthenticated(idToken, profile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in popup was closed before completing authentication.');
      } else {
        setError(msg || 'Unable to sign in with Google.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2EC] flex flex-col">
      <div className="px-6 py-4 flex items-center justify-between border-b border-[var(--color-rule)] bg-[var(--color-paper)]">
        <span className="font-[var(--font-display)] text-xl font-bold text-[var(--color-ink)]">
          ChronicleAI
        </span>
        <button
          type="button"
          onClick={onExitToPublic}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Public edition
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md bg-[var(--color-paper)] border border-[var(--color-rule)] p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[var(--color-crimson)]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Authorized Staff Only</span>
            </div>
            <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
              Journalist Portal Sign In
            </h1>
            <p className="text-sm text-[var(--color-ink-muted)] leading-relaxed">
              Sign in with your verified Google Workspace account to enter the ChronicleAI editorial newsroom. New accounts remain pending until approved by a Super Admin.
            </p>
          </div>

          {error && (
            <div className="p-3 bg-[#FAF1F1] border border-[var(--color-crimson)]/40 text-xs text-[var(--color-crimson)]">
              {error}
            </div>
          )}

          {pendingNotice && (
            <div className="p-3.5 bg-[#FFF9ED] border border-[#C78F29]/40 text-xs text-[#734E0C] leading-relaxed">
              {pendingNotice}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleGoogleSignIn()}
            className="w-full py-3 px-4 bg-[var(--color-ink)] text-[var(--color-paper)] text-sm font-semibold rounded hover:bg-[#2E2925] disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.96 2.34-2.04 3.06v2.54h3.3c1.93-1.78 3.04-4.4 3.04-7.53 0-.66-.06-1.3-.18-1.9z"
              />
              <path
                fill="currentColor"
                d="M12.17 21c2.76 0 5.07-.91 6.76-2.47l-3.3-2.54c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.79-5.72-4.21H3.04v2.62A9.99 9.99 0 0 0 12.17 21z"
              />
              <path
                fill="currentColor"
                d="M6.45 12.76a5.98 5.98 0 0 1 0-3.8V6.34H3.04a10 10 0 0 0 0 9.04l3.41-2.62z"
              />
              <path
                fill="currentColor"
                d="M12.17 5.03c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.24 1.99 14.93 1 12.17 1A9.99 9.99 0 0 0 3.04 6.34l3.41 2.62c.81-2.42 3.06-4.21 5.72-4.21z"
              />
            </svg>
            {submitting ? 'Verifying account…' : 'Continue with Google'}
          </button>

          <p className="text-xs text-[var(--color-ink-muted)] leading-relaxed">
            Access is governed by role-based Firestore security rules. Public readers never need to sign in to read published news.
          </p>

          {onOpenAdvertiser && (
            <div className="pt-3 border-t border-[var(--color-rule)] flex items-center justify-between text-xs text-[var(--color-ink-muted)]">
              <span>Looking to run ads instead?</span>
              <button
                type="button"
                onClick={onOpenAdvertiser}
                className="font-semibold text-[var(--color-lapis)] hover:underline"
              >
                Open Advertiser Portal
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
