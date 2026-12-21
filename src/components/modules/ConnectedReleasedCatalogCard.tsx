import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReleasedCatalogController } from '../../services/auth/releasedCatalogController';
import type { AuthScope } from '../../services/auth/sessionController';
import { LiquidButton } from '../ui/MotionPrimitives';
import { OwnerCatalogReviewShell } from './OwnerCatalogReviewShell';

type Lang = 'id' | 'en';
type Factory = (scope: AuthScope) => ReleasedCatalogController;
const copy = {
  id: { open:'Buka Katalog Resep', close:'Tutup Katalog Resep', load:'Memuat katalog…',
    photo:'Lihat foto', photoLoading:'Memuat foto…', missing:'Foto belum tersedia.', photoError:'Foto belum bisa dibaca.', image:'Foto resep' },
  en: { open:'Open Recipe Catalog', close:'Close Recipe Catalog', load:'Loading catalog…',
    photo:'View photo', photoLoading:'Loading photo…', missing:'Photo is not available.', photoError:'Photo could not be read.', image:'Recipe photo' },
} as const;

function ReleasedView({store,lang}: {store:ReleasedCatalogController;lang: Lang}) {
  const view = useSyncExternalStore(store.subscribe,store.getSnapshot);
  const l = copy[lang];
  const photo = view.photo;
  const accessory = view.selection?.detail.kind !== 'ready' ? null :
    photo.kind === 'ready' ? <img className="w-full h-full object-cover" src={photo.url} alt={l.image} /> :
      <div className="h-full flex flex-col items-center justify-center gap-2 p-5">
        {photo.kind === 'missing' && <p role="status" className="text-sm">{l.missing}</p>}
        {photo.kind === 'error' && <p role="status" className="text-sm">{l.photoError}</p>}
        <LiquidButton type="button" size="sm" variant="secondary" disabled={photo.kind === 'loading'}
          onClick={()=>void store.loadPhoto()}>{photo.kind === 'loading' ? l.photoLoading : l.photo}</LiquidButton>
      </div>;
  return <OwnerCatalogReviewShell presentation="released" lang={lang} state={view.page} selection={view.selection}
    onPage={direction=>void store.page(direction)} onSelect={ref=>void store.select(ref)}
    onClose={()=>store.closeDetail()} onRetry={()=>void store.retry()} detailAccessory={accessory} />;
}

function ScopedCatalog({scope,create,lang}: {scope:AuthScope;create:Factory;lang:Lang}) {
  const [binding,setBinding]=useState<{scope:AuthScope;create:Factory;store:ReleasedCatalogController}|null>(null);
  useEffect(()=>{
    const store=create(scope);
    setBinding({scope,create,store});
    void store.start();
    return ()=>store.dispose();
  },[scope,create]);
  if (binding?.scope!==scope || binding.create!==create) return <p role="status" className="text-sm">{copy[lang].load}</p>;
  return <ReleasedView store={binding.store} lang={lang} />;
}

export default function ConnectedReleasedCatalogCard({scope,create,lang,embedded=false}: {scope:AuthScope;create:Factory;lang:Lang;embedded?:boolean}) {
  const [open,setOpen]=useState(false);
  if (scope.role!=='member' && scope.role!=='owner') return null;
  if (embedded) return <ScopedCatalog scope={scope} create={create} lang={lang} />;
  const l=copy[lang];
  return <div className="space-y-4">
    <LiquidButton type="button" size="sm" variant="secondary" aria-expanded={open}
      onClick={()=>setOpen(v=>!v)}>{open ? l.close : l.open}</LiquidButton>
    {open && <ScopedCatalog scope={scope} create={create} lang={lang} />}
  </div>;
}
