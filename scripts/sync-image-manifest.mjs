import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_CATALOG = path.join(ROOT, 'public/assets/aistudio/master-recipe-catalog-v1_c8008831.json');
const SRC_MANIFEST = path.join(ROOT, 'public/assets/aistudio/image-manifest_7f94c6a0.json');
const OUT_CATALOG = path.join(ROOT, 'public/data/official-catalog-v1.json');
const OUT_MANIFEST = path.join(ROOT, 'public/data/image-manifest-v1.json');

const catalog = JSON.parse(fs.readFileSync(SRC_CATALOG, 'utf8'));
const baseManifest = JSON.parse(fs.readFileSync(SRC_MANIFEST, 'utf8'));

// Preserve existing generated/approved/review metadata if OUT_MANIFEST already exists
let prevById = new Map();
if (fs.existsSync(OUT_MANIFEST)) {
  try {
    const prev = JSON.parse(fs.readFileSync(OUT_MANIFEST, 'utf8'));
    for (const item of prev.items || []) {
      prevById.set(item.recipe_id, item);
    }
  } catch {
    // ignore invalid prior manifest
  }
}

const nowIso = new Date().toISOString();
const counts = {
  pending: 0,
  generated: 0,
  approved: 0,
  failed: 0,
  needs_review: 0,
};

const updatedItems = (baseManifest.items || []).map((item) => {
  const filePath = path.join(ROOT, 'public', item.expected_path);
  const prev = prevById.get(item.recipe_id);
  const exists = fs.existsSync(filePath) && fs.statSync(filePath).size > 0;

  if (!exists) {
    // Never mark an image complete if the physical file does not exist
    const failedStatus = prev?.status === 'failed' ? 'failed' : 'pending';
    counts[failedStatus] += 1;
    return {
      ...item,
      status: failedStatus,
      sha256: null,
      bytes: null,
      width: null,
      height: null,
      provider: prev?.provider ?? null,
      generated_at: null,
      review_notes: prev?.review_notes ?? null,
    };
  }

  const buf = fs.readFileSync(filePath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  let width = 1024;
  let height = 768;
  try {
    const dims = execSync(
      `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=x "${filePath}"`,
      { encoding: 'utf8' }
    ).trim();
    const [w, h] = dims.split('x').map(Number);
    if (w > 0 && h > 0) {
      width = w;
      height = h;
    }
  } catch {
    // fallback if ffprobe unavailable
  }

  const preservedStatus =
    prev?.status === 'approved' || prev?.status === 'needs_review' ? prev.status : 'generated';
  counts[preservedStatus] += 1;

  return {
    ...item,
    status: preservedStatus,
    sha256,
    bytes: buf.length,
    width,
    height,
    provider: prev?.provider || 'aistudio_generate_image',
    generated_at: prev?.generated_at || nowIso,
    review_notes: prev?.review_notes ?? null,
  };
});

const itemMap = new Map(updatedItems.map((it) => [it.recipe_id, it]));

// Update image_status strictly from verified manifest items; never alter title, visual_cue, content, or publication_status
const updatedRecipes = (catalog.recipes || []).map((r) => {
  const manifestItem = itemMap.get(r.recipe_id);
  return {
    ...r,
    image_status: manifestItem ? manifestItem.status : 'pending',
    content: null,
    content_status: 'pending',
    publication_status: 'draft',
  };
});

const catalogOut = {
  ...catalog,
  recipes: updatedRecipes,
};

const manifestOut = {
  ...baseManifest,
  synced_at: nowIso,
  status_counts: counts,
  items: updatedItems,
};

fs.mkdirSync(path.dirname(OUT_CATALOG), { recursive: true });
fs.writeFileSync(OUT_CATALOG, JSON.stringify(catalogOut, null, 2));
fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifestOut, null, 2));

console.log('Synced manifest counts:', counts);
console.log('Wrote:', path.relative(ROOT, OUT_CATALOG), 'and', path.relative(ROOT, OUT_MANIFEST));
