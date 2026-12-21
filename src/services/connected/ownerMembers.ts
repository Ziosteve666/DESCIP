import type { BrowserAuthRuntime } from '../auth/browserAuthRuntime';
import type { AuthScope } from '../auth/sessionController';
import type { MembershipStatus, UserAccount } from '../../types/domain';

/**
 * Owner membership queue (server RPC returns only user id + status; no email or
 * name is exposed to the browser). Rows are shown as anonymous member cards.
 */
export function memberShell(userId: string, status: MembershipStatus): UserAccount {
  return {
    id: userId,
    name: `Anggota ${userId.slice(0, 8)}`,
    email: '',
    passwordHash: '',
    role: 'member',
    status,
    avatarId: 'av_herb',
    bio: '',
    location: '',
    joinedAt: '',
    followersCount: 0,
    followingIds: [],
    privacy: { showProfileInCommunity: false, allowFollowers: false },
    notifications: { communityReplies: false, mealReminders: false, ownerAnnouncements: false },
    preferences: { language: 'id', theme: 'light', unitSystem: 'metric' },
  };
}

const STATUSES = new Set(['pending', 'approved', 'rejected', 'suspended']);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

/** Directory row (Owner-only RPC, available once its migration is approved) → member card. */
export function directoryRowToMember(row: unknown): UserAccount | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (typeof r.user_id !== 'string' || !UUID.test(r.user_id) || typeof r.status !== 'string' || !STATUSES.has(r.status)) return null;
  const shell = memberShell(r.user_id, r.status as MembershipStatus);
  const email = typeof r.email === 'string' ? r.email.slice(0, 320) : '';
  const name = typeof r.display_name === 'string' && r.display_name.trim() ? r.display_name.slice(0, 120) : email.split('@')[0] || shell.name;
  return { ...shell, email, name, joinedAt: typeof r.joined_at === 'string' ? r.joined_at : '' };
}

export async function loadOwnerMembers(
  runtime: Pick<BrowserAuthRuntime, 'ownerMembership'> & Partial<Pick<BrowserAuthRuntime, 'ownerMemberDirectory'>>,
  scope: AuthScope,
  signal: AbortSignal,
): Promise<UserAccount[] | null> {
  const out: UserAccount[] = [];
  try {
    const directory = runtime.ownerMemberDirectory ? await runtime.ownerMemberDirectory(signal) : null;
    if (directory) return directory.map(directoryRowToMember).filter((m): m is UserAccount => m !== null);
  } catch {
    // fall back to the deployed id + status queue
  }
  try {
    for (const status of ['pending', 'approved'] as const) {
      let after: string | null = null;
      for (let i = 0; i < 40; i++) {
        const page = await runtime.ownerMembership.readPage(scope, status, after, signal);
        out.push(...page.rows.map((r) => memberShell(r.userId, r.status)));
        after = page.nextCursor;
        if (!after) break;
      }
    }
    return out;
  } catch {
    return null;
  }
}

export type MemberTransitionResult = 'ok' | 'not-allowed' | 'conflict' | 'failed';

/** Only the transitions the server RPC allows; the server re-checks Owner, target and expected status. */
export async function setMemberStatus(
  runtime: Pick<BrowserAuthRuntime, 'ownerMembershipStatus' | 'controller'>,
  scope: AuthScope,
  userId: string,
  from: MembershipStatus,
  to: MembershipStatus,
): Promise<MemberTransitionResult> {
  // QA07-R01: the server also allows reactivation (suspended/rejected -> approved).
  const allowed = (from === 'pending' && (to === 'approved' || to === 'rejected')) || (from === 'approved' && to === 'suspended') ||
    ((from === 'suspended' || from === 'rejected') && to === 'approved');
  if (!allowed || userId === scope.uid) return 'not-allowed';
  if (!runtime.controller.isCurrent(scope)) return 'failed';
  try {
    const res = await runtime.ownerMembershipStatus.setStatus(userId, from as 'pending' | 'approved' | 'suspended' | 'rejected', to as 'approved' | 'rejected' | 'suspended', new AbortController().signal);
    if (res.error) {
      const code = (res.error as { code?: string }).code;
      return code === '40001' ? 'conflict' : code === '22023' || code === '42501' ? 'not-allowed' : 'failed';
    }
    const rows = Array.isArray(res.data) ? res.data : [];
    return rows.some((r) => r && (r as { user_id?: string; status?: string }).user_id === userId && (r as { status?: string }).status === to) ? 'ok' : 'failed';
  } catch {
    return 'failed';
  }
}
