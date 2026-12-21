import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthSessionController } from '../src/services/auth/sessionController.ts';
import { createPrivateDraftStudio } from '../src/services/auth/privateDraftStudio.ts';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const DRAFT = '00000000-0000-4000-8000-000000000003';
const LATER = '00000000-0000-4000-8000-000000000004';
const TOKEN = 'fixture-claim.fixture-payload.fixture-signature';
const STAMP = '2026-12-19T00:01:02.123456+00:00';
const config = { url: 'https://abcdefghijklmnopqrst.supabase.co', publishableKey: 'sb_publishable_fixture_only_test_key' };
const s = () => new AbortController().signal;
const ok = data => ({ error: null, data });
const getSession = (id, token = TOKEN) => ok({ session: { user: { id }, access_token: token } });
const getUser = id => ok({ user: { id, is_anonymous: false } });
const row = (id = DRAFT, userId = A, body = { titleId: 'Resep uji' }) => ({
  id, user_id: userId, status: 'draft', body, created_at: STAMP, updated_at: STAMP,
});
const http = data => new Response(JSON.stringify(data), { status: 200 });
const fields = { titleId: 'Mie uji', titleEn: '', subtitleId: '', subtitleEn: '' };

async function setup(status = 'approved', role = 'member') {
  let current = { uid: A, status, role };
  const auth = createAuthSessionController({
    subscribe() { return () => {}; },
    async verifyIdentity() { return current ? { uid: current.uid } : null; },
    async readOwnProfile() { return current; },
    async signOut() { current = null; },
  });
  await auth.start();
  const replies = { session: getSession(A), user: getUser(A), fetch: http([row()]) };
  const calls = [];
  const dataCalls = [];
  const studio = createPrivateDraftStudio(config, {
    async getSession() { calls.push(['getSession']); return typeof replies.session === 'function' ? replies.session() : replies.session; },
    async getUser(token) { calls.push(['getUser', token]); return typeof replies.user === 'function' ? replies.user() : replies.user; },
  }, auth, async (url, init) => {
    dataCalls.push({ url, init });
    return typeof replies.fetch === 'function' ? replies.fetch() : replies.fetch;
  });
  return { studio, auth, scope: auth.getSnapshot().scope, calls, dataCalls, replies,
    async change(next) { current = next; await auth.refresh(); } };
}

test('pending/signed-out/forged scopes cannot begin token or data work', async () => {
  for (const role of ['member', 'owner']) {
    const pending = await setup('pending', role);
    const fake = { uid: A, epoch: 1, role };
    assert.deepEqual(await pending.studio.readLatest(fake, s()), { ok: false, code: 'session_changed' });
    assert.deepEqual(pending.calls, []);
  }
  const h = await setup();
  assert.deepEqual(await h.studio.readLatest({ ...h.scope }, s()), { ok: false, code: 'session_changed' });
  await h.auth.signOut();
  assert.deepEqual(await h.studio.save(h.scope, null, fields, s()), { ok: false, code: 'session_changed' });
  assert.deepEqual(h.dataCalls, []);
});

test('cached identity is transport only; mismatch or unproved bearer forbids draft data access', async () => {
  const h = await setup();
  h.replies.session = getSession(B);
  assert.equal((await h.studio.readLatest(h.scope, s())).code, 'session_required');
  assert.deepEqual(h.calls, [['getSession']]);
  h.replies.session = getSession(A, 'malformed-token');
  assert.equal((await h.studio.save(h.scope, null, fields, s())).code, 'session_required');
  h.replies.session = getSession(A);
  h.replies.user = getUser(B);
  assert.deepEqual(await h.studio.save(h.scope, null, fields, s()), { ok: false, code: 'forbidden' });
  assert.deepEqual(h.calls.at(-1), ['getUser', TOKEN]);
  h.replies.user = ok({ user: { id: A, is_anonymous: true } });
  assert.deepEqual(await h.studio.readLatest(h.scope, s()), { ok: false, code: 'forbidden' });
  assert.equal(h.dataCalls.length, 0);
});

test('reads exactly one private latest draft through the pinned origin with one lookahead', async () => {
  const h = await setup('approved', 'owner');
  h.replies.fetch = http([row(), row(LATER)]);
  const result = await h.studio.readLatest(h.scope, s());
  assert.equal(result.ok, true);
  assert.equal(result.value.id, DRAFT);
  assert.equal(result.value.userId, A);
  assert.deepEqual(h.calls, [['getSession'], ['getUser', TOKEN]]);
  assert.equal(h.dataCalls.length, 1);
  const { url, init } = h.dataCalls[0];
  assert.equal(url.origin, config.url);
  assert.equal(url.pathname, '/rest/v1/personal_recipes');
  assert.equal(url.searchParams.get('user_id'), 'eq.' + A);
  assert.equal(url.searchParams.get('limit'), '2');
  assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN);
  assert.equal(init.cache, 'no-store');
});

test('explicit create sends only permitted body fields and no browser-chosen identity', async () => {
  const h = await setup();
  h.replies.fetch = http([row(DRAFT, A, { titleId: 'Mie uji', subtitleEn: 'Notes' })]);
  const signal = s();
  const result = await h.studio.save(h.scope, null, { ...fields, subtitleEn: 'Notes' }, signal);
  assert.equal(result.ok, true);
  assert.equal(h.dataCalls.length, 1);
  assert.equal(h.dataCalls[0].init.method, 'POST');
  assert.equal(h.dataCalls[0].url.searchParams.has('user_id'), false);
  assert.deepEqual(JSON.parse(h.dataCalls[0].init.body), { body: { titleId: 'Mie uji', subtitleEn: 'Notes' } });
  assert.equal(h.dataCalls[0].init.signal, signal);
});

test('edit preserves hidden fields and uses exact owner, row, and timestamp conditions', async () => {
  const h = await setup();
  h.replies.fetch = http([row(DRAFT, A, { titleId: 'Old title', subtitleId: 'Old notes', difficulty: 'medium', tipsEn: ['Fixture tip'] })]);
  const first = await h.studio.readLatest(h.scope, s());
  h.replies.fetch = http([row(DRAFT, A, { titleId: 'Mie uji', difficulty: 'medium', tipsEn: ['Fixture tip'] })]);
  assert.equal((await h.studio.save(h.scope, first.value, fields, s())).ok, true);
  const { url, init } = h.dataCalls[1];
  assert.equal(init.method, 'PATCH');
  assert.equal(url.searchParams.get('user_id'), 'eq.' + A);
  assert.equal(url.searchParams.get('id'), 'eq.' + DRAFT);
  assert.equal(url.searchParams.get('updated_at'), 'eq.' + STAMP);
  assert.deepEqual(JSON.parse(init.body), { body: { titleId: 'Mie uji', difficulty: 'medium', tipsEn: ['Fixture tip'] } });
});

test('version conflicts do not silently retry, and wrong-account or invalid inputs do not dispatch', async () => {
  const h = await setup();
  const fakeForeign = { id: DRAFT, userId: B, updatedAt: STAMP, body: { titleId: 'Foreign' } };
  assert.equal((await h.studio.save(h.scope, fakeForeign, fields, s())).code, 'forbidden');
  assert.equal((await h.studio.save(h.scope, null, { ...fields, titleId: '  ' }, s())).code, 'invalid_input');
  assert.equal((await h.studio.save(h.scope, null, { ...fields, titleId: 'a'.repeat(161) }, s())).code, 'invalid_input');
  assert.equal(h.dataCalls.length, 0);
  const local = { ...fakeForeign, userId: A };
  h.replies.fetch = http([]);
  assert.deepEqual(await h.studio.save(h.scope, local, fields, s()), { ok: false, code: 'conflict' });
  assert.equal(h.dataCalls.length, 1);
});

test('account switch during bearer verification prevents even the first table request', async () => {
  const h = await setup();
  let complete, started;
  const verifyStarted = new Promise(resolve => { started = resolve; });
  h.replies.user = () => new Promise(resolve => { complete = resolve; started(); });
  const read = h.studio.readLatest(h.scope, s());
  await verifyStarted;
  await h.change({ uid: B, role: 'member', status: 'approved' });
  complete(getUser(A));
  assert.deepEqual(await read, { ok: false, code: 'session_changed' });
  assert.equal(h.dataCalls.length, 0);
});

test('late table responses are discarded on same-UID reauthentication or abort', async () => {
  for (const abortInstead of [false, true]) {
    const h = await setup();
    const operation = new AbortController();
    let complete, began;
    const requestStarted = new Promise(resolve => { began = resolve; });
    h.replies.fetch = () => new Promise(resolve => { complete = resolve; began(); });
    const read = h.studio.readLatest(h.scope, operation.signal);
    await requestStarted;
    if (abortInstead) operation.abort('fixture-private');
    else await h.change({ uid: A, role: 'member', status: 'approved' });
    complete(http([row()]));
    assert.deepEqual(await read, { ok: false, code: abortInstead ? 'aborted' : 'session_changed' });
  }
});
