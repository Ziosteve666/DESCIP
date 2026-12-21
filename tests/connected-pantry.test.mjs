import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthSessionController } from '../src/services/auth/sessionController.ts';
import { createConnectedPantry } from '../src/services/auth/connectedPantry.ts';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const token = 'test.header.signature';
const config = { url: 'https://abcdefghijklmnopqrst.supabase.co', publishableKey: 'sb_publishable_synthetic_fixture_key_12345' };
const signal = () => new AbortController().signal;
const row = (id, order = 0, user = A) => ({ user_id: user, ingredient_id: id, quantity: 1.000001, unit: 'gram', sort_order: order });
const saved = { ingredientId: 'ing_rice', quantity: 1.000001, unit: 'gram', order: 0 };
const response = (data, status = 200) => new Response(JSON.stringify(data), { status });

async function setup(status = 'approved') {
  let uid = A;
  const auth = createAuthSessionController({
    subscribe() { return () => {}; },
    async verifyIdentity() { return uid ? { uid } : null; },
    async readOwnProfile() { return { uid, role: 'member', status }; },
    async signOut() { uid = null; },
  });
  await auth.start();
  const calls = [], authCalls = [];
  const provide = {
    session: A,
    user: A,
    anonymous: false,
    reply: () => response([row('ing_rice')]),
  };
  const pantry = createConnectedPantry(config, {
    async getSession() { authCalls.push('session'); return { error: null, data: { session: { user: { id: provide.session }, access_token: token } } }; },
    async getUser(bearer) {
      authCalls.push(bearer);
      if (provide.verify) await provide.verify();
      return { error: null, data: { user: { id: provide.user, is_anonymous: provide.anonymous } } };
    },
  }, auth, async (url, init) => {
    calls.push({ url, init });
    return provide.reply();
  });
  return { auth, scope: auth.getSnapshot().scope, calls, authCalls, provide, pantry,
    async switchToB() { uid = B; await auth.refresh(); } };
}

test('approved pantry read pins verification, projection, owner, and a 12-row keyset page', async () => {
  const h = await setup();
  h.provide.reply = () => response(Array.from({ length: 13 }, (_, i) => row('ing_' + i, i)));
  const page = await h.pantry.readPage(h.scope, null, signal());
  assert.equal(page.ok, true);
  assert.equal(page.value.rows.length, 12);
  assert.deepEqual(page.value.next, { order: 11, ingredientId: 'ing_11' });
  const { url, init } = h.calls[0];
  assert.deepEqual(h.authCalls, ['session', token]);
  assert.equal(url.origin, config.url);
  assert.equal(url.pathname, '/rest/v1/user_pantry');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    select:'user_id,ingredient_id,quantity,unit,sort_order', user_id:'eq.' + A,
    order:'sort_order.asc,ingredient_id.asc', limit:'13',
  });
  assert.equal(init.headers.Authorization, 'Bearer ' + token);
  assert.equal(init.cache, 'no-store');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  h.provide.reply = () => response([row('ing_12', 12)]);
  assert.equal((await h.pantry.readPage(h.scope, page.value.next, signal())).value.rows[0].ingredientId, 'ing_12');
  assert.equal(h.calls[1].url.searchParams.get('or'), '(sort_order.gt.11,and(sort_order.eq.11,ingredient_id.gt.ing_11))');
});

test('create, update and delete send only granted columns and exact owner/old values on an existing row', async () => {
  const h = await setup();
  assert.deepEqual(await h.pantry.add(h.scope, saved, signal()), { ok: true, value: saved });
  assert.equal(h.calls[0].init.method, 'POST');
  assert.equal(h.calls[0].url.searchParams.has('user_id'), false);
  assert.deepEqual(JSON.parse(h.calls[0].init.body), { ingredient_id: 'ing_rice', quantity: 1.000001, unit: 'gram', sort_order: 0 });
  const values = { quantity: 2, unit: 'kg' };
  h.provide.reply = () => response([{ ...row('ing_rice'), quantity: 2, unit: 'kg' }]);
  assert.equal((await h.pantry.update(h.scope, saved, values, signal())).ok, true);
  const patch = h.calls[1];
  assert.equal(patch.init.method, 'PATCH');
  assert.deepEqual(JSON.parse(patch.init.body), values);
  assert.equal(patch.url.searchParams.get('user_id'), 'eq.' + A);
  assert.equal(patch.url.searchParams.get('ingredient_id'), 'eq.ing_rice');
  assert.equal(patch.url.searchParams.get('quantity'), 'eq.1.000001');
  assert.equal(patch.url.searchParams.get('unit'), 'eq.gram');
  assert.equal(patch.url.searchParams.get('sort_order'), 'eq.0');
  assert.equal(patch.init.headers.Prefer, 'return=representation,handling=strict,max-affected=1');
  h.provide.reply = () => response([row('ing_rice')]);
  assert.equal((await h.pantry.remove(h.scope, saved, signal())).ok, true);
  assert.equal(h.calls[2].init.method, 'DELETE');
  assert.equal(h.calls[2].init.body, undefined);
  assert.equal(h.calls[2].url.searchParams.get('ingredient_id'), 'eq.ing_rice');
});

test('malformed IDs and unsupported precision/units/out-of-range inputs do not start auth or REST', async () => {
  const h = await setup();
  for (const input of [{...saved, quantity:123.0000001}, {...saved, quantity:100001}, {...saved, quantity:Infinity},
    {...saved, unit:'cup'}, {...saved, order:-1}, {...saved, ingredientId:'bad,id'}, {...saved, user_id:B}]) {
    assert.equal((await h.pantry.add(h.scope, input, signal())).code, 'invalid_input');
  }
  assert.equal((await h.pantry.readPage(h.scope, { order:0, ingredientId:'ing_1),or(' }, signal())).code, 'invalid_input');
  assert.deepEqual(h.authCalls, []);
  assert.deepEqual(h.calls, []);
});

test('pending, forged, anonymous, and changed accounts cannot start pantry traffic', async () => {
  const pending = await setup('pending');
  assert.equal((await pending.pantry.readPage({ uid:A, epoch:1, role:'owner' }, null, signal())).code, 'session_changed');
  assert.deepEqual(pending.authCalls, []);
  const h = await setup();
  assert.equal((await h.pantry.readPage({ ...h.scope }, null, signal())).code, 'session_changed');
  h.provide.session = B;
  assert.equal((await h.pantry.readPage(h.scope, null, signal())).code, 'session_required');
  h.provide.session = A;
  h.provide.anonymous = true;
  assert.equal((await h.pantry.readPage(h.scope, null, signal())).code, 'forbidden');
  h.provide.anonymous = false;
  h.provide.verify = h.switchToB;
  assert.equal((await h.pantry.add(h.scope, saved, signal())).code, 'session_changed');
  assert.deepEqual(h.calls, []);
});

test('rejects cross-account, reordered/duplicate, and unconfirmed/conflicting results without silent retries', async () => {
  const h = await setup();
  for (const invalid of [[row('ing_rice',0,B)], [row('ing_rice'),row('ing_rice')], [row('ing_2',1),row('ing_1',0)]]) {
    h.provide.reply = () => response(invalid);
    assert.equal((await h.pantry.readPage(h.scope, null, signal())).code, 'invalid_response');
  }
  h.provide.reply = () => response([]);
  assert.equal((await h.pantry.update(h.scope, saved, { quantity:2, unit:'g' }, signal())).code, 'conflict');
  h.provide.reply = () => response({},409);
  assert.equal((await h.pantry.add(h.scope, saved, signal())).code, 'conflict');
  assert.equal(h.calls.length,5);
});

test('only one live request per scope, and a discarded request never returns another account view', async () => {
  const h = await setup();
  let settle;
  h.provide.reply = () => new Promise(resolve => { settle = resolve; });
  const old = h.pantry.readPage(h.scope, null, signal());
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof settle, 'function');
  assert.equal((await h.pantry.readPage(h.scope, null, signal())).code, 'busy');
  await h.switchToB();
  settle(response([row('ing_rice')]));
  assert.equal((await old).code, 'session_changed');
  assert.equal(h.calls.length,1);
});

test('aborting the UI does not open a second network slot while SDK verification is pending', async () => {
  const h = await setup();
  let resume;
  h.provide.verify = () => new Promise(resolve => { resume = resolve; });
  const canceled = new AbortController();
  const first = h.pantry.readPage(h.scope, null, canceled.signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof resume, 'function');
  canceled.abort();
  h.provide.verify = null;
  const retry = await h.pantry.readPage(h.scope, null, signal());
  resume();
  assert.equal((await first).code, 'aborted');
  assert.equal(retry.code, 'busy');
  assert.deepEqual(h.calls, []);
  assert.equal((await h.pantry.readPage(h.scope, null, signal())).ok, true);
});
