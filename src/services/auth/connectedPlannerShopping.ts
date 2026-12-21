import type { MealPlanEntry, ShoppingListItem } from '../../types/domain';
import {
  createPlannerShoppingRepository,
  type MealWeekSnapshot, type PlannerFailureCode, type PlannerFetch, type PlannerResult,
  type PlannerSaveResult, type PlannerShoppingRepository, type ShoppingSnapshot,
} from '../plannerShoppingRepository.ts';
import type { AuthScope, AuthSessionController } from './sessionController';

type Receipt = Readonly<{ revision: number }>;
export type ConnectedSave = PlannerResult<Receipt> | { ok: false; code: 'uncertain' };
export interface ConnectedPlannerShopping {
  loadWeek(scope: AuthScope, week: string, signal: AbortSignal): Promise<PlannerResult<MealWeekSnapshot>>;
  loadShopping(scope: AuthScope, signal: AbortSignal): Promise<PlannerResult<ShoppingSnapshot>>;
  saveWeek(scope: AuthScope, input: { weekStart: string; expectedRevision: number; entries: readonly MealPlanEntry[] },
    signal: AbortSignal): Promise<ConnectedSave>;
  saveShopping(scope: AuthScope, input: { expectedRevision: number; items: readonly ShoppingListItem[] },
    signal: AbortSignal): Promise<ConnectedSave>;
}
export interface PlannerTokenPort {
  getSession(): PromiseLike<unknown>;
  getUser(accessToken: string): PromiseLike<unknown>;
}

const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const record = (v: unknown): v is Record<string,unknown> => typeof v==='object'&&v!==null&&!Array.isArray(v);
const fail = (code: PlannerFailureCode) => ({ok:false,code} as const);

function cachedBearer(raw: unknown, uid: string): string|null {
  if (!record(raw)||raw.error!==null||!record(raw.data)||!record(raw.data.session)) return null;
  const {access_token,user}=raw.data.session;
  return record(user)&&user.id===uid&&typeof access_token==='string'&&access_token.length<=8192&&jwt.test(access_token)
    ? access_token : null;
}
function verifiedOwnBearer(raw: unknown, uid: string) {
  if (!record(raw)||raw.error!==null||!record(raw.data)||!record(raw.data.user)) return false;
  const user=raw.data.user;
  return user.id===uid&&user.is_anonymous===false;
}
async function noRetry(response: Promise<PlannerSaveResult>): Promise<ConnectedSave> {
  const result=await response;
  return !result.ok&&result.code==='uncertain' ? {ok:false,code:'uncertain'} : result;
}

export function createConnectedPlannerShopping(
  config: Readonly<{url:string;publishableKey:string}>,
  provider: PlannerTokenPort,
  auth: Pick<AuthSessionController,'isCurrent'|'subscribe'>,
  transport: PlannerFetch,
): ConnectedPlannerShopping {
  const {url,publishableKey}=config;
  const guard=(scope:AuthScope,signal:AbortSignal): PlannerFailureCode|null =>
    auth.isCurrent(scope) ? signal.aborted?'aborted':null : 'session_changed';

  async function run<R extends {ok:boolean}>(scope:AuthScope,signal:AbortSignal,
    operation:(repository:PlannerShoppingRepository)=>Promise<R>):Promise<R|ReturnType<typeof fail>> {
    const initial=guard(scope,signal);
    if (initial) return fail(initial);
    const lifetime=new AbortController();
    let unsubscribe:(()=>void)|undefined;
    try {
      unsubscribe=auth.subscribe(()=>{ if(!auth.isCurrent(scope)) lifetime.abort(); });
      const afterSubscription=guard(scope,signal);
      if (afterSubscription) return fail(afterSubscription);
      // Cached session values transport the token, but cannot authenticate it.
      const cached=await provider.getSession();
      const afterCache=guard(scope,signal);
      if (afterCache) return fail(afterCache);
      const accessToken=cachedBearer(cached,scope.uid);
      if (accessToken===null) return fail('session_required');
      const verified=await provider.getUser(accessToken);
      const afterVerification=guard(scope,signal);
      if (afterVerification) return fail(afterVerification);
      if (!verifiedOwnBearer(verified,scope.uid)) return fail('forbidden');
      const bound=Object.freeze({ uid:scope.uid,generation:scope.epoch,accessToken,approved:true });
      const repository=createPlannerShoppingRepository({
        projectUrl:url,publishableKey,scope:{uid:scope.uid,generation:scope.epoch,signal:lifetime.signal},
        currentSession:()=>auth.isCurrent(scope)?bound:null,fetch:transport,
      });
      const result=await operation(repository);
      const afterRequest=guard(scope,signal);
      return afterRequest?fail(afterRequest):result;
    } catch {
      return fail(guard(scope,signal)??'unavailable');
    } finally {
      try { unsubscribe?.(); } catch { /* No user data is exposed through provider diagnostics. */ }
      lifetime.abort();
    }
  }

  return {
    loadWeek:(scope,week,signal)=>run(scope,signal,repo=>repo.readMealPlanWeek(week,{signal})),
    loadShopping:(scope,signal)=>run(scope,signal,repo=>repo.readShoppingList({signal})),
    saveWeek:(scope,input,signal)=>run(scope,signal,repo=>noRetry(repo.saveMealPlanWeek(input,{signal}))),
    saveShopping:(scope,input,signal)=>run(scope,signal,repo=>noRetry(repo.saveShoppingList(input,{signal}))),
  };
}
