import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');
const ai = src.slice(src.indexOf("{section === 'ai' && (() => {"), src.indexOf('{/* 9. ANALYTICS & USAGE */}'));
const media = src.slice(src.indexOf("{section === 'media' && ("), src.indexOf('{/* 7. COMMUNITY MODERATION'));

test('media: no invented 1000 MB quota, real 0% bar, 16 per page, in-use protection', () => {
  assert.doesNotMatch(src, /storageQuotaMb = 1000/);
  assert.doesNotMatch(media, /Math\.max\(3,/);
  assert.match(src, /pageSlice\(filteredMedia, mediaPageNo, 16\)/);
  assert.match(media, /disabled=\{inUse\}/);
  assert.doesNotMatch(media, /type="file"/, 'no native file input in the page itself');
  assert.match(media, /Belum ada aset media/);
});

test('AI: stays OFF, no simulation controls, no fake connected status, save and activate separated', () => {
  for (const bad of ['Simulasi Kuota Penuh', 'Reset Kuota', 'sim_mock_token', 'Simpan & Aktifkan', 'line-through']) assert.ok(!ai.includes(bad), bad);
  assert.match(ai, /AI belum diaktifkan/);
  assert.match(ai, /Tidak ada permintaan API AI yang dijalankan selama fitur nonaktif\./);
  assert.match(ai, /disabled=\{!ownerSettings\.aiEnabled\}/, 'master toggle can only switch OFF');
  assert.match(ai, /Simpan Konfigurasi/);
  assert.match(ai, /variant="primary" disabled\s/);
  assert.doesNotMatch(ai, /type="password"/, 'no API key input in the frontend');
  assert.doesNotMatch(ai, /'Terhubung'|'Connected'/);
});
