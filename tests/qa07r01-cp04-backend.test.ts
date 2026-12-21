import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('legacy password values are blanked only in the two user caches; nothing else changes', async () => {
  const { scrubLegacyPasswordHashes } = await import('../src/services/storageAdapter');
  const { SEEDS } = await import('@descip/workspace-seeds');
  const data = new Map<string, string>([
    ['dk_v1_users', JSON.stringify([{ id: 'u1', passwordHash: 'old-secret', name: 'A' }])],
    ['dk_c1_abc-123__dk_v1_users', JSON.stringify([{ id: 'abc-123', passwordHash: 'new-secret', bio: 'x' }])],
    ['dk_c1_abc-123__dk_v1_pantry', JSON.stringify([{ passwordHash: 'not-a-user-cache' }])],
    ['sb-session', 'keep'],
    ['dk_v1_users_extra', JSON.stringify([{ passwordHash: 'x' }])],
  ]);
  const store = { get length() { return data.size; }, key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const n = scrubLegacyPasswordHashes(store);
  if (SEEDS.kind === 'demo') { assert.equal(n, 0); return; }
  assert.equal(n, 2);
  assert.equal(JSON.parse(data.get('dk_v1_users')!)[0].passwordHash, '');
  assert.equal(JSON.parse(data.get('dk_v1_users')!)[0].name, 'A');
  assert.equal(JSON.parse(data.get('dk_c1_abc-123__dk_v1_users')!)[0].bio, 'x');
  assert.equal(JSON.parse(data.get('dk_c1_abc-123__dk_v1_pantry')!)[0].passwordHash, 'not-a-user-cache');
  assert.equal(data.get('sb-session'), 'keep');
  assert.equal(JSON.parse(data.get('dk_v1_users_extra')!)[0].passwordHash, 'x');
});

test('scrub never uses localStorage.clear and never logs', () => {
  const src = readFileSync('src/services/storageAdapter.ts', 'utf8');
  assert.doesNotMatch(src, /localStorage\.clear\(/);
  const fn = src.slice(src.indexOf('export function scrubLegacyPasswordHashes'), src.indexOf('export const StorageAdapter'));
  assert.doesNotMatch(fn, /console\.|fetch\(/);
});

test('limit message, reminder toggle hidden, media modals, auto-approve passes through', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const panel = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');
  const profile = readFileSync('src/components/modules/ProfileAndTastePage.tsx', 'utf8');
  const sync = readFileSync('src/services/connected/sharedSync.ts', 'utf8');
  assert.match(app, /Batas resep pribadi Anda telah tercapai\./);
  assert.doesNotMatch(profile, /Pengingat Rencana Makan/);
  for (const t of ['Edit Nama Media', 'Nama Media', 'Ganti Gambar', 'Gambar Saat Ini', 'Pilih Gambar Baru', 'Pratinjau']) assert.ok(panel.includes(t), t);
  assert.doesNotMatch(sync, /registrationAutoApprove: false/);
  assert.match(sync, /'x-upsert': 'true'/);
  assert.ok(sync.indexOf("'owner_media_replace', { p_object_path: path, p_new_size_kb: Math.max") < sync.indexOf("'x-upsert': 'true'"), 'size/quota is checked before the file is overwritten');
});

test('private recipe repository maps the server limit error', () => {
  const src = readFileSync('src/services/personalRecipeDraftRepository.ts', 'utf8');
  assert.match(src, /parsed\.code==='54000'\) return fail\('limit_reached'\)/);
});
