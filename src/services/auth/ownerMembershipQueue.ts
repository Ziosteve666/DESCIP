import type { AuthScope, AuthSessionController } from './sessionController';

export type OwnerQueueStatus = 'pending' | 'approved';

export interface OwnerQueueRow {
  readonly userId: string;
  readonly status: OwnerQueueStatus;
}

export interface OwnerQueuePage {
  readonly rows: readonly OwnerQueueRow[];
  readonly nextCursor: string | null;
}

interface QueueRpcArgs {
  p_queue_status: OwnerQueueStatus;
  p_page_size: number;
  p_after_user_id: string | null;
}

export interface OwnerMembershipQueuePort {
  schema(schema: 'public'): {
    rpc(name: 'owner_membership_queue', args: QueueRpcArgs): {
      abortSignal(signal: AbortSignal): PromiseLike<unknown>;
    };
  };
}

type QueueFailure = 'aborted' | 'not-allowed' | 'invalid-request' | 'unavailable';

export class OwnerMembershipQueueError extends Error {
  readonly code: QueueFailure;

  constructor(code: QueueFailure) {
    super(code);
    this.name = 'OwnerMembershipQueueError';
    this.code = code;
  }
}

export interface OwnerMembershipQueue {
  readPage(scope: AuthScope, status: OwnerQueueStatus, after: string | null, signal: AbortSignal): Promise<OwnerQueuePage>;
}

const pageSize = 25;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && uuid.test(value);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Bind a narrow queue to the controller that verified its Owner session.
 * Client checks protect view/cache state, not the database; every request
 * still goes through the server's current approved-Owner RPC check.
 */
export function createOwnerMembershipQueue(
  client: OwnerMembershipQueuePort,
  auth: Pick<AuthSessionController, 'isCurrent'>,
): OwnerMembershipQueue {
  function assertScope(scope: AuthScope, signal: AbortSignal): void {
    if (signal.aborted) throw new OwnerMembershipQueueError('aborted');
    if (scope?.role !== 'owner' || !auth.isCurrent(scope)) throw new OwnerMembershipQueueError('not-allowed');
  }

  return {
    async readPage(scope, status, after, signal) {
      assertScope(scope, signal);
      if ((status !== 'pending' && status !== 'approved') || (after !== null && !isUuid(after))) {
        throw new OwnerMembershipQueueError('invalid-request');
      }

      let reply: unknown;
      try {
        reply = await client.schema('public').rpc('owner_membership_queue', {
          p_queue_status: status,
          p_page_size: pageSize + 1,
          p_after_user_id: after,
        }).abortSignal(signal);
      } catch {
        assertScope(scope, signal);
        throw new OwnerMembershipQueueError('unavailable');
      }

      assertScope(scope, signal);
      if (!record(reply)) throw new OwnerMembershipQueueError('unavailable');
      if (reply.status === 401 || reply.status === 403 ||
          (record(reply.error) && reply.error.code === '42501')) {
        throw new OwnerMembershipQueueError('not-allowed');
      }
      if (reply.error !== null || !Array.isArray(reply.data) || reply.data.length > pageSize + 1) {
        throw new OwnerMembershipQueueError('unavailable');
      }

      const rows: OwnerQueueRow[] = [];
      let previous = after;
      for (const candidate of reply.data) {
        if (!record(candidate) || Object.keys(candidate).length !== 2 || !Object.hasOwn(candidate, 'user_id') ||
            !Object.hasOwn(candidate, 'status') || candidate.status !== status ||
            !isUuid(candidate.user_id) || candidate.user_id === scope.uid ||
            (previous !== null && candidate.user_id <= previous)) {
          throw new OwnerMembershipQueueError('unavailable');
        }
        rows.push({ userId: candidate.user_id, status });
        previous = candidate.user_id;
      }
      return {
        rows: rows.slice(0, pageSize),
        nextCursor: rows.length > pageSize ? rows[pageSize - 1].userId : null,
      };
    },
  };
}
