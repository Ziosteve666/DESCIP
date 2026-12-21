import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const panel = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');
const sync = readFileSync('src/services/connected/sharedSync.ts', 'utf8');
const sql = readFileSync('supabase/migrations/20261220060205_descip_qa07r01_admin_completion.sql', 'utf8');

test('moderation modals use the specified titles and require a reason', () => {
  for (const t of ['Edit Konten Komunitas', 'Tolak Postingan', 'Alasan Penolakan', 'Hapus Postingan?', 'Hapus Komentar?', 'Alasan Penghapusan', 'Simpan Perubahan'])
    assert.ok(panel.includes(t), t);
  assert.match(panel, /modReasonText\.trim\(\)\.length >= 3/);
});

test('member modals: reactivate and delete with typed email + reason', () => {
  for (const t of ['Aktifkan Kembali Anggota?', 'Aktifkan Kembali', 'Hapus Akun Anggota?', 'Hapus Akun']) assert.ok(panel.includes(t), t);
  assert.match(panel, /disabled=\{!emailOk \|\| !delReasonOk\}/);
});

test('client calls only the audited server RPCs; member photos are removed before the account RPC', () => {
  for (const rpc of ['owner_reject_post', 'owner_edit_post', 'owner_delete_post', 'owner_delete_comment', 'owner_reject_community_recipe', 'owner_delete_community_recipe', 'owner_delete_member', 'owner_audit_details'])
    assert.ok(sync.includes(`'${rpc}'`), rpc);
  assert.ok(sync.indexOf("prefixes: paths") < sync.indexOf("'owner_delete_member'"));
});

test('server SQL: every new definer function pins search_path, checks the Owner and is not granted to anon', () => {
  const defs = sql.match(/create function descip_private\.[a-z_]+\([^)]*\)[\s\S]*?\$\$;/g) ?? [];
  assert.ok(defs.length >= 9);
  for (const d of defs) {
    assert.match(d, /set search_path = ''/);
    if (/security definer/.test(d) && !/descip_private\.(is_member_community_object|r01_require_owner|enforce_personal_recipe_limit|registration_policy_follow|registration_auto_approve|library_media_in_use|media_release)\(/.test(d.slice(0, 120))) assert.match(d, /r01_require_owner|require_membership_owner/, d.slice(0, 80));
  }
  assert.doesNotMatch(sql, /grant execute on function [^;]* to anon/);
  assert.match(sql, /owner_protected/);
  assert.match(sql, /cannot_delete_self/);
});
