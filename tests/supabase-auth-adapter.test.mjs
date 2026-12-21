import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthSessionController } from '../src/services/auth/sessionController.ts';
import { createSupabaseAuthAdapter } from '../src/services/auth/supabaseAuthAdapter.ts';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const safeProfile = (id = A) => ({ id, role: 'member', status: 'approved' });
const ok = data => ({ data, error: null });
const missing = { data: { user: null }, error: { name: 'AuthSessionMissingError', __isAuthError: true } };
const forSignal = () => new AbortController().signal;

function setup() {
  const calls = [];
  let callback;
  let inCallback = false;
  const replies = {
    identity: ok({ user: { id: A, is_anonymous: false, user_metadata: { role: 'owner' } } }),
    profile: ok(safeProfile()),
    logout: { error: null },
    login: ok({ user: { id: A }, session: { user: { id: A }, access_token: 'fixture-only' } }),
    reset: ok({}),
  };
  const reply = async key => typeof replies[key] === 'function' ? replies[key]() : replies[key];
  const client = {
    auth: {
      onAuthStateChange(notify) {
        callback = notify;
        return { data: { subscription: { unsubscribe: () => { callback = undefined; } } } };
      },
      getSession() { throw Error('must not rely on a cached session'); },
      getUser() { calls.push(['getUser', inCallback]); return reply('identity'); },
      signOut(input) { calls.push(['signOut', input]); return reply('logout'); },
      signInWithPassword(input) { calls.push(['signIn', input]); return reply('login'); },
      resetPasswordForEmail(...input) { calls.push(['reset', ...input]); return reply('reset'); },
    },
    schema(schema) {
      calls.push(['schema', schema, inCallback]);
      return {
        from(table) {
          calls.push(['from', table]);
          return {
            select(columns) {
              calls.push(['select', columns]);
              return {
                abortSignal(signal) {
                  calls.push(['signal', signal]);
                  return { maybeSingle: () => { calls.push(['maybeSingle']); return reply('profile'); } };
                },
              };
            },
          };
        },
      };
    },
  };
  const adapter = createSupabaseAuthAdapter(client);
  return {
    client, adapter, calls, replies,
    emit(event, session = { user: { id: B, user_metadata: { role: 'owner' } } }) {
      inCallback = true;
      try { return callback?.(event, session); } finally { inCallback = false; }
    },
  };
}

test('uses server getUser and returns only the verified UID', async () => {
  const h = setup();
  assert.deepEqual(await h.adapter.verifyIdentity(forSignal()), { uid: A });
  assert.deepEqual(h.calls, [['getUser', false]]);
  h.replies.identity = missing;
  assert.equal(await h.adapter.verifyIdentity(forSignal()), null);
});

test('rejects other identity errors, ambiguous empty responses, anonymous and malformed users', async () => {
  const h = setup();
  for (const value of [
    { data: { user: null }, error: { name: 'AuthSessionMissingError' } },
    { data: { user: null }, error: { code: 'session_not_found' } },
    { data: { user: { id: A } }, error: missing.error },
    { data: { user: { id: A } } },
    ok({ user: null }),
    ok({ user: { id: A, is_anonymous: true } }),
    ok({ user: { id: A, is_anonymous: 'false' } }),
    ok({ user: { id: 'legacy-owner' } }),
    () => { throw Error('provider detail should not escape'); },
  ]) {
    h.replies.identity = value;
    await assert.rejects(h.adapter.verifyIdentity(forSignal()), { name: 'DescipSupabaseAuthError', code: 'identity-unavailable' });
  }
});

test('uses only the granted public.profiles projection, RLS, and an abortable single-row read', async () => {
  const h = setup();
  const signal = forSignal();
  h.replies.profile = ok({ ...safeProfile(), email: 'ignored.invalid', extra: 'ignored' });
  assert.deepEqual(await h.adapter.readOwnProfile(signal), { uid: A, role: 'member', status: 'approved' });
  assert.deepEqual(h.calls, [
    ['schema', 'public', false], ['from', 'profiles'], ['select', 'id,role,status'], ['signal', signal], ['maybeSingle'],
  ]);
});

test('missing profile is not approved; malformed rows and PostgREST errors are rejected', async () => {
  const h = setup();
  h.replies.profile = ok(null);
  assert.equal(await h.adapter.readOwnProfile(forSignal()), null);
  for (const value of [
    ok([safeProfile()]), ok({ ...safeProfile(), status: 'active' }), ok({ ...safeProfile(), role: 'admin' }),
    ok({ ...safeProfile(), id: 'not-uuid' }), { data: safeProfile() },
    { data: safeProfile(), error: { message: 'internal fixture' } },
    () => { throw Error('provider detail should not escape'); },
  ]) {
    h.replies.profile = value;
    await assert.rejects(h.adapter.readOwnProfile(forSignal()), { name: 'DescipSupabaseAuthError', code: 'profile-unavailable' });
  }
});

test('controller rejects a server-authenticated session whose current profile UID differs', async () => {
  const h = setup();
  h.replies.profile = ok({ id: B, role: 'owner', status: 'approved' });
  const session = createAuthSessionController(h.adapter);
  await session.start();
  assert.deepEqual(session.getSnapshot(), { kind: 'unavailable', reason: 'profile' });
});

test('auth event callback forwards only normalized events and unsubscribes cleanly', () => {
  const h = setup();
  const events = [];
  const unsubscribe = h.adapter.subscribe(event => events.push(event));
  h.emit('INITIAL_SESSION');
  h.emit('SIGNED_IN');
  h.emit('TOKEN_REFRESHED');
  h.emit('USER_UPDATED');
  h.emit('MFA_CHALLENGE_VERIFIED');
  h.emit('PASSWORD_RECOVERY');
  h.emit('UNRECOGNIZED');
  h.emit('SIGNED_OUT'); // ignored during recovery until a successful local sign-out
  // SIGNED_IN with the same user and token, and TOKEN_REFRESHED for the same user, are a persisted
  // session re-announcing itself: not forwarded, so the workspace does not reset on tab focus.
  assert.deepEqual(events, [
    'session-changed', 'session-changed', 'session-changed',
    'password-recovery',
  ]);
  assert.equal(h.calls.length, 0);
  unsubscribe();
  h.emit('SIGNED_IN');
  assert.equal(events.length, 4);
});

test('a different user or a new access token on SIGNED_IN is still forwarded', () => {
  const h = setup();
  const events = [];
  h.adapter.subscribe(event => events.push(event));
  h.emit('INITIAL_SESSION', { access_token: 't1', user: { id: 'user-a' } });
  h.emit('SIGNED_IN', { access_token: 't1', user: { id: 'user-a' } });
  h.emit('TOKEN_REFRESHED', { access_token: 't2', user: { id: 'user-a' } });
  h.emit('SIGNED_IN', { access_token: 't3', user: { id: 'user-a' } });
  h.emit('SIGNED_IN', { access_token: 't4', user: { id: 'user-b' } });
  h.emit('SIGNED_OUT', null);
  h.emit('SIGNED_IN', { access_token: 't4', user: { id: 'user-b' } });
  assert.deepEqual(events, ['session-changed', 'session-changed', 'session-changed', 'signed-out', 'session-changed']);
});

test('controller verifies both identity and profile outside the provider event stack', async () => {
  const h = setup();
  const session = createAuthSessionController(h.adapter);
  await session.start();
  h.calls.length = 0;
  h.emit('SIGNED_IN');
  assert.equal(session.getSnapshot().kind, 'checking');
  assert.equal(h.calls.length, 0);
  await session.start();
  assert.equal(session.getSnapshot().kind, 'approved');
  assert.deepEqual(h.calls[0], ['getUser', false]);
  assert.deepEqual(h.calls[1], ['schema', 'public', false]);
});

test('aborted requests neither call an idle provider nor expose a late response', async () => {
  const h = setup();
  const before = new AbortController();
  before.abort('do not propagate this reason');
  await assert.rejects(h.adapter.verifyIdentity(before.signal), { code: 'aborted' });
  await assert.rejects(h.adapter.readOwnProfile(before.signal), { code: 'aborted' });
  assert.equal(h.calls.length, 0);
  for (const [key, check, data] of [
    ['identity', h.adapter.verifyIdentity, { user: { id: A } }],
    ['profile', h.adapter.readOwnProfile, safeProfile()],
  ]) {
    let resolve;
    h.replies[key] = () => new Promise(y => { resolve = y; });
    const flight = new AbortController();
    const pending = check(flight.signal);
    flight.abort();
    resolve(ok(data));
    await assert.rejects(pending, { code: 'aborted' });
  }
});

test('a local sign-out is awaited and provider errors are fail-closed by the controller', async () => {
  const h = setup();
  const session = createAuthSessionController(h.adapter);
  await session.start();
  h.replies.logout = { error: { message: 'internal fixture' } };
  const result = session.signOut();
  assert.deepEqual(session.getSnapshot(), { kind: 'signed-out' });
  await result;
  assert.deepEqual(session.getSnapshot(), { kind: 'unavailable', reason: 'sign-out' });
  assert.deepEqual(h.calls.at(-1), ['signOut', { scope: 'local' }]);
  h.replies.logout = {};
  await assert.rejects(h.adapter.signOut(), { code: 'sign-out-failed' });
  h.replies.logout = { error: null };
  await session.signOut();
  assert.equal(session.getSnapshot().kind, 'signed-out');
});

test('password sign-in only passes credentials to the provider and returns no token or user', async () => {
  const h = setup();
  assert.equal(await h.adapter.signInWithPassword({ email: ' member@example.invalid ', password: ' fixture spaces ' }), undefined);
  assert.deepEqual(h.calls, [['signIn', { email: 'member@example.invalid', password: ' fixture spaces ' }]]);
  await assert.rejects(h.adapter.signInWithPassword({ email: ' ', password: '' }), { code: 'sign-in-failed' });
  assert.equal(h.calls.length, 1);
  for (const value of [
    { data: null, error: { message: 'Password or user detail' } },
    ok({ user: { id: A }, session: { user: { id: B } } }),
    ok({ user: { id: A }, session: null }),
    () => { throw Error('provider detail should not escape'); },
  ]) {
    h.replies.login = value;
    await assert.rejects(
      h.adapter.signInWithPassword({ email: 'member@example.invalid', password: 'fixture' }),
      { name: 'DescipSupabaseAuthError', code: 'sign-in-failed', message: 'sign-in-failed' },
    );
  }
});

test('password-reset intent uses provider-configured destination and ignores response details', async () => {
  const h = setup();
  assert.equal(await h.adapter.requestPasswordReset(' member@example.invalid '), undefined);
  assert.deepEqual(h.calls, [['reset', 'member@example.invalid']]);
  await assert.rejects(h.adapter.requestPasswordReset('  '), { code: 'reset-failed' });
  assert.equal(h.calls.length, 1);
  for (const value of [{ error: null }, { data: null, error: { message: 'internal fixture' } }]) {
    h.replies.reset = value;
    await assert.rejects(h.adapter.requestPasswordReset('member@example.invalid'), { code: 'reset-failed', message: 'reset-failed' });
  }
});

test('recovery does not unlock from auth events or failed logout; a fresh password sign-in is required', async () => {
  const h = setup();
  const session = createAuthSessionController(h.adapter);
  await session.start();
  h.emit('PASSWORD_RECOVERY');
  assert.equal(session.getSnapshot().kind, 'recovery');
  h.emit('SIGNED_OUT');
  h.emit('SIGNED_IN');
  await session.refresh();
  assert.equal(session.getSnapshot().kind, 'recovery');
  await assert.rejects(h.adapter.verifyIdentity(forSignal()), { code: 'identity-unavailable' });
  await assert.rejects(h.adapter.signInWithPassword({ email: 'member@example.invalid', password: 'fixture' }), { code: 'sign-in-failed' });
  h.replies.logout = { error: { message: 'internal fixture' } };
  await session.signOut();
  assert.deepEqual(session.getSnapshot(), { kind: 'unavailable', reason: 'sign-out' });
  h.replies.logout = { error: null };
  await session.signOut();
  h.emit('SIGNED_IN');
  await session.refresh();
  assert.equal(session.getSnapshot().kind, 'signed-out');
  await h.adapter.signInWithPassword({ email: 'member@example.invalid', password: 'fixture' });
  await session.start();
  assert.equal(session.getSnapshot().kind, 'approved');
});
