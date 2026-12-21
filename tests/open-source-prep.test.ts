// Open-source preparation: demo credentials gone, photo preparation helpers, public documentation inventory.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fitWithin, sniffImage } from '../src/services/photoPrep.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('sniffImage trusts bytes, not the declared type', () => {
  assert.equal(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), 'jpeg');
  assert.equal(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'png');
  assert.equal(sniffImage(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])), 'webp');
  assert.equal(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(sniffImage(new TextEncoder().encode('GIF89a......')), null);
  assert.equal(sniffImage(new Uint8Array(0)), null);
});

test('fitWithin shrinks the long edge to 1280 and never enlarges', () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 1280, height: 960 });
  assert.deepEqual(fitWithin(600, 400), { width: 600, height: 400 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 960, height: 1280 });
});

test('no fixture credentials or login prefill remain in the source', () => {
  for (const f of ['src/data/mockUsersAndCommunity.ts', 'src/components/modules/AuthGate.tsx']) {
    assert.doesNotMatch(read(f), new RegExp('dapurkami' + '123|@dapurkami' + '\\.id'), f);
  }
  assert.match(read('src/components/modules/AuthGate.tsx'), /useState\(''\);\s*\n\s*const \[password, setPassword\] = useState\(''\)/);
});

test('Cooksnap picker prepares the photo on the device before reading it', () => {
  const page = read('src/components/modules/CommunityPage.tsx');
  assert.match(page, /prepareCommunityPhoto\(file\)/);
  assert.doesNotMatch(page, /readAsDataURL/);
});

test('the public documentation set is complete and bilingual where required', () => {
  const need = ['README.md', 'README.id.md', 'LICENSE', 'NOTICE', 'COPYRIGHT', 'CONTENT-LICENSE.md', 'ASSET-PROVENANCE.md', 'CONTRIBUTING.md',
    'CONTRIBUTING.id.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'INSTALLATION.md', 'INSTALLATION.id.md', 'ARCHITECTURE.md', 'ENVIRONMENT.md',
    'DATABASE_SETUP.md', 'COMMUNITY_GUIDELINES.md', 'RECIPE_CONTRIBUTION.md', 'PHOTO_CONTRIBUTION.md', 'BUG_REPORT.md', 'FEATURE_REQUEST.md',
    'CHANGELOG.md', 'ROADMAP.md', 'SUPPORT.md', '.env.example'];
  // In the private repo the set lives in open-source/root; in the public export it is the repository root.
  const base = existsSync(new URL('../open-source/root/LICENSE', import.meta.url)) ? 'open-source/root/' : '';
  for (const f of need) assert.ok(existsSync(new URL('../' + base + f, import.meta.url)), f);
  assert.match(read(base + 'LICENSE'), /^MIT License/);
  assert.doesNotMatch(read(base + '.env.example'), /sb_publishable_[A-Za-z0-9_-]{24,}|eyJ/); // placeholders only
});
