/**
 * Community photo preparation (runs in the browser only after the member picked a file and chose to share it).
 * - checks the real file signature (not just the declared MIME type),
 * - decodes and re-encodes to WebP at a bounded size, which drops EXIF/GPS and every other metadata block,
 * - refuses anything it cannot decode, so an unprocessed original is never uploaded.
 * The server still enforces MIME, size, ownership and quota; this is the privacy and bandwidth layer.
 */
export const PHOTO_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const PHOTO_MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
export const PHOTO_MAX_EDGE = 1280;

export type PhotoKind = 'jpeg' | 'png' | 'webp';

export function sniffImage(b: Uint8Array): PhotoKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  return null;
}

export function fitWithin(w: number, h: number, edge = PHOTO_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export type PhotoPrepError = 'unreadable' | 'too_large' | 'unsupported';

export async function prepareCommunityPhoto(file: File): Promise<{ ok: true; dataUrl: string } | { ok: false; error: PhotoPrepError }> {
  if (file.size === 0 || file.size > PHOTO_MAX_INPUT_BYTES) return { ok: false, error: 'too_large' };
  try {
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (!sniffImage(head)) return { ok: false, error: 'unsupported' };
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { ok: false, error: 'unreadable' };
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    for (const q of [0.82, 0.68, 0.5]) {
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/webp', q));
      if (!blob || blob.type !== 'image/webp') return { ok: false, error: 'unreadable' };
      if (blob.size <= PHOTO_MAX_OUTPUT_BYTES) {
        const dataUrl: string = await new Promise((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => (typeof fr.result === 'string' ? res(fr.result) : rej(new Error('read')));
          fr.onerror = () => rej(new Error('read'));
          fr.readAsDataURL(blob);
        });
        return { ok: true, dataUrl };
      }
    }
    return { ok: false, error: 'too_large' };
  } catch {
    return { ok: false, error: 'unreadable' };
  }
}
