import type { Recipe } from '../types/domain';

const fields = [
  'slug','titleId','titleEn','subtitleId','subtitleEn','country','cuisine','category',
  'durationMinutes','prepMinutes','cookMinutes','difficulty','servings','tableRole',
  'flavors','dietaryTags','allergens','equipment','ingredients','steps',
  'tipsId','tipsEn','alternativesId','alternativesEn',
] as const satisfies readonly (keyof Recipe)[];

export type PersonalRecipeDraftBody = Partial<Pick<Recipe, typeof fields[number]>> &
  ({ titleId: string } | { titleEn: string });

export type PersonalRecipeDraft = Readonly<{
  id: string;
  userId: string;
  status: 'draft';
  body: PersonalRecipeDraftBody;
  createdAt: string;
  updatedAt: string;
}>;
export type DraftSession = Readonly<{
  uid: string;
  generation: number;
  accessToken: string;
  approved: boolean;
}>;
export type DraftTransport = (input: URL, init: RequestInit) => Promise<Response>;
export type DraftCursor = Readonly<{ id: string; updatedAt: string }>;
export type DraftPage = Readonly<{ drafts: readonly PersonalRecipeDraft[]; nextCursor: DraftCursor | null }>;
export type DraftErrorCode = 'session_required' | 'session_changed' | 'invalid_input' |
  'forbidden' | 'not_found' | 'conflict' | 'invalid_response' | 'unavailable' | 'aborted' | 'limit_reached';
export type DraftResult<T> = { ok: true; value: T } | { ok: false; code: DraftErrorCode };
type SignalOptions = { signal?: AbortSignal };
type Existing = { id: string; expectedUpdatedAt: string };

export interface PersonalRecipeDraftRepository {
  list(options?: SignalOptions & { cursor?: DraftCursor; limit?: number }): Promise<DraftResult<DraftPage>>;
  get(id: string, options?: SignalOptions): Promise<DraftResult<PersonalRecipeDraft>>;
  create(body: PersonalRecipeDraftBody, options?: SignalOptions): Promise<DraftResult<PersonalRecipeDraft>>;
  update(input: Existing & { body: PersonalRecipeDraftBody }, options?: SignalOptions): Promise<DraftResult<PersonalRecipeDraft>>;
  delete(input: Existing, options?: SignalOptions): Promise<DraftResult<PersonalRecipeDraft>>;
}

type Config = Readonly<{
  projectUrl: string;
  publishableKey: string;
  currentSession: () => DraftSession | null;
  fetch: DraftTransport;
}>;
type Mode = 'list' | 'get' | 'create' | 'update' | 'delete';
type Request = SignalOptions & {
  mode: Mode;
  id?: string;
  expectedUpdatedAt?: string;
  cursor?: DraftCursor;
  limit?: number;
  body?: unknown;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const PUBLISHABLE = /^sb_publishable_[a-zA-Z0-9_-]{1,190}$/;
const TOKEN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_RESPONSE = 4 * 1024 * 1024;
const select = 'id,user_id,status,body,created_at,updated_at';
const rowFields = new Set(select.split(','));
const allowed = new Set<string>(fields);
const ingredientFields = new Set(['ingredientId','nameId','nameEn','quantity','unit','optional','substituteHintId','substituteHintEn']);
const stepFields = new Set(['id','titleId','titleEn','instructionId','instructionEn','timerSeconds','isPrep','animationType']);
const ok = <T>(value: T): DraftResult<T> => ({ok:true,value});
const fail = (code: DraftErrorCode): {ok:false;code:DraftErrorCode} => ({ok:false,code});
const isUuid = (v: unknown): v is string => typeof v==='string' && UUID.test(v);
const isStamp = (v: unknown): v is string => typeof v==='string' && TIMESTAMP.test(v) && Number.isFinite(Date.parse(v));
const isText = (v: unknown, max: number): v is string => typeof v==='string' && Array.from(v).length<=max;
const isInt = (v: unknown, min: number, max: number): boolean =>
  typeof v==='number' && Number.isInteger(v) && v>=min && v<=max;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v==='object' && v!==null && !Array.isArray(v);
const known = (value: unknown, values: readonly string[]): boolean => typeof value==='string' && values.includes(value);
const onlyKeys = (v: Record<string, unknown>, set: ReadonlySet<string>): boolean => Object.keys(v).every(k=>set.has(k));
const has = (obj: object, key: string) => Object.hasOwn(obj,key);

function validBody(v: unknown): v is PersonalRecipeDraftBody {
  if (!isObject(v)||!onlyKeys(v,allowed)) return false;
  for (const k of ['titleId','titleEn','subtitleId','subtitleEn','country','cuisine','category','slug']) {
    if (has(v,k)&&!isText(v[k],k==='subtitleId'||k==='subtitleEn'?1000:160)) return false;
  }
  if (![v.titleId,v.titleEn].some(s=>typeof s==='string'&&s.trim().length>0)) return false;
  if (has(v,'difficulty')&&!known(v.difficulty,['easy','medium','hard'])) return false;
  if (has(v,'tableRole')&&!known(v.tableRole,['main','soup','side','sambal','staple','drink'])) return false;
  for (const k of ['durationMinutes','prepMinutes','cookMinutes','servings']) {
    if (has(v,k)&&!isInt(v[k],k==='servings'?1:0,k==='servings'?500:10080)) return false;
  }
  for (const k of ['flavors','dietaryTags','allergens','equipment','tipsId','tipsEn','alternativesId','alternativesEn']) {
    if (!has(v,k)) continue;
    const list=v[k];
    if (!Array.isArray(list)||list.length>40||!list.every(i=>isText(i,500))) return false;
  }
  if (has(v,'ingredients')) {
    if (!Array.isArray(v.ingredients)||v.ingredients.length>120) return false;
    for (const i of v.ingredients) {
      if (!isObject(i)||!onlyKeys(i,ingredientFields)) return false;
      if (!isText(i.nameId,160)||!isText(i.nameEn,160)||!isText(i.unit,32)||
          typeof i.quantity!=='number'||!Number.isFinite(i.quantity)||i.quantity<0||i.quantity>100000) return false;
      if (has(i,'optional')&&typeof i.optional!=='boolean') return false;
      if (has(i,'ingredientId')&&(typeof i.ingredientId!=='string'||!/^ing_[a-zA-Z0-9_-]{1,92}$/.test(i.ingredientId))) return false;
      for (const k of ['substituteHintId','substituteHintEn']) if (has(i,k)&&!isText(i[k],500)) return false;
    }
  }
  if (has(v,'steps')) {
    if (!Array.isArray(v.steps)||v.steps.length>80) return false;
    const seen=new Set<string>();
    for (const s of v.steps) {
      if (!isObject(s)||!onlyKeys(s,stepFields)||typeof s.id!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(s.id)||seen.has(s.id)) return false;
      seen.add(s.id);
      if (!isText(s.titleId,160)||!isText(s.titleEn,160)||!isText(s.instructionId,2000)||!isText(s.instructionEn,2000)) return false;
      if (has(s,'timerSeconds')&&!isInt(s.timerSeconds,0,86400)) return false;
      if (has(s,'isPrep')&&typeof s.isPrep!=='boolean') return false;
      if (has(s,'animationType')&&!known(s.animationType,['steam','sizzle','prep','plate'])) return false;
    }
  }
  return true;
}

function parseRow(v: unknown, uid: string, byId?: string): PersonalRecipeDraft | null {
  if (!isObject(v)||!onlyKeys(v,rowFields)||!isUuid(v.id)||(byId!==undefined&&v.id!==byId)||
      v.user_id!==uid||v.status!=='draft'||!isStamp(v.created_at)||!isStamp(v.updated_at)||!validBody(v.body)) return null;
  return {id:v.id,userId:uid,status:'draft',body:v.body,createdAt:v.created_at,updatedAt:v.updated_at};
}

function endpointFor(config: Config): string {
  try {
    const u=new URL(config.projectUrl);
    const loopback=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
    if ((u.protocol!=='https:'&&(u.protocol!=='http:'||!loopback))||
        u.pathname!=='/'||u.search||u.hash||u.username||u.password||
        !PUBLISHABLE.test(config.publishableKey)||typeof config.fetch!=='function'||typeof config.currentSession!=='function') {
      throw new Error();
    }
    return new URL('/rest/v1/personal_recipes',u).href;
  } catch {
    throw new Error('invalid_configuration');
  }
}

function getSession(source: Config['currentSession']): DraftSession | null {
  try {
    const s=source();
    if (!s||!isUuid(s.uid)||!Number.isSafeInteger(s.generation)||s.generation<0||
        typeof s.accessToken!=='string'||s.accessToken.length>8192||!TOKEN.test(s.accessToken)) return null;
    return {uid:s.uid,generation:s.generation,accessToken:s.accessToken,approved:s.approved===true};
  } catch { return null; }
}

export function createPersonalRecipeDraftRepository(config: Config): PersonalRecipeDraftRepository {
  const endpoint=endpointFor(config);
  const fetchDrafts=config.fetch;
  const sessionSource=config.currentSession;
  const key=config.publishableKey;
  async function request<T>(input: Request, project: (rows: PersonalRecipeDraft[]) => DraftResult<T>): Promise<DraftResult<T>> {
    const start = getSession(sessionSource);
    if (!start) return fail('session_required');
    const session: DraftSession = start;
    if (!session.approved) return fail('forbidden');
    function guard() {
      const current=getSession(sessionSource);
      if (!current||current.uid!==session.uid||current.generation!==session.generation||!current.approved) return fail('session_changed');
      if (input.signal?.aborted) return fail('aborted');
      return null;
    }

    const {mode,id,expectedUpdatedAt,cursor,limit}=input;
    const existing=mode==='update'||mode==='delete';
    if (((mode==='get'||existing)&&!isUuid(id))||(existing&&!isStamp(expectedUpdatedAt))) return fail('invalid_input');
    if (mode==='list'&&(!isInt(limit,1,50)||(cursor!==undefined&&(!isUuid(cursor?.id)||!isStamp(cursor.updatedAt))))) return fail('invalid_input');

    let serialized: string | undefined;
    if (mode==='create'||mode==='update') {
      try {
        const clean=JSON.stringify(input.body);
        if (typeof clean!=='string'||new TextEncoder().encode(clean).length>65536||!validBody(JSON.parse(clean))) return fail('invalid_input');
        serialized='{"body":'+clean+'}';
      } catch { return fail('invalid_input'); }
    }
    const url=new URL(endpoint);
    url.searchParams.set('select',select);
    if (mode!=='create') url.searchParams.set('user_id','eq.'+session.uid);
    if (id!==undefined) url.searchParams.set('id','eq.'+id);
    if (existing) url.searchParams.set('updated_at','eq.'+expectedUpdatedAt);
    const limitWithLookahead=mode==='list'&&limit!==undefined?limit+1:1;
    if (mode==='get'||mode==='list') url.searchParams.set('limit',String(limitWithLookahead));
    if (mode==='list') {
      url.searchParams.set('order','updated_at.desc,id.asc');
      if (cursor) url.searchParams.set('or','(updated_at.lt.'+cursor.updatedAt+',and(updated_at.eq.'+cursor.updatedAt+',id.gt.'+cursor.id+'))');
    }
    const method=mode==='create'?'POST':mode==='update'?'PATCH':mode==='delete'?'DELETE':'GET';
    const headers: Record<string,string>={Accept:'application/json',apikey:key,Authorization:'Bearer '+session.accessToken};
    if (serialized!==undefined) headers['Content-Type']='application/json';
    if (method!=='GET') headers.Prefer='return=representation,handling=strict'+(existing?',max-affected=1':'');
    const stale=guard();
    if (stale) return stale;

    try {
      const res=await fetchDrafts(url,{method,headers,body:serialized,signal:input.signal,cache:'no-store',
        credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
      const interrupted=guard();
      if (interrupted) return interrupted;
      if (res.status===401) return fail('session_required');
      if (res.status===403) return fail('forbidden');
      if (res.status===409) return fail('conflict');
      if (res.status>=500||res.status===429) return fail('unavailable');
      if (!res.ok&&res.status!==400&&res.status!==422) return fail('invalid_response');

      const data=await res.text();
      const afterBody=guard();
      if (afterBody) return afterBody;
      if (data.length>MAX_RESPONSE) return fail('invalid_response');
      let parsed: unknown;
      try { parsed=JSON.parse(data); } catch { return fail('invalid_response'); }
      if (!res.ok) {
        // Don't propagate diagnostics, row data or Auth token details from the network.
        if (isObject(parsed)&&parsed.code==='23514') return fail('invalid_input');
        // QA07-R01: the server-side private recipe limit (Owner setting).
        if (isObject(parsed)&&parsed.code==='54000') return fail('limit_reached');
        if (isObject(parsed)&&parsed.code==='PGRST124') return fail('conflict');
        return fail('invalid_response');
      }

      if (!Array.isArray(parsed)||parsed.length>limitWithLookahead) return fail('invalid_response');
      const rows: PersonalRecipeDraft[]=[];
      const ids=new Set<string>();
      for (const raw of parsed) {
        const row=parseRow(raw,session.uid,id);
        if (!row||ids.has(row.id)) return fail('invalid_response');
        ids.add(row.id);
        rows.push(row);
      }
      const beforeReturn = guard();
      if (beforeReturn) return beforeReturn;
      if (rows.length!==0||mode==='list') return project(rows);
      return fail(mode==='get'?'not_found':mode==='create'?'invalid_response':'conflict');
    } catch {
      return guard()??fail('unavailable');
    }
  }
  const one = (input: Request): Promise<DraftResult<PersonalRecipeDraft>> =>
    request(input, (rows) => rows[0] ? ok(rows[0]) : fail('invalid_response'));
  return {
    list(options={}) {
      const limit=options.limit??30;
      return request({mode:'list',limit,cursor:options.cursor,signal:options.signal}, (rows) => {
        const drafts=rows.slice(0,limit);
        const last=drafts[drafts.length-1];
        return ok({drafts,nextCursor:rows.length>limit&&last?{id:last.id,updatedAt:last.updatedAt}:null});
      });
    },
    get: (id,options={}) => one({mode:'get',id,signal:options.signal}),
    create: (body,options={}) => one({mode:'create',body,signal:options.signal}),
    update: (input,options={}) => one({mode:'update',id:input.id,expectedUpdatedAt:input.expectedUpdatedAt,body:input.body,signal:options.signal}),
    delete: (input,options={}) => one({mode:'delete',id:input.id,expectedUpdatedAt:input.expectedUpdatedAt,signal:options.signal}),
  };
}
