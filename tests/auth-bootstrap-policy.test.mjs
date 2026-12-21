import assert from 'node:assert/strict';
import test from 'node:test';
import { planConnectedAuthStartup, readConnectedAuthConfig, discardRecovery, RECOVERY_URL } from '../src/services/auth/bootstrapPolicy.ts';

const origin = 'https://recipe.example.invalid';
const project = 'https://abcdefghijklmnopqrst.supabase.co';
const valid = { url: project, publishableKey: 'sb_publishable_' + 'x'.repeat(36) };

function browser(href = origin, persisted = new Map()) {
  const writes = [];
  return {
    persisted, writes,
    input: {
      href,
      config: valid,
      getStorage: () => ({
        getItem: k => persisted.get(k) ?? null,
        setItem: (k, v) => { writes.push([k, v]); persisted.set(k, v); },
        removeItem: k => { persisted.delete(k); },
      }),
      replaceLocation: value => writes.push(value),
    },
  };
}

test('only a public HTTPS Supabase project origin and publishable key enter client configuration', () => {
  assert.deepEqual(readConnectedAuthConfig({ ...valid, serviceRole: 'fixture-sensitive' }), valid);
  for (const config of [
    undefined, null, {}, { ...valid, publishableKey: 'sb_secret_' + 'x'.repeat(36) },
    { ...valid, publishableKey: valid.publishableKey + '\n' },
    { ...valid, publishableKey: 'eyJ.fixture.jwt' }, { ...valid, publishableKey: 'sb_publishable_short' },
    { ...valid, url: 'http://abcdefghijklmnopqrst.supabase.co' },
    { ...valid, url: 'https://abcdefghijklmnopqrst.supabase.co.evil.invalid' },
    { ...valid, url: 'https://auth@abcdefghijklmnopqrst.supabase.co' },
    { ...valid, url: project + '/foo' }, { ...valid, url: project + '?credential=fixture' },
  ]) assert.equal(readConnectedAuthConfig(config), null);
});

test('missing config or unavailable storage never chooses a legacy/demo runtime', () => {
  const { input } = browser();
  assert.deepEqual(planConnectedAuthStartup({ ...input, config: null }), { kind: 'unavailable' });
  assert.deepEqual(planConnectedAuthStartup({ ...input, getStorage: () => { throw new Error(); } }), { kind: 'unavailable' });
  assert.deepEqual(planConnectedAuthStartup(input), { kind: 'connected', config: valid });
});

test('all recognised auth callbacks are fail-closed before runtime configuration can be used', () => {
  for (const suffix of [
    '/auth/recovery', '/AUTH%2Frecovery', '/?descip_auth=recovery', '/?code=fixture-secret',
    '/#access_token=fixture-secret&type=recovery', '/?token_hash=fixture-secret&type=recovery',
    '/?type=recovery', '/?%65rror=unauthorized', '/#/auth/recovery?code=fixture-secret',
    '/?code=fixture-secret#bad%', '/auth%2Frecovery%#access_token=fixture-secret',
  ]) {
    const h = browser(origin + suffix);
    assert.deepEqual(planConnectedAuthStartup(h.input), { kind: 'recovery' });
    assert.equal(h.writes.at(-1), RECOVERY_URL);
    assert.equal(h.persisted.size, 1);
    assert.ok(!JSON.stringify([...h.persisted]).includes('fixture-secret'));
    assert.deepEqual(planConnectedAuthStartup({ ...h.input, config: null }), { kind: 'recovery' });
  }
});

test('reload and navigation to a clean URL cannot bypass a marked recovery; explicit discard removes it', () => {
  const h = browser(origin + '/?code=fixture-secret');
  planConnectedAuthStartup(h.input);
  const reload = browser(origin + '/', h.persisted);
  assert.deepEqual(planConnectedAuthStartup(reload.input), { kind: 'recovery' });
  assert.deepEqual(reload.writes, [RECOVERY_URL]);
  const destinations = [];
  assert.equal(discardRecovery(reload.input.getStorage, path => destinations.push(path)), true);
  assert.deepEqual(destinations, ['/']);
  assert.deepEqual(planConnectedAuthStartup(browser(origin, h.persisted).input), { kind: 'connected', config: valid });
});

test('storage or URL sanitation failure during recovery fails closed', () => {
  const h = browser(origin + '/?code=fixture-secret');
  assert.deepEqual(planConnectedAuthStartup({ ...h.input, getStorage: () => { throw new Error(); } }), { kind: 'unavailable' });
  assert.deepEqual(h.writes, [RECOVERY_URL]);
  assert.deepEqual(planConnectedAuthStartup({ ...h.input, replaceLocation: () => { throw new Error(); } }), { kind: 'unavailable' });
  assert.equal(discardRecovery(() => { throw new Error(); }, () => assert.fail('must not navigate')), false);
});
