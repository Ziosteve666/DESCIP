import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { MealPlanEntry, ShoppingListItem } from '../../types/domain';
import type { AuthScope } from '../../services/auth/sessionController';
import type { ConnectedPlannerShopping } from '../../services/auth/connectedPlannerShopping';
import type { PlannerFailureCode } from '../../services/plannerShoppingRepository';
import {
  emptyPlanningArea, receivePlanningRead, replacePlanningRows, dirtyPlanning, canSavePlanning,
  acceptPlanningComparison, requirePlanningReload, commitPlanningRevision, planningPage,
  planningDifference, type PlanningArea,
} from '../../services/auth/plannerWorkspaceState';

type Lang='id'|'en';
type Area='meal'|'shopping';
// These optional wire fields predate their declaration in the connected UI DTO.
// Preserve them when toggling a weekly purchase; do not widen the base domain.
type ConnectedShoppingItem=ShoppingListItem&{mealPlanWeekStart?:string;mealPlanPurchasedQuantity?:number};
type Notice=PlannerFailureCode|'uncertain'|'loaded'|'saved';
type Props={scope:AuthScope;planner:ConnectedPlannerShopping;lang:Lang};
const slots:MealPlanEntry['slot'][]=['breakfast','lunch','dinner','snack'];
const copy={
  id:{
    title:'Rencana Makan & Belanja',week:'Awal minggu (Senin)',meal:'Rencana makan',shop:'Daftar belanja',
    load:'Muat dari server',compare:'Muat ulang / bandingkan',save:'Simpan eksplisit',use:'Pakai versi server',
    discard:'Buang edit lokal',empty:'Belum ada item.',unloaded:'Belum dimuat. Tidak ada data contoh.',
    revision:'Revisi',server:'Revisi server',local:'Item lokal',rows:'item',difference:'ID item yang berbeda',
    add:'Tambah lokal',remove:'Hapus lokal',recipe:'ID resep',date:'Tanggal',slot:'Waktu makan',
    servings:'Porsi',nameId:'Nama item',nameEn:'Nama Inggris (opsional)',quantity:'Jumlah',unit:'Satuan',
    bought:'Sudah dibeli',previous:'Sebelumnya',next:'Berikutnya',busy:'Sedang memeriksa…',
    help:'Muat, edit, lalu simpan. Rencana minggu dan daftar belanja disimpan terpisah.',
    conflict:'Data di server berubah. Muat ulang untuk membandingkan sebelum menyimpan lagi.',
    uncertain:'Simpan belum terkonfirmasi. Muat ulang untuk memeriksa hasilnya.',
    forbidden:'Akses tidak tersedia untuk akun ini.',session_required:'Masuk kembali untuk melanjutkan.',
    session_changed:'Sesi sudah berubah. Data lama tidak ditampilkan.',aborted:'Permintaan dibatalkan.',
    invalid_input:'Periksa minggu, ID, dan jumlah sebelum melanjutkan.',
    invalid_response:'Balasan server tidak bisa diverifikasi.',unavailable:'Server belum bisa dijangkau.',
    loaded:'Versi server sudah diperiksa.',saved:'Server mengonfirmasi simpan.',
    breakfast:'Sarapan',lunch:'Makan siang',dinner:'Makan malam',snack:'Camilan',
  },
  en:{
    title:'Meal Plan & Shopping',week:'Week start (Monday)',meal:'Meal plan',shop:'Shopping list',
    load:'Load from server',compare:'Reload / compare',save:'Save explicitly',use:'Use server version',
    discard:'Discard local edits',empty:'No items yet.',unloaded:'Not loaded. There is no demo data.',
    revision:'Revision',server:'Server revision',local:'Local items',rows:'items',difference:'Changed item IDs',
    add:'Add locally',remove:'Remove locally',recipe:'Recipe ID',date:'Date',slot:'Meal slot',
    servings:'Servings',nameId:'Item name',nameEn:'English name (optional)',quantity:'Quantity',unit:'Unit',
    bought:'Purchased',previous:'Previous',next:'Next',busy:'Checking…',
    help:'Load, edit, and save. A meal week and a shopping list are saved separately.',
    conflict:'The server version changed. Reload to compare before saving again.',
    uncertain:'Saving is not confirmed. Reload to check the result.',
    forbidden:'Access is not available for this account.',session_required:'Sign in again to continue.',
    session_changed:'The session changed. Old data is not displayed.',aborted:'The request was canceled.',
    invalid_input:'Check the week, IDs and quantities before continuing.',
    invalid_response:'The server response could not be verified.',unavailable:'The server is not available.',
    loaded:'The server version was checked.',saved:'The server confirmed the save.',
    breakfast:'Breakfast',lunch:'Lunch',dinner:'Dinner',snack:'Snack',
  },
} as const;
const button='rounded-xl border border-[#73967B]/55 px-3 py-2 text-sm font-semibold disabled:opacity-45';
const input='rounded-lg border border-[#73967B]/55 bg-transparent px-2 py-1 text-sm min-w-0 max-w-full';
const box='rounded-2xl border border-[#73967B]/30 p-3 space-y-3';
const primary=button+' bg-[#304B3B] text-[#FAF8F2]';
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const iso=(date:Date)=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
function mondayLocal() {
  const d=new Date();
  d.setDate(d.getDate()-(d.getDay()+6)%7);
  return iso(d);
}
function weekDays(week:string):string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return [];
  const day=new Date(week+'T00:00:00Z');
  if (!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==week||day.getUTCDay()!==1) return [];
  return Array.from({length:7},(_,offset)=>new Date(day.getTime()+86_400_000*offset).toISOString().slice(0,10));
}
function securityFailure(code:Notice) {
  return code==='session_required'||code==='session_changed'||code==='forbidden';
}

function CompareArea<T extends {id:string}>({area,accept,lang,disabled}:{
  area:PlanningArea<T>;accept:()=>void;lang:Lang;disabled:boolean;
}) {
  if (!area.comparison) return null;
  const t=copy[lang], ids=planningDifference(area.rows,area.comparison.rows);
  return <div className="border border-[#73967B]/50 bg-[#73967B]/10 rounded-xl p-3 space-y-2">
    <p>{t.server} {area.comparison.revision} · {area.comparison.rows.length} {t.rows} · {t.local} {area.rows.length}</p>
    {ids.length>0&&<p className="text-xs break-all">{t.difference} ({ids.length}): {ids.slice(0,12).join(', ')}</p>}
    <button type="button" className={button} disabled={disabled} onClick={accept}>{t.use}</button>
  </div>;
}
function PageButtons({page,last,change,lang}:{
  page:number;last:number;change:(page:number)=>void;lang:Lang;
}) {
  if (last===0) return null;
  return <div className="flex flex-wrap gap-2 items-center text-sm">
    <button type="button" className={button} disabled={page===0} onClick={()=>change(page-1)}>{copy[lang].previous}</button>
    <span aria-live="polite">{page+1}/{last+1}</span>
    <button type="button" className={button} disabled={page===last} onClick={()=>change(page+1)}>{copy[lang].next}</button>
  </div>;
}

function ScopedPlannerShoppingCard({scope,planner,lang}:Props) {
  const t=copy[lang];
  const [week,setWeek]=useState(mondayLocal);
  const [meal,setMeal]=useState(emptyPlanningArea<MealPlanEntry>);
  const [shopping,setShopping]=useState(emptyPlanningArea<ConnectedShoppingItem>);
  const [busy,setBusy]=useState<Area|null>(null);
  const [notice,setNotice]=useState<Notice|null>(null);
  const [mealPage,setMealPage]=useState(0);
  const [shopPage,setShopPage]=useState(0);
  const inFlight=useRef<AbortController|null>(null);
  const counter=useRef(0);
  const days=weekDays(week);
  const meals=planningPage(meal.rows,mealPage);
  const purchases=planningPage(shopping.rows,shopPage);

  useEffect(()=>()=>{inFlight.current?.abort();inFlight.current=null;},[]);

  function say(code:Notice) {
    if (securityFailure(code)) {
      setMeal(emptyPlanningArea());setShopping(emptyPlanningArea());
      setMealPage(0);setShopPage(0);
    }
    setNotice(code);
  }

  async function act(area:Area,run:(signal:AbortSignal)=>Promise<void>) {
    if (inFlight.current) return;
    const operation=new AbortController();
    inFlight.current=operation;
    setBusy(area);setNotice(null);
    try { await run(operation.signal); }
    catch { if (!operation.signal.aborted) say('unavailable'); }
    finally {
      if (inFlight.current===operation) {
        inFlight.current=null;
        if (!operation.signal.aborted) setBusy(null);
      }
    }
  }

  function load(area:Area) {
    if (area==='meal'&&!days.length) {say('invalid_input');return;}
    void act(area,async signal=>{
      if (area==='meal') {
        const result=await planner.loadWeek(scope,week,signal);
        if (signal.aborted) return;
        if (!result.ok) return say(result.code);
        setMeal(prev=>receivePlanningRead(prev,{revision:result.value.revision,rows:result.value.entries}));
      } else {
        const result=await planner.loadShopping(scope,signal);
        if (signal.aborted) return;
        if (!result.ok) return say(result.code);
        setShopping(prev=>receivePlanningRead(prev,{revision:result.value.revision,rows:result.value.items}));
      }
      say('loaded');
    });
  }

  function save(area:Area) {
    void act(area,async signal=>{
      if (area==='meal') {
        if (!meal.base||!canSavePlanning(meal)) return;
        const result=await planner.saveWeek(scope,{weekStart:week,expectedRevision:meal.base.revision,entries:meal.rows},signal);
        if (signal.aborted) return;
        if (!result.ok) {
          if (result.code==='conflict'||result.code==='uncertain') setMeal(requirePlanningReload);
          return say(result.code);
        }
        setMeal(prev=>commitPlanningRevision(prev,result.value.revision));
      } else {
        if (!shopping.base||!canSavePlanning(shopping)) return;
        const result=await planner.saveShopping(scope,{expectedRevision:shopping.base.revision,items:shopping.rows},signal);
        if (signal.aborted) return;
        if (!result.ok) {
          if (result.code==='conflict'||result.code==='uncertain') setShopping(requirePlanningReload);
          return say(result.code);
        }
        setShopping(prev=>commitPlanningRevision(prev,result.value.revision));
      }
      say('saved');
    });
  }

  function nextId<T extends {id:string}>(prefix:string,area:PlanningArea<T>) {
    const stem=prefix+'_'+String(area.base?.revision??0)+'_';
    let id=stem+String(++counter.current);
    while (area.rows.some(row=>row.id===id)) id=stem+String(++counter.current);
    return id;
  }

  function addMeal(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy||!meal.base||meal.reload) return;
    const data=new FormData(event.currentTarget);
    const dateISO=String(data.get('day')??''), slot=String(data.get('slot')??'') as MealPlanEntry['slot'];
    const recipeId=String(data.get('recipe')??'').trim(), servings=Number(data.get('servings'));
    if (!days.includes(dateISO)||!slots.includes(slot)||!idPattern.test(recipeId)||
      !Number.isInteger(servings)||servings<1||servings>1000||meal.rows.length>=100) return say('invalid_input');
    const entry={id:nextId('mp_'+week,meal),dateISO,slot,recipeId,servings};
    setMeal(prev=>replacePlanningRows(prev,[...prev.rows,entry]));
    setMealPage(Math.floor(meal.rows.length/12));setNotice(null);event.currentTarget.reset();
  }

  function addShopping(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy||!shopping.base||shopping.reload) return;
    const data=new FormData(event.currentTarget);
    const nameId=String(data.get('name')??'').trim(),nameEn=String(data.get('name-en')??'').trim()||nameId;
    const quantity=Number(data.get('quantity')),unit=String(data.get('unit')??'').trim();
    if (!nameId||nameId.length>160||nameEn.length>160||!unit||unit.length>32||
      !Number.isFinite(quantity)||quantity<0||quantity>100000||shopping.rows.length>=250) return say('invalid_input');
    const entry={id:nextId('shop',shopping),nameId,nameEn,quantity,unit,purchased:false,sourceLabel:'Manual'};
    setShopping(prev=>replacePlanningRows(prev,[...prev.rows,entry]));
    setShopPage(Math.floor(shopping.rows.length/12));setNotice(null);event.currentTarget.reset();
  }

  return <section aria-label={t.title} className="space-y-4 text-sm">
    <p>{t.help}</p>
    {busy&&<p role="status">{t.busy}</p>}
    {notice&&<p role={notice==='loaded'||notice==='saved'?'status':'alert'}>{t[notice]}</p>}
    <section className={box} aria-label={t.meal}>
      <h3 className="font-semibold">{t.meal}</h3>
      <label className="flex flex-wrap gap-2 items-center">{t.week}
        <input className={input} type="date" value={week} min="1900-01-01" max="2200-12-31" step={7}
          disabled={Boolean(busy)||dirtyPlanning(meal)}
          onChange={event=>{setWeek(event.target.value);setMeal(emptyPlanningArea());setMealPage(0);setNotice(null);}} />
      </label>
      <div className="flex gap-2 flex-wrap">
        <button type="button" className={button} disabled={Boolean(busy)||!days.length} onClick={()=>load('meal')}>
          {meal.base?t.compare:t.load}
        </button>
        <button type="button" className={primary} disabled={Boolean(busy)||!canSavePlanning(meal)} onClick={()=>save('meal')}>{t.save}</button>
        {meal.base&&dirtyPlanning(meal)&&!meal.reload&&
          <button type="button" className={button} disabled={Boolean(busy)} onClick={()=>{
            setMeal(receivePlanningRead(emptyPlanningArea(),meal.base!));setMealPage(0);setNotice(null);
          }}>{t.discard}</button>}
      </div>
      <CompareArea area={meal} lang={lang} disabled={Boolean(busy)}
        accept={()=>{setMeal(acceptPlanningComparison);setMealPage(0);setNotice(null);}} />
      {!meal.base?<p>{t.unloaded}</p>:<>
        <p>{t.revision} {meal.base.revision} · {meal.rows.length} {t.rows}</p>
        {!meal.rows.length&&<p>{t.empty}</p>}
        <ol className="space-y-1">{meals.rows.map(entry=><li className="flex justify-between gap-2 items-center" key={entry.id}>
          <span className="break-all">{entry.dateISO} · {t[entry.slot]} · {entry.recipeId} · {entry.servings} {t.servings}</span>
          <button type="button" className={button} disabled={Boolean(busy)||meal.reload}
            onClick={()=>{setMeal(prev=>replacePlanningRows(prev,prev.rows.filter(x=>x.id!==entry.id)));setNotice(null);}}>{t.remove}</button>
        </li>)}</ol>
        <PageButtons page={meals.page} last={meals.last} change={setMealPage} lang={lang} />
        <form key={week} onSubmit={addMeal}>
          <fieldset disabled={Boolean(busy)||meal.reload} className="grid grid-cols-2 gap-2">
            <label className="grid">{t.recipe}<input name="recipe" className={input} required maxLength={128}/></label>
            <label className="grid">{t.date}<select name="day" className={input} required>
              {days.map(day=><option key={day}>{day}</option>)}
            </select></label>
            <label className="grid">{t.slot}<select name="slot" className={input}>
              {slots.map(slot=><option value={slot} key={slot}>{t[slot]}</option>)}
            </select></label>
            <label className="grid">{t.servings}<input name="servings" className={input} type="number" min={1} max={1000} defaultValue={1} required/></label>
            <button type="submit" className={button}>{t.add}</button>
          </fieldset>
        </form>
      </>}
    </section>
    <section className={box} aria-label={t.shop}>
      <h3 className="font-semibold">{t.shop}</h3>
      <div className="flex gap-2 flex-wrap">
        <button type="button" className={button} disabled={Boolean(busy)} onClick={()=>load('shopping')}>
          {shopping.base?t.compare:t.load}
        </button>
        <button type="button" className={primary} disabled={Boolean(busy)||!canSavePlanning(shopping)} onClick={()=>save('shopping')}>{t.save}</button>
      </div>
      <CompareArea area={shopping} lang={lang} disabled={Boolean(busy)}
        accept={()=>{setShopping(acceptPlanningComparison);setShopPage(0);setNotice(null);}} />
      {!shopping.base?<p>{t.unloaded}</p>:<>
        <p>{t.revision} {shopping.base.revision} · {shopping.rows.length} {t.rows}</p>
        {!shopping.rows.length&&<p>{t.empty}</p>}
        <ol className="space-y-1">{purchases.rows.map(entry=><li className="flex justify-between gap-2 items-center" key={entry.id}>
          <label className="flex gap-2 items-center min-w-0">
            <input type="checkbox" aria-label={t.bought+' '+(lang==='id'?entry.nameId:entry.nameEn)}
              checked={entry.purchased} disabled={Boolean(busy)||shopping.reload}
              onChange={event=>{
                const purchased=event.target.checked;
                setShopping(prev=>replacePlanningRows(prev,prev.rows.map(x=>x.id!==entry.id?x:x.mealPlanWeekStart
                  ?{...x,purchased,mealPlanPurchasedQuantity:purchased?x.quantity:undefined}:{...x,purchased})));
                setNotice(null);
              }}/>
            <span className="break-words">{lang==='id'?entry.nameId:entry.nameEn} · {entry.quantity} {entry.unit}</span>
          </label>
          <button type="button" className={button} disabled={Boolean(busy)||shopping.reload}
            onClick={()=>{setShopping(prev=>replacePlanningRows(prev,prev.rows.filter(x=>x.id!==entry.id)));setNotice(null);}}>{t.remove}</button>
        </li>)}</ol>
        <PageButtons page={purchases.page} last={purchases.last} change={setShopPage} lang={lang}/>
        <form onSubmit={addShopping}>
          <fieldset disabled={Boolean(busy)||shopping.reload} className="grid grid-cols-2 gap-2">
            <label className="grid">{t.nameId}<input name="name" className={input} maxLength={160} required/></label>
            <label className="grid">{t.nameEn}<input name="name-en" className={input} maxLength={160}/></label>
            <label className="grid">{t.quantity}<input name="quantity" className={input} type="number" step="0.000001" min={0} max={100000} defaultValue={1} required/></label>
            <label className="grid">{t.unit}<input name="unit" className={input} maxLength={32} defaultValue="pcs" required/></label>
            <button type="submit" className={button}>{t.add}</button>
          </fieldset>
        </form>
      </>}
    </section>
  </section>;
}

export function ConnectedPlannerShoppingCard(props:Props) {
  return <ScopedPlannerShoppingCard key={props.scope.uid+':'+props.scope.epoch} {...props}/>;
}
