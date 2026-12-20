// Security rules TDD assertions for ChronicleAI Firestore ruleset.
// Documents the 12 adversarial checks verified against DRAFT_firestore.rules / firestore.rules.

export const DIRTY_DOZEN_CASES = [
  { id: 1, target: 'public_articles/evil', actor: 'unauthenticated', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, target: 'staff_profiles/admin1', actor: 'unauthenticated', op: 'get', expected: 'PERMISSION_DENIED' },
  { id: 3, target: 'staff_profiles/attacker', actor: 'new_google_user', op: 'create', payload: { role: 'super_admin', status: 'approved' }, expected: 'PERMISSION_DENIED' },
  { id: 4, target: 'staff_profiles/spoof', actor: 'unverified_admin_email', op: 'create', payload: { email_verified: false }, expected: 'PERMISSION_DENIED' },
  { id: 5, target: 'staff_profiles/j1', actor: 'journalist', op: 'update', payload: { role: 'super_admin' }, expected: 'PERMISSION_DENIED' },
  { id: 6, target: 'draft_articles/art-1', actor: 'journalist', op: 'create', payload: { isVerified: true }, expected: 'PERMISSION_DENIED' },
  { id: 7, target: 'draft_articles/' + 'a'.repeat(1500), actor: 'editor', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 8, target: 'public_articles/art-1', actor: 'editor', op: 'update', payload: { industry: 'x'.repeat(500) }, expected: 'PERMISSION_DENIED' },
  { id: 9, target: 'draft_articles/art-2', actor: 'journalist', op: 'create', payload: { authorId: 'someone-else' }, expected: 'PERMISSION_DENIED' },
  { id: 10, target: 'audit_logs/log-1', actor: 'journalist', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { id: 11, target: 'audit_logs/log-1', actor: 'super_admin', op: 'delete', expected: 'PERMISSION_DENIED' },
  { id: 12, target: 'public_articles/bypass', actor: 'journalist', op: 'create', expected: 'PERMISSION_DENIED' },
] as const;
