import type { MealPlanEntry, ShoppingListItem } from '../types/domain';

export type PlannerVerifiedSession = Readonly<{
  uid: string;
  generation: number;
  accessToken: string;
  approved: boolean;
}>;
export type PlannerAccountScope = Readonly<{ uid: string; generation: number; signal: AbortSignal }>;
export type PlannerFetch = (url: URL, init: RequestInit) => Promise<Response>;
type Options = Readonly<{ signal?: AbortSignal }>;
type Config = Readonly<{
  projectUrl: string;
  publishableKey: string;
  scope: PlannerAccountScope;
  currentSession: () => PlannerVerifiedSession | null;
  fetch: PlannerFetch;
}>;

export type PlannerFailureCode = 'session_required' | 'session_changed' | 'forbidden' |
  'aborted' | 'invalid_input' | 'invalid_response' | 'conflict' | 'unavailable';
type Failure = { ok: false; code: PlannerFailureCode };
export type PlannerResult<T> = { ok: true; value: T } | Failure;
declare const retryBrand: unique symbol;
export type PlannerRetry = Readonly<{ [retryBrand]: never }>;
export type PlannerSaveResult = PlannerResult<Readonly<{ revision: number }>> |
  { ok: false; code: 'uncertain'; retry?: PlannerRetry };
export type MealWeekSnapshot = Readonly<{ weekStart: string; revision: number; entries: readonly MealPlanEntry[] }>;
export type ShoppingSnapshot = Readonly<{ revision: number; items: readonly ShoppingListItem[] }>;

export interface PlannerShoppingRepository {
  readMealPlanWeek(weekStart: string, options?: Options): Promise<PlannerResult<MealWeekSnapshot>>;
  readShoppingList(options?: Options): Promise<PlannerResult<ShoppingSnapshot>>;
  saveMealPlanWeek(input: {weekStart: string; expectedRevision: number; entries: readonly MealPlanEntry[]},
    options?: Options): Promise<PlannerSaveResult>;
  saveShoppingList(input: {expectedRevision: number; items: readonly ShoppingListItem[]},
    options?: Options): Promise<PlannerSaveResult>;
  retryUncertain(retry: PlannerRetry, options?: Options): Promise<PlannerSaveResult>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const PUBLISHABLE = /^sb_publishable_[A-Za-z0-9_-]{1,190}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const MAX_PAYLOAD = 128 * 1024;
const MAX_READ = 160 * 1024;
const MAX_DIAGNOSTIC = 4096;
const DAY = 86_400_000;
const mealFields = ['id','dateISO','slot','recipeId','servings'];
const shoppingNeed = ['id','nameId','nameEn','quantity','unit','purchased','sourceLabel'];
const shoppingFields = [...shoppingNeed,'ingredientId','quantityBasis','mealPlanWeekStart','mealPlanPurchasedQuantity','excludedByKitchen'];
const mealSelect = 'user_id,week_start,revision,entries';
const shoppingSelect = 'user_id,revision,items';
const slots = ['breakfast','lunch','dinner','snack'];

const ok = <T>(value: T): PlannerResult<T> => ({ok:true,value});
const fail = (code: PlannerFailureCode): Failure => ({ok:false,code});
const record = (v: unknown): v is Record<string,unknown> => typeof v==='object'&&v!==null&&!Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v==='string'&&UUID.test(v);
const tokenId = (v: unknown): v is string => typeof v==='string'&&ID.test(v);
const revision = (v: unknown): v is number => typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=2_147_483_647;
const generation = (v: unknown): v is number => typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const has = (v: object, k: string) => Object.hasOwn(v,k);
const fields = (v: Record<string,unknown>, required: string[], allowed=required) =>
  required.every(k=>has(v,k))&&Object.keys(v).every(k=>allowed.includes(k));
const text = (v: unknown, max: number) => typeof v==='string'&&v.trim().length>0&&
  Array.from(v).length<=max&&!/[\u0000-\u001f\u007f-\u009f]/u.test(v);

function amount(v: unknown, min: number, max: number): boolean {
  if (typeof v!=='number'||!Number.isFinite(v)||v<min||v>max) return false;
  const [mantissa, exponent='0']=String(v).split('e');
  return (mantissa.split('.')[1]?.length??0)-Number(exponent)<=6;
}

// These are date-only calendar keys, not local timestamp conversions.
function dateKey(v: unknown): v is string {
  if (typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'1900-01-01'||v>'2200-12-31') return false;
  const d=new Date(v+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
function monday(v: unknown): v is string {
  return dateKey(v)&&new Date(v+'T00:00:00Z').getUTCDay()===1;
}
function daysFrom(date: string, week: string) {
  return (Date.parse(date+'T00:00:00Z')-Date.parse(week+'T00:00:00Z'))/DAY;
}

function mealEntries(v: unknown, week: string): v is MealPlanEntry[] {
  if (!Array.isArray(v)||v.length>100) return false;
  const ids=new Set<string>();
  for (const item of v) {
    if (!record(item)||!fields(item,mealFields)||!tokenId(item.id)||ids.has(item.id)||
      !dateKey(item.dateISO)||daysFrom(item.dateISO,week)<0||daysFrom(item.dateISO,week)>6||
      typeof item.slot!=='string'||!slots.includes(item.slot)||!tokenId(item.recipeId)||
      !amount(item.servings,1,1000)) return false;
    ids.add(item.id);
  }
  return true;
}
function shoppingItems(v: unknown): v is ShoppingListItem[] {
  if (!Array.isArray(v)||v.length>250) return false;
  const ids=new Set<string>();
  for (const item of v) {
    if (!record(item)||!fields(item,shoppingNeed,shoppingFields)||!tokenId(item.id)||ids.has(item.id)||
      !text(item.nameId,160)||!text(item.nameEn,160)||!text(item.unit,32)||!text(item.sourceLabel,2048)||
      !amount(item.quantity,0,100000)||typeof item.purchased!=='boolean'||
      (has(item,'ingredientId')&&!tokenId(item.ingredientId))||
      (has(item,'excludedByKitchen')&&typeof item.excludedByKitchen!=='boolean')||
      (has(item,'quantityBasis')&&item.quantityBasis!=='raw'&&item.quantityBasis!=='pantry-shortage')||
      (has(item,'mealPlanWeekStart')&&(!monday(item.mealPlanWeekStart)||item.quantityBasis==='pantry-shortage'))||
      (has(item,'mealPlanPurchasedQuantity')&&(!has(item,'mealPlanWeekStart')||!item.purchased||
        !amount(item.mealPlanPurchasedQuantity,0,100000)))) return false;
    ids.add(item.id);
  }
  return true;
}

type Write = Readonly<{ rpc: 'save_meal_plan_week' | 'save_shopping_list'; expected: number; body: string }>;
type Wire = Readonly<{ status: number; data: unknown; parsed: boolean }>;
function writeBody(v: unknown, limit: number, valid: (rows: unknown) => boolean): string | undefined {
  if (!Array.isArray(v)||v.length>limit) return;
  try {
    const serialized=JSON.stringify(v);
    return new TextEncoder().encode(serialized).length<=MAX_PAYLOAD&&valid(JSON.parse(serialized))
      ? serialized : undefined;
  } catch { return; }
}

async function boundedJson(response: Response, max: number, signal: AbortSignal): Promise<Pick<Wire,'data'|'parsed'>> {
  const bad={data:null,parsed:false};
  const limit=Number(response.headers.get('content-length'));
  if (limit>max) { void response.body?.cancel().catch(()=>{}); return bad; }
  const reader=response.body?.getReader();
  if (!reader) return bad;
  try {
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let body='', seen=0;
    while (true) {
      const chunk=await reader.read();
      if (signal.aborted) { void reader.cancel().catch(()=>{}); return bad; }
      if (chunk.done) break;
      seen+=chunk.value.byteLength;
      if (seen>max) { void reader.cancel().catch(()=>{}); return bad; }
      body+=decoder.decode(chunk.value,{stream:true});
    }
    body+=decoder.decode();
    return {data:JSON.parse(body),parsed:true};
  } catch { void reader.cancel().catch(()=>{}); return bad; }
  finally { reader.releaseLock(); }
}

function wireError(output: Wire): PlannerFailureCode | null {
  if (output.status>=200&&output.status<300) return null;
  const code=record(output.data)?output.data.code:undefined;
  if (output.status===401) return 'session_required';
  if (output.status===403||code==='42501') return 'forbidden';
  if (output.status===409||code==='40001') return 'conflict';
  if (code==='22023'||code==='23514'||code==='22P02') return 'invalid_input';
  return output.status===429||output.status===408||output.status>=500 ? 'unavailable' : 'invalid_response';
}

export function createPlannerShoppingRepository(config: Config): PlannerShoppingRepository {
  let origin: string;
  try {
    const url=new URL(config.projectUrl);
    const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if ((url.protocol!=='https:'&&(url.protocol!=='http:'||!local))||url.pathname!=='/'||
      url.search||url.hash||url.username||url.password||!PUBLISHABLE.test(config.publishableKey)||
      !uuid(config.scope.uid)||!generation(config.scope.generation)||!(config.scope.signal instanceof AbortSignal)||
      typeof config.currentSession!=='function'||typeof config.fetch!=='function') throw new Error();
    origin=url.origin;
  } catch { throw new Error('invalid_configuration'); }
  const {uid,generation: boundGeneration,signal: scopeSignal}=config.scope;
  const key=config.publishableKey, source=config.currentSession, transport=config.fetch;
  const attempts=new WeakMap<PlannerRetry,Write>();

  function session(options: Options, inFlight=false): PlannerResult<string> {
    if (scopeSignal.aborted) return fail('session_changed');
    if (options.signal?.aborted) return fail('aborted');
    try {
      const value=source();
      if (!value) return fail(inFlight?'session_changed':'session_required');
      if (value.uid!==uid||value.generation!==boundGeneration) return fail('session_changed');
      if (value.approved!==true) return fail(inFlight?'session_changed':'forbidden');
      return typeof value.accessToken==='string'&&value.accessToken.length<=8192&&TOKEN.test(value.accessToken)
        ? ok(value.accessToken) : fail(inFlight?'session_changed':'session_required');
    } catch { return fail(inFlight?'session_changed':'session_required'); }
  }

  async function exchange(url: URL, options: Options, body?: string): Promise<PlannerResult<Wire>> {
    const before=session(options);
    if (!before.ok) return before;
    const signal=options.signal ? AbortSignal.any([scopeSignal,options.signal]) : scopeSignal;
    const headers: Record<string,string>={Accept:'application/json',apikey:key,Authorization:'Bearer '+before.value};
    if (body!==undefined) headers['Content-Type']='application/json';
    try {
      const response=await transport(url,{method:body===undefined?'GET':'POST',headers,body,signal,
        cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
      let current=session(options,true);
      if (!current.ok) { void response.body?.cancel().catch(()=>{}); return current; }
      const payload=await boundedJson(response, response.ok&&body===undefined?MAX_READ:MAX_DIAGNOSTIC,signal);
      current=session(options,true);
      return current.ok?ok({status:response.status,...payload}):current;
    } catch {
      const current=session(options,true);
      return current.ok?fail('unavailable'):current;
    }
  }

  async function readRows(kind: 'week'|'list', options: Options, week?: string): Promise<PlannerResult<unknown[]>> {
    const url=new URL(kind==='week'?'/rest/v1/meal_plan_weeks':'/rest/v1/user_shopping_lists',origin);
    url.searchParams.set('select',kind==='week'?mealSelect:shoppingSelect);
    url.searchParams.set('user_id','eq.'+uid);
    if (week!==undefined) url.searchParams.set('week_start','eq.'+week);
    url.searchParams.set('limit','1');
    const out=await exchange(url,options);
    if (!out.ok) return out;
    const current=session(options,true);
    if (!current.ok) return current;
    const error=wireError(out.value);
    if (error) return fail(error);
    const rows=out.value.data;
    return out.value.parsed&&Array.isArray(rows)&&rows.length<=1 ? ok(rows) : fail('invalid_response');
  }

  async function save(write: Write, options: Options, retryAllowed: boolean): Promise<PlannerSaveResult> {
    const uncertain=(): PlannerSaveResult=>{
      if (!retryAllowed) return {ok:false,code:'uncertain'};
      const retry=Object.freeze({}) as PlannerRetry;
      attempts.set(retry,write);
      return {ok:false,code:'uncertain',retry};
    };
    const out=await exchange(new URL('/rest/v1/rpc/'+write.rpc,origin),options,write.body);
    if (!out.ok) return out.code==='unavailable'?uncertain():out;
    const current=session(options,true);
    if (!current.ok) return current;
    const error=wireError(out.value);
    if (error) return error==='unavailable'&&out.value.status!==429 ? uncertain() : fail(error);
    const value=out.value.data;
    return out.value.parsed&&revision(value)&&(value===write.expected||value===write.expected+1)
      ? ok({revision:value}) : uncertain();
  }

  return {
    async readMealPlanWeek(weekStart,options={}) {
      if (!monday(weekStart)) return fail('invalid_input');
      const out=await readRows('week',options,weekStart);
      if (!out.ok) return out;
      const current=session(options,true);
      if (!current.ok) return current;
      if (out.value.length===0) return ok({weekStart,revision:0,entries:[]});
      const row=out.value[0];
      return record(row)&&fields(row,mealSelect.split(','))&&row.user_id===uid&&row.week_start===weekStart&&
        revision(row.revision)&&mealEntries(row.entries,weekStart)
        ? ok({weekStart,revision:row.revision,entries:row.entries}) : fail('invalid_response');
    },
    async readShoppingList(options={}) {
      const out=await readRows('list',options);
      if (!out.ok) return out;
      const current=session(options,true);
      if (!current.ok) return current;
      if (out.value.length===0) return ok({revision:0,items:[]});
      const row=out.value[0];
      return record(row)&&fields(row,shoppingSelect.split(','))&&row.user_id===uid&&revision(row.revision)&&shoppingItems(row.items)
        ? ok({revision:row.revision,items:row.items}) : fail('invalid_response');
    },
    async saveMealPlanWeek({weekStart,expectedRevision,entries},options={}) {
      if (!monday(weekStart)||!revision(expectedRevision)) return fail('invalid_input');
      const payload=writeBody(entries,100,v=>mealEntries(v,weekStart));
      if (payload===undefined) return fail('invalid_input');
      return save({rpc:'save_meal_plan_week',expected:expectedRevision,
        body:'{"p_week_start":'+JSON.stringify(weekStart)+',"p_expected_revision":'+expectedRevision+',"p_entries":'+payload+'}'},
      options,true);
    },
    async saveShoppingList({expectedRevision,items},options={}) {
      if (!revision(expectedRevision)) return fail('invalid_input');
      const payload=writeBody(items,250,shoppingItems);
      if (payload===undefined) return fail('invalid_input');
      return save({rpc:'save_shopping_list',expected:expectedRevision,
        body:'{"p_expected_revision":'+expectedRevision+',"p_items":'+payload+'}'},options,true);
    },
    async retryUncertain(retry,options={}) {
      const request=attempts.get(retry);
      if (!request) return fail('invalid_input');
      attempts.delete(retry);
      return save(request,options,false);
    },
  };
}
