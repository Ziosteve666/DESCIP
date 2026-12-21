import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KNOWLEDGE_ARTICLES } from '../src/data/knowledgeArticles';
import { ARTICLE_CATEGORIES, createCenterApi, entryFromRow, feedbackFromRow, contributorFromRow, supportFromRow } from '../src/services/connected/communityCenter';
import { ccText } from '../src/i18n/communityCenter';

test('knowledge articles are bilingual, categorised and cross-linked', () => {
  const ids = new Set(KNOWLEDGE_ARTICLES.map((a) => a.id));
  assert.equal(ids.size, KNOWLEDGE_ARTICLES.length);
  const cats = new Set(KNOWLEDGE_ARTICLES.map((a) => a.category));
  assert.ok(cats.size >= 5);
  for (const a of KNOWLEDGE_ARTICLES) {
    assert.ok(a.title.id && a.title.en && a.summary.id && a.summary.en, a.id);
    assert.ok(a.body.id.length > 0 && a.body.en.length > 0, a.id);
    assert.match(a.updated, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok((ARTICLE_CATEGORIES as readonly string[]).includes(a.category), a.id);
    for (const r of a.related) assert.ok(ids.has(r), `${a.id} -> ${r}`);
  }
});

test('dictionary has the same keys in id and en', () => {
  const keys = (o: unknown, p = ''): string[] => (typeof o === 'object' && o ? Object.entries(o).flatMap(([k, v]) => keys(v, `${p}.${k}`)) : [p]);
  assert.deepEqual(keys(ccText('id')).sort(), keys(ccText('en')).sort());
});

test('mappers drop malformed rows and never expose identity', () => {
  assert.equal(entryFromRow({ id: 1 } as never), null);
  assert.equal(feedbackFromRow({} as never), null);
  assert.equal(contributorFromRow({} as never), null);
  const f = feedbackFromRow({ id: 'x', title: 't', status: 'weird', user_id: 'secret', email: 'a@b.c' });
  assert.equal(f?.status, 'submitted');
  assert.ok(!('user_id' in (f as object)) && !('email' in (f as object)));
});

test('support defaults carry no invented figures or links', () => {
  const s = supportFromRow({});
  assert.equal(s.pageVisible, false);
  assert.equal(s.monthlyTarget, null);
  assert.deepEqual(s.links, []);
  assert.deepEqual(s.reports, []);
});

test('api maps to the expected RPCs and bounds paging', async () => {
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  const api = createCenterApi(async (name, body) => { calls.push({ name, body }); return { ok: true, value: [] }; });
  await api.entries('roadmap', { offset: 20 });
  await api.feedback({ sort: 'top' });
  await api.vote('id', true);
  assert.deepEqual(calls.map((c) => c.name), ['center_entries_page', 'center_feedback_page', 'center_feedback_vote']);
  assert.equal(calls[0].body.p_page_size, 10);
  assert.equal(calls[0].body.p_offset, 20);
});

test('UI source: single entry point, owner-only management, no hard-coded donation data', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /setSubView\('center'\)/);
  assert.match(app, /centerApi=/);
  const owner = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');
  assert.match(owner, /section === 'center'/);
  const ui = ['CommunityCenter', 'CenterFeedback', 'CenterSupport', 'CommunityCenterOwner'].map((f) => readFileSync(`src/components/modules/${f}.tsx`, 'utf8')).join('\n');
  assert.doesNotMatch(ui, /['"`]https?:\/\/[a-z]/i, 'no hard-coded external URL');
  assert.doesNotMatch(ui, /\b(card number|cvv|iban|account number)\b/i);
  const support = readFileSync('src/components/modules/CenterSupport.tsx', 'utf8');
  assert.match(support, /e\.enabled|l\.enabled/);
  assert.match(support, /\^https:/);
});
