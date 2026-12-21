import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthSessionController } from '../src/services/auth/sessionController.ts';
import { createOwnerMembershipQueue } from '../src/services/auth/ownerMembershipQueue.ts';

const uid = number => `00000000-0000-4000-8000-${number.toString(16).padStart(12, '0')}`;
const ownerId = uid(900);
const memberId = uid(901);
const signal = () => new AbortController().signal;
const row = (n, status = 'pending') => ({ user_id: uid(n), status });

async function setup({ role = 'owner', state = 'approved', signedOut = false } = {}) {
  let profile = signedOut ? null : { uid: ownerId, role, status: state };
  const auth = createAuthSessionController({
    subscribe() { return () => {}; },
    async verifyIdentity() { return profile ? { uid: profile.uid } : null; },
    async readOwnProfile() { return profile; },
    async signOut() {},
  });
  await auth.start();

  const calls = [];
  let answer = { data: [], error: null };
  const queue = createOwnerMembershipQueue({
    schema(name) {
      return {
        rpc(method, args) {
          return {
            abortSignal(requestSignal) {
              calls.push({ name, method, args, signal: requestSignal });
              return typeof answer === 'function' ? answer() : Promise.resolve(answer);
            },
          };
        },
      };
    },
  }, auth);
  return {
    auth, queue, calls, scope: auth.getSnapshot().scope,
    setAnswer(next) { answer = next; },
    async switchTo(next) { profile = next; await auth.refresh(); },
  };
}

test('only the current verified approved Owner scope can call the queue', async () => {
  for (const options of [{ role: 'member' }, { state: 'pending' }, { signedOut: true }]) {
    const h = await setup(options);
    const forged = { uid: ownerId, role: 'owner', epoch: 1 };
    await assert.rejects(h.queue.readPage(h.scope ?? forged, 'pending', null, signal()), { code: 'not-allowed' });
    assert.equal(h.calls.length, 0);
  }
  const h = await setup();
  await assert.rejects(h.queue.readPage({ ...h.scope }, 'pending', null, signal()), { code: 'not-allowed' });
  assert.equal(h.calls.length, 0);
});

test('the queue uses the exact read-only RPC, current filter, cursor, and abort signal', async () => {
  const h = await setup();
  h.setAnswer({ data: [row(4, 'approved')], error: null });
  const s = signal();
  assert.deepEqual(await h.queue.readPage(h.scope, 'approved', uid(3), s), {
    rows: [{ userId: uid(4), status: 'approved' }], nextCursor: null,
  });
  assert.deepEqual(h.calls, [{
    name: 'public', method: 'owner_membership_queue', args: {
      p_queue_status: 'approved', p_page_size: 26, p_after_user_id: uid(3),
    }, signal: s,
  }]);
  assert.deepEqual(Object.keys(h.queue), ['readPage']);
});

test('the lookahead row is not displayed or skipped during pagination', async () => {
  const h = await setup();
  h.setAnswer({ data: Array.from({ length: 26 }, (_, i) => row(i + 1)), error: null });
  const first = await h.queue.readPage(h.scope, 'pending', null, signal());
  assert.equal(first.rows.length, 25);
  assert.equal(first.rows.at(-1).userId, uid(25));
  assert.equal(first.nextCursor, uid(25));
  h.setAnswer({ data: [row(26)], error: null });
  assert.deepEqual(await h.queue.readPage(h.scope, 'pending', first.nextCursor, signal()), {
    rows: [{ userId: uid(26), status: 'pending' }], nextCursor: null,
  });
  assert.equal(h.calls[1].args.p_after_user_id, uid(25));
});

test('malformed filters or cursors do not start any RPC', async () => {
  const h = await setup();
  for (const [status, cursor] of [['suspended', null], ['pending', 'bad-cursor'], ['approved', undefined]]) {
    await assert.rejects(h.queue.readPage(h.scope, status, cursor, signal()), { code: 'invalid-request' });
  }
  assert.equal(h.calls.length, 0);
});

test('raw backend errors and non-schema fields are never shown', async () => {
  const h = await setup();
  for (const response of [
    { error: { code: '42501', message: 'sensitive fixture' }, data: null },
    { error: { code: 'PGRST301', message: 'sensitive fixture' }, status: 401 },
    { error: { message: 'sensitive fixture' }, status: 403, data: [row(1)] },
  ]) {
    h.setAnswer(response);
    await assert.rejects(h.queue.readPage(h.scope, 'pending', null, signal()), { code: 'not-allowed', message: 'not-allowed' });
  }
  for (const response of [
    { error: { code: 'PGRST202', message: 'sensitive fixture' }, status: 404 },
    { error: null, data: [{ ...row(1), email: 'private-fixture.invalid' }] },
    { error: null, data: [{ ...row(1), status: 'approved' }] },
    { error: null, data: [{ ...row(1), user_id: ownerId }] },
    { error: null, data: [row(2), row(1)] },
    { error: null, data: [row(1), row(1)] },
    { error: null, data: [{ user_id: 'not-uuid', status: 'pending' }] },
    { error: null, data: Array.from({ length: 27 }, (_, i) => row(i + 2)) },
    { error: null, data: null },
    () => { throw new Error('sensitive fixture'); },
  ]) {
    h.setAnswer(response);
    await assert.rejects(h.queue.readPage(h.scope, 'pending', null, signal()), { code: 'unavailable', message: 'unavailable' });
  }
  h.setAnswer({ error: null, data: [row(1)] });
  await assert.rejects(h.queue.readPage(h.scope, 'pending', uid(1), signal()), { code: 'unavailable' });
});

test('late data from an old Owner scope is unreachable after a member/account switch', async () => {
  const h = await setup();
  let finish;
  h.setAnswer(() => new Promise(resolve => { finish = resolve; }));
  const read = h.queue.readPage(h.scope, 'pending', null, signal());
  await h.switchTo({ uid: memberId, role: 'member', status: 'approved' });
  finish({ data: [row(1)], error: null });
  await assert.rejects(read, { code: 'not-allowed' });
  await assert.rejects(h.queue.readPage(h.scope, 'pending', null, signal()), { code: 'not-allowed' });
  assert.equal(h.calls.length, 1);
});

test('aborts prevent a new request and discard a late response', async () => {
  const h = await setup();
  const first = new AbortController();
  first.abort('sensitive fixture');
  await assert.rejects(h.queue.readPage(h.scope, 'pending', null, first.signal), { code: 'aborted', message: 'aborted' });
  assert.equal(h.calls.length, 0);
  let finish;
  h.setAnswer(() => new Promise(resolve => { finish = resolve; }));
  const second = new AbortController();
  const read = h.queue.readPage(h.scope, 'pending', null, second.signal);
  second.abort('sensitive fixture');
  finish({ data: [row(1)], error: null });
  await assert.rejects(read, { code: 'aborted', message: 'aborted' });
});
