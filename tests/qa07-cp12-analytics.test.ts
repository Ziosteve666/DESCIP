import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readOwnerAnalytics, last7Days } from '../src/services/ownerAnalytics';

const src = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');

test('no dummy analytics numbers remain', () => {
  assert.doesNotMatch(src, /\[18, 24, 21, 32, 39, 44, 52\]/);
  assert.doesNotMatch(src, /catalogPct : 78|kitchenPct : 54/);
  assert.match(src, /Data belum tersedia/);
});

test('analytics reader keeps only real server fields; null aggregates mean zero recorded', () => {
  const a = readOwnerAnalytics({ generatedAt: '2026-12-20T03:00:00Z', activeMembersLast7Days: [0, 1, 2, 0, 0, 3, 1], communityPosts: { approved: 2, pending: 1 }, aiRequests30Days: null, comments: 4, topFavoriteRecipes: [{ recipeId: 'IDN-0001', count: 3 }, { recipeId: 'IDN-0002', count: 0 }] })!;
  assert.deepEqual(a.weekly, [0, 1, 2, 0, 0, 3, 1]);
  assert.equal(a.communityPosts, 3);
  assert.equal(a.aiRequests30Days, 0);
  assert.equal(a.favorites, null);
  assert.deepEqual(a.topFavoriteRecipes, [{ recipeId: 'IDN-0001', count: 3 }]);
  assert.equal(readOwnerAnalytics(null), null);
});

test('chart dates are the 7 WIB days ending on the generation day', () => {
  const d = last7Days('2026-12-19T18:30:00Z'); // 01:30 WIB on Dec 20
  assert.equal(d.length, 7);
  assert.equal(d[6], '2026-12-20');
  assert.equal(d[0], '2026-12-14');
});

test('stale V1 audit package is not offered; privacy notes shown', () => {
  assert.doesNotMatch(src, /Unduh Paket Audit V1/);
  assert.match(src, /Ekspor tidak mencakup resep pribadi anggota, kata sandi atau kredensial rahasia\./);
  assert.match(src, /bukan full backup database Supabase dan Storage/);
});
