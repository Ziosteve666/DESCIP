import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthSessionController } from '../src/services/auth/sessionController.ts';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const row = (uid, role = 'member', status = 'approved') => ({ uid, role, status });

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function harness({ initial = null, profiles = {}, signOut = async () => {} } = {}) {
  let identity = initial;
  let listener;
  let identities = 0;
  const requests = [];
  const service = {
    subscribe(callback) {
      listener = callback;
      return () => { listener = undefined; };
    },
    async verifyIdentity(signal) {
      identities++;
      return typeof identity === 'function' ? identity(signal) : identity;
    },
    async readOwnProfile(signal) {
      requests.push(signal);
      const profile = profiles[identity?.uid ?? ''];
      return typeof profile === 'function' ? profile(signal) : profile;
    },
    signOut,
  };
  const controller = createAuthSessionController(service);
  return {
    controller,
    requests,
    identityCalls: () => identities,
    setIdentity: value => { identity = value; },
    setProfile: (uid, profile) => { profiles[uid] = profile; },
    emit: event => listener?.(event),
  };
}

test('an empty verified session never reads a private profile', async () => {
  const { controller, requests } = harness();
  assert.equal(controller.getSnapshot().kind, 'checking');
  await controller.start();
  assert.equal(controller.getSnapshot().kind, 'signed-out');
  assert.equal(requests.length, 0);
});

test('only approved server profiles establish an account scope', async () => {
  for (const status of ['approved', 'pending', 'rejected', 'suspended']) {
    const { controller } = harness({ initial: { uid: A }, profiles: { [A]: row(A, 'owner', status) } });
    await controller.start();
    const snapshot = controller.getSnapshot();
    if (status === 'approved') {
      assert.equal(snapshot.kind, 'approved');
      assert.equal(snapshot.scope.uid, A);
      assert.equal(snapshot.scope.role, 'owner');
      assert.ok(controller.isCurrent(snapshot.scope));
    } else {
      assert.equal(snapshot.kind, 'blocked');
      assert.equal(snapshot.status, status);
      assert.equal('scope' in snapshot, false);
    }
  }
});

test('owner metadata on identity is ignored when the server profile is a member', async () => {
  const { controller } = harness({
    initial: { uid: A, role: 'owner', user_metadata: { role: 'owner' } },
    profiles: { [A]: { ...row(A), privateFixture: 'do-not-project' } },
  });
  await controller.start();
  const { scope } = controller.getSnapshot();
  assert.equal(scope.role, 'member');
  assert.equal('privateFixture' in scope, false);
});

test('a missing, mismatched, malformed or unknown-role/status profile fails closed', async () => {
  for (const profile of [null, row(B, 'owner'), row(A, 'OWNER'), row(A, 'member', 'active'), { role: 'owner' }, []]) {
    const { controller } = harness({ initial: { uid: A }, profiles: { [A]: profile } });
    await controller.start();
    assert.equal(controller.getSnapshot().kind, 'unavailable');
    assert.equal(controller.getSnapshot().reason, 'profile');
    assert.equal('scope' in controller.getSnapshot(), false);
  }
});

test('a malformed or failed identity never proceeds to profile lookup', async () => {
  for (const identity of [{ uid: ' ' }, {}, () => Promise.reject(new Error('private details'))]) {
    const { controller, requests } = harness({ initial: identity });
    await controller.start();
    const snapshot = controller.getSnapshot();
    assert.equal(snapshot.kind, 'unavailable');
    assert.equal(snapshot.reason, 'identity');
    assert.equal(requests.length, 0);
    assert.equal(JSON.stringify(snapshot).includes('private details'), false);
  }
});

test('account switch aborts an old profile read and late owner A cannot overwrite member B', async () => {
  const oldProfile = deferred();
  const h = harness({ initial: { uid: A }, profiles: { [A]: () => oldProfile.promise, [B]: row(B) } });
  const starting = h.controller.start();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.requests.length, 1);
  h.setIdentity({ uid: B });
  h.emit('session-changed');
  assert.equal(h.controller.getSnapshot().kind, 'checking');
  assert.equal(h.requests[0].aborted, true);
  await h.controller.refresh();
  const current = h.controller.getSnapshot();
  assert.equal(current.scope.uid, B);
  assert.equal(current.scope.role, 'member');
  oldProfile.resolve(row(A, 'owner'));
  await starting;
  assert.equal(h.controller.getSnapshot(), current);
});

test('stale identity completion cannot trigger a private profile lookup', async () => {
  const oldIdentity = deferred();
  const h = harness({ initial: () => oldIdentity.promise, profiles: { [B]: row(B) } });
  const starting = h.controller.start();
  h.setIdentity({ uid: B });
  await h.controller.refresh();
  const current = h.controller.getSnapshot();
  oldIdentity.resolve({ uid: A });
  await starting;
  assert.equal(h.requests.length, 1);
  assert.equal(h.controller.getSnapshot(), current);
});

test('sign-out clears approved scope before the provider settles', async () => {
  const provider = deferred();
  const h = harness({ initial: { uid: A }, profiles: { [A]: row(A, 'owner') }, signOut: () => provider.promise });
  await h.controller.start();
  const oldScope = h.controller.getSnapshot().scope;
  const logout = h.controller.signOut();
  assert.equal(h.controller.getSnapshot().kind, 'signed-out');
  assert.equal(h.controller.isCurrent(oldScope), false);
  const calls = h.identityCalls();
  h.emit('session-changed');
  await h.controller.refresh();
  assert.equal(h.identityCalls(), calls);
  provider.resolve();
  await logout;
  assert.equal(h.controller.getSnapshot().kind, 'signed-out');
});

test('sign-out failure does not silently restore the old account and can be retried', async () => {
  let attempts = 0;
  const h = harness({ initial: { uid: A }, profiles: { [A]: row(A) }, signOut: async () => {
    if (++attempts === 1) throw new Error('private provider information');
  } });
  await h.controller.start();
  await h.controller.signOut();
  const locked = h.controller.getSnapshot();
  assert.equal(locked.kind, 'unavailable');
  assert.equal(locked.reason, 'sign-out');
  assert.equal(JSON.stringify(locked).includes('private provider information'), false);
  const calls = h.identityCalls();
  h.emit('session-changed');
  await h.controller.refresh();
  assert.equal(h.identityCalls(), calls);
  await h.controller.signOut();
  assert.equal(h.controller.getSnapshot().kind, 'signed-out');
});

test('same-UID reauthentication cannot reuse older owner scope or a stale profile', async () => {
  const stale = deferred();
  const h = harness({ initial: { uid: A }, profiles: { [A]: row(A, 'owner') } });
  await h.controller.start();
  const owner = h.controller.getSnapshot().scope;
  h.setProfile(A, () => stale.promise);
  const pending = h.controller.refresh();
  await Promise.resolve();
  await Promise.resolve();
  h.emit('signed-out');
  assert.equal(h.controller.getSnapshot().kind, 'signed-out');
  h.setProfile(A, row(A));
  await h.controller.refresh();
  const member = h.controller.getSnapshot().scope;
  assert.equal(member.uid, owner.uid);
  assert.equal(member.role, 'member');
  assert.notEqual(member.epoch, owner.epoch);
  assert.ok(!h.controller.isCurrent(owner));
  stale.resolve(row(A, 'owner'));
  await pending;
  assert.equal(h.controller.getSnapshot().scope, member);
});

test('recovery events never unlock the normal workspace before a fresh sign-in', async () => {
  const h = harness({ initial: { uid: A }, profiles: { [A]: row(A, 'owner') } });
  await h.controller.start();
  h.emit('password-recovery');
  assert.equal(h.controller.getSnapshot().kind, 'recovery');
  h.emit('session-changed');
  await h.controller.refresh();
  assert.equal(h.controller.getSnapshot().kind, 'recovery');
  h.emit('signed-out');
  await h.controller.refresh();
  assert.equal(h.controller.getSnapshot().kind, 'approved');
});

test('stop invalidates work after unmount and allows a clean restart', async () => {
  const stale = deferred();
  const h = harness({ initial: () => stale.promise, profiles: { [B]: row(B) } });
  const observed = [];
  const exclude = h.controller.subscribe(() => observed.push(h.controller.getSnapshot().kind));
  const starting = h.controller.start();
  h.controller.stop();
  h.setIdentity({ uid: B });
  await h.controller.start();
  const current = h.controller.getSnapshot();
  stale.resolve({ uid: A });
  await starting;
  assert.equal(current.scope.uid, B);
  assert.equal(h.controller.getSnapshot(), current);
  assert.ok(observed.includes('approved'));
  exclude();
});

test('start waits for a synchronous initial auth notification to be verified', async () => {
  const reads = [];
  const controller = createAuthSessionController({
    subscribe(notify) {
      notify('session-changed');
      return () => {};
    },
    async verifyIdentity() { reads.push('identity'); return { uid: A }; },
    async readOwnProfile() { reads.push('profile'); return row(A); },
    async signOut() {},
  });
  await controller.start();
  assert.equal(controller.getSnapshot().kind, 'approved');
  assert.deepEqual(reads, ['identity', 'profile']);
});

test('a subsequent signed-out event cancels a queued session-change verification', async () => {
  const h = harness({ initial: { uid: A }, profiles: { [A]: row(A) } });
  await h.controller.start();
  const count = h.identityCalls();
  const transitions = [];
  const unsubscribe = h.controller.subscribe(() => {
    const { kind } = h.controller.getSnapshot();
    transitions.push(kind);
    if (kind === 'checking') h.emit('signed-out');
  });
  h.emit('session-changed');
  assert.equal(h.controller.getSnapshot().kind, 'signed-out');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.identityCalls(), count);
  assert.deepEqual(transitions, ['checking', 'signed-out']);
  unsubscribe();
});
