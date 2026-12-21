import type {
  CatalogReviewPage, CatalogReviewRef, CatalogReviewSelection,
} from '../../components/modules/OwnerCatalogReviewShell';
import {
  ownerCatalogExpansionImageMax, type OwnerCatalogExpansionTransport, type ExpansionPage,
  type ExpansionReadResult,
} from './ownerCatalogExpansionTransport';
import type { AuthScope, AuthSessionController } from './sessionController';

type PhotoView = Readonly<{ kind: 'idle' | 'loading' | 'missing' | 'error' }> |
  Readonly<{ kind: 'ready'; url: string }>;
type Cursor = Readonly<{ after: string | null; previous: readonly (string | null)[] }>;
interface PhotoUrls {
  create(blob: Blob): string;
  revoke(url: string): void;
}
export type OwnerCatalogExpansionView = Readonly<{
  page: CatalogReviewPage;
  selection: CatalogReviewSelection | null;
  photo: PhotoView;
}>;
export interface OwnerCatalogExpansionController {
  subscribe(listener: () => void): () => void;
  getSnapshot(): OwnerCatalogExpansionView;
  start(): Promise<void>;
  page(direction: 'previous' | 'next'): Promise<void>;
  retry(): Promise<void>;
  select(ref: CatalogReviewRef): Promise<void>;
  closeDetail(): void;
  loadPhoto(): Promise<void>;
  dispose(): void;
}
const beginning: Cursor = Object.freeze({ after: null, previous: Object.freeze([]) });
const idle: PhotoView = Object.freeze({ kind:'idle' });
const closed: CatalogReviewPage = Object.freeze({ kind:'closed' });
const err = { ok: false, code: 'unavailable' } as const;

/** An unmounted, exact-scope store consumable by useSyncExternalStore.
 * The future caller owns an instance per approved scope and calls dispose on unmount. */
export function createOwnerCatalogExpansionController(scope: AuthScope,
  auth: Pick<AuthSessionController, 'subscribe' | 'isCurrent'>,
  route: OwnerCatalogExpansionTransport, urls: PhotoUrls): OwnerCatalogExpansionController {
  const observers = new Set<() => void>();
  function scopeCurrent(): boolean {
    try { return scope?.role === 'owner' && auth.isCurrent(scope); }
    catch { return false; }
  }

  let snapshot: OwnerCatalogExpansionView = Object.freeze({
    page: scopeCurrent() ? { kind:'loading' } as const : closed, selection:null, photo:idle,
  });
  let armed = false;
  let disposed = false;
  let forbidden = snapshot.page.kind === 'closed';
  let release: (() => void) | null = null;
  let target: Cursor = beginning;
  let serverPage: Readonly<{ cursor: Cursor; data: ExpansionPage }> | null = null;
  let listWork: AbortController | null = null;
  let detailWork: AbortController | null = null;
  let photoWork: AbortController | null = null;
  let ownedUrl: string | null = null;

  function publish(next: OwnerCatalogExpansionView) {
    snapshot = Object.freeze(next);
    for (const observer of observers) { try { observer(); } catch { /* One observer cannot block cleanup. */ } }
  }

  function revoke(url: string): void {
    try { urls.revoke(url); } catch { /* The inaccessible prior URL must not be shown again. */ }
  }

  function stopPhoto() {
    const previousWork = photoWork;
    photoWork = null;
    previousWork?.abort();
    if (ownedUrl !== null) {
      const previous = ownedUrl;
      ownedUrl = null;
      revoke(previous);
    }
  }

  function dropSelected() {
    const previousWork = detailWork;
    detailWork = null;
    previousWork?.abort();
    stopPhoto();
  }

  function lock() {
    forbidden = true;
    const previousWork = listWork;
    listWork = null;
    previousWork?.abort();
    dropSelected();
    serverPage = null;
    target = beginning;
    if (snapshot.page.kind !== 'closed') publish({ page:closed, selection:null, photo:idle });
  }

  function authorized(): boolean {
    if (disposed || forbidden) return false;
    if (scopeCurrent()) return true;
    lock();
    return false;
  }

  async function result<T>(operation: () => Promise<ExpansionReadResult<T>>): Promise<ExpansionReadResult<T>> {
    try { return await operation(); } catch { return err; }
  }

  async function readPage(cursor: Cursor) {
    if (!authorized()) return;
    const previousWork = listWork;
    const call = new AbortController();
    listWork = call;
    previousWork?.abort();
    dropSelected();
    serverPage = null;
    target = cursor;
    publish({ page:{kind:'loading'}, selection:null, photo:idle });
    if (listWork !== call || call.signal.aborted || !authorized()) return;
    const answer = await result(() => route.readPage(scope,cursor.after,call.signal));
    if (listWork !== call || call.signal.aborted || !authorized()) return;
    listWork = null;
    if (!answer.ok) {
      if (answer.code === 'denied') { lock(); return; }
      if (answer.code === 'stale') target = beginning;
      publish({ page:{kind:'error'}, selection:null, photo:idle });
      return;
    }
    serverPage = { cursor, data: answer.value };
    publish({ page:{kind:'ready',rows:answer.value.rows, pageNumber:cursor.previous.length+1,
      canPrevious:cursor.previous.length > 0, canNext:answer.value.next !== null}, selection:null, photo:idle });
  }

  return {
    subscribe(listener) {
      if (disposed) return () => {};
      observers.add(listener);
      return () => { observers.delete(listener); };
    },
    getSnapshot: () => snapshot,
    async start() {
      if (armed || !authorized()) return;
      armed = true;
      try {
        release = auth.subscribe(() => { if (!scopeCurrent()) lock(); });
      } catch { lock(); return; }
      await readPage(beginning);
    },
    async page(direction) {
      if (!authorized() || !serverPage || snapshot.page.kind !== 'ready') return;
      const { cursor, data } = serverPage;
      if (direction === 'next' && data.next !== null) {
        await readPage({ after:data.next, previous:[...cursor.previous,cursor.after] });
      } else if (direction === 'previous' && cursor.previous.length > 0) {
        await readPage({ after:cursor.previous.at(-1) ?? null, previous:cursor.previous.slice(0,-1) });
      }
    },
    async retry() {
      if (authorized() && armed && snapshot.page.kind === 'error') await readPage(target);
    },
    async select(ref) {
      if (!authorized() || !serverPage || snapshot.page.kind !== 'ready' || ref.revision !== undefined ||
          !serverPage.data.rows.some(r=>r.recipeId===ref.recipeId)) return;
      const selected: CatalogReviewRef = { recipeId:ref.recipeId };
      dropSelected();
      const call = new AbortController();
      detailWork = call;
      publish({ ...snapshot, selection:{ref:selected,detail:{kind:'loading'}}, photo:idle });
      if (detailWork !== call || call.signal.aborted || !authorized()) return;
      const answer = await result(() => route.readDetail(scope,selected.recipeId,call.signal));
      if (detailWork !== call || call.signal.aborted || !authorized()) return;
      detailWork = null;
      if (!answer.ok) {
        if (answer.code === 'denied') { lock(); return; }
        publish({ ...snapshot, selection:{ref:selected,detail:{kind:answer.code==='missing'?'missing':'error'}} });
        return;
      }
      const detail = answer.value.recipeId === selected.recipeId && answer.value.revision === undefined
        ? { kind:'ready', item:answer.value } as const : { kind:'error' } as const;
      publish({ ...snapshot, selection:{ref:selected,detail} });
    },
    closeDetail() {
      dropSelected();
      if (snapshot.selection !== null || snapshot.photo.kind !== 'idle') {
        publish({ ...snapshot, selection:null, photo:idle });
      }
    },
    async loadPhoto() {
      if (!authorized() || !snapshot.selection || snapshot.selection.detail.kind !== 'ready' ||
          photoWork || snapshot.photo.kind === 'ready') return;
      const selected = snapshot.selection.ref;
      const call = new AbortController();
      photoWork = call;
      publish({ ...snapshot, photo:{kind:'loading'} });
      if (photoWork !== call || call.signal.aborted || !authorized()) return;
      const answer = await result(() => route.readImage(scope,selected.recipeId,call.signal));
      if (photoWork !== call || call.signal.aborted || !authorized() || snapshot.selection?.ref !== selected) return;
      if (!answer.ok) {
        photoWork = null;
        if (answer.code === 'denied') { lock(); return; }
        publish({ ...snapshot, photo:{kind:answer.code==='missing'?'missing':'error'} });
        return;
      }
      if (answer.value.type !== 'image/webp' || answer.value.size < 12 || answer.value.size > ownerCatalogExpansionImageMax) {
        photoWork = null;
        publish({ ...snapshot, photo:{kind:'error'} });
        return;
      }
      let url: string;
      try { url = urls.create(answer.value); } catch {
        if (photoWork === call && authorized() && snapshot.selection?.ref === selected) {
          photoWork = null;
          publish({ ...snapshot, photo:{kind:'error'} });
        }
        return;
      }
      if (photoWork !== call || call.signal.aborted || !authorized() || snapshot.selection?.ref !== selected) {
        if (url.startsWith('blob:')) revoke(url);
        return;
      }
      photoWork = null;
      if (!url.startsWith('blob:')) {
        publish({ ...snapshot, photo:{kind:'error'} });
        return;
      }
      ownedUrl = url;
      publish({ ...snapshot, photo:{kind:'ready',url} });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      try { release?.(); } finally {
        release = null;
        lock();
      }
      observers.clear();
    },
  };
}
