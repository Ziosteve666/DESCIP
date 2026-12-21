import { useEffect, useState, useSyncExternalStore } from 'react';
import type { OwnerCatalogExpansionController } from '../../services/auth/ownerCatalogExpansionController';
import type { AuthScope } from '../../services/auth/sessionController';
import { LiquidButton } from '../ui/MotionPrimitives';
import { OwnerCatalogReviewShell } from './OwnerCatalogReviewShell';

type Lang='id'|'en';
type Factory=(scope: AuthScope)=>OwnerCatalogExpansionController;

function Review({store,lang}: {store: OwnerCatalogExpansionController;lang: Lang}) {
  const state=useSyncExternalStore(store.subscribe,store.getSnapshot);
  const copy=lang==='id'? {
    open:'Lihat foto',loading:'Memuat foto…',missing:'Foto belum tersedia.',error:'Foto belum bisa dibaca.',image:'Foto draf resep',
  } : {
    open:'View photo',loading:'Loading photo…',missing:'Photo is not available.',error:'Photo could not be read.',image:'Draft recipe photo',
  };
  const photo=state.photo;
  const accessory=state.selection?.detail.kind==='ready' ? <div className="space-y-2 px-5 pb-5">
    {photo.kind==='ready' ? <img className="h-auto max-h-72 w-full rounded-2xl object-contain"
      src={photo.url} alt={copy.image} /> : <>
      {photo.kind==='missing' && <p role="status" className="text-sm">{copy.missing}</p>}
      {photo.kind==='error' && <p role="status" className="text-sm">{copy.error}</p>}
      <LiquidButton type="button" size="sm" variant="secondary" disabled={photo.kind==='loading'}
        onClick={()=>void store.loadPhoto()}>{photo.kind==='loading'?copy.loading:copy.open}</LiquidButton>
    </>}
  </div> : null;
  return <OwnerCatalogReviewShell lang={lang} state={state.page} selection={state.selection}
    onPage={direction=>void store.page(direction)} onSelect={ref=>void store.select(ref)}
    onClose={()=>store.closeDetail()} onRetry={()=>void store.retry()} detailAccessory={accessory} />;
}

export default function ConnectedCatalogExpansionCard({scope,create,lang}: {
  scope:AuthScope;create:Factory;lang:Lang;
}) {
  const [binding,setBinding]=useState<{scope:AuthScope;create:Factory;store:OwnerCatalogExpansionController}|null>(null);
  useEffect(()=>{
    if (scope.role!=='owner') return;
    const store=create(scope);
    setBinding({scope,create,store});
    void store.start();
    return ()=>store.dispose();
  },[scope,create]);
  // Prevent the old session's state displaying during an effect/mount transition.
  if(scope.role!=='owner'||binding?.scope!==scope||binding.create!==create) return null;
  return <Review store={binding.store} lang={lang} />;
}
