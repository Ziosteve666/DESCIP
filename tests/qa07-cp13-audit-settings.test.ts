import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');
const audit = src.slice(src.indexOf("{section === 'audit' && ("), src.indexOf("{/* 12. SYSTEM SETTINGS */}"));
const settings = src.slice(src.indexOf("{section === 'settings' && ("), src.indexOf('{/* Member administrative detail'));

test('audit log: read-only, 20 per page, 24h time, short UUIDs, detail modal', () => {
  assert.match(src, /pageSlice\(filteredAudit, auditPageNo, 20\)/);
  assert.match(src, /hour12: false/);
  assert.match(src, /\$\{u\.slice\(0, 8\)\}…/);
  assert.match(audit, /setAuditDetail\(l\)/);
  assert.doesNotMatch(audit, /onDelete|Trash2|Hapus/);
});

test('settings: nothing saves per keystroke; draft with discard/save, 300-char banner, confirm for policy', () => {
  assert.doesNotMatch(settings, /onChange=\{\(e\) => onSaveOwnerSettings/);
  assert.match(settings, /maxLength=\{300\}/);
  assert.match(settings, /Simpan Perubahan/);
  assert.match(settings, /Batalkan/);
  assert.match(settings, /onChange=\{\(v\) => setAutoApproveConfirm\(v\)\}/);
  assert.match(settings, /registrationAutoApprove: settingsDraft\.autoApprove/); // QA07-R01: server supports it, default OFF
  assert.match(src, /Number\(settingsDraft\.maxRecipes\) >= 10 && Number\(settingsDraft\.maxRecipes\) <= 5000/);
});
