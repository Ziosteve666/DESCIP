/** Registry for the Owner's photo copy job (set by the connected App for an approved Owner only). */
export interface CatalogPhotoSync {
  count(): Promise<number>;
  run(onProgress: (p: { done: number; total: number; failed: number }) => void): Promise<{ done: number; total: number; failed: number }>;
}
let current: CatalogPhotoSync | null = null;
export function setCatalogPhotoSync(next: CatalogPhotoSync | null): void { current = next; }
export function getCatalogPhotoSync(): CatalogPhotoSync | null { return current; }
