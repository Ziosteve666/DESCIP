// Owner Community Content Manager guards (UI contract; server rules are covered by supabase/tests/database/descip_community_center.test.sql).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const owner = read('src/components/modules/CommunityCenterOwner.tsx');

test('destructive Owner actions use the shared confirmation dialog, never window.confirm', () => {
  assert.doesNotMatch(owner, /window\.confirm/);
  assert.match(owner, /ConfirmDialog/);
  assert.equal((owner.match(/ask\(/g) ?? []).length >= 3, true);
});

test('entries are validated in both languages with a preview before publishing', () => {
  assert.match(owner, /needBoth/);
  assert.match(owner, /SLUG\.test/);
  assert.match(owner, /previewHint/);
});

test('every Owner list supports paging, and entries/feedback support search', () => {
  assert.match(owner, /usePaged/);
  assert.match(owner, /o\.search/);
});

test('Owner HQ exposes the section only through the existing Owner panel', () => {
  const panel = read('src/components/modules/OwnerControlPanel.tsx');
  assert.match(panel, /section === 'center'/);
  const app = read('src/App.tsx');
  assert.match(app, /subView === 'owner' && currentUser\.role === 'owner'/);
});

test('public export guard: reviewed manifest, fresh history and binary allowlist exist', { skip: !existsSync(new URL('../scripts/export-public.mjs', import.meta.url)) }, () => {
  const script = read('scripts/export-public.mjs');
  for (const k of ['public-manifest.json', "'init', '-q', '-b', 'main'", 'allowedBinaryExtensions', 'licenseAllow', 'NEW file not yet reviewed']) assert.ok(script.includes(k) || read('open-source/public-distribution.json').includes(k), k);
});
