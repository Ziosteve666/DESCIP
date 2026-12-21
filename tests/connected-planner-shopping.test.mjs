import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnectedPlannerShopping } from '../src/services/auth/connectedPlannerShopping.ts';
import { emptyPlanningArea, receivePlanningRead, replacePlanningRows, acceptPlanningComparison,
  commitPlanningRevision, requirePlanningReload, canSavePlanning, planningPage, planningDifference }
  from '../src/services/auth/plannerWorkspaceState.ts';

const a='50000000-0000-4000-8000-000000000001', b='50000000-0000-4000-8000-000000000002';
const scope={uid:a,epoch:7,role:'member'}, week='2026-12-14', token='synthetic.planner.token';
const plan={id:'m1',dateISO:'2026-12-15',slot:'breakfast',recipeId:'IDN-0190',servings:2};
const item={id:'s1',nameId:'Beras',nameEn:'Rice',quantity:2,unit:'kg',purchased:false,sourceLabel:'Manual'};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};}

function fixture(responses=[],providerOverride={}) {
  const authCalls=[], requests=[], listeners=new Set();
  let current=scope;
  const controller={isCurrent(candidate){return candidate===current;},
    subscribe(cb){listeners.add(cb);return ()=>listeners.delete(cb);}};
  const provider={
    async getSession(){authCalls.push('cached');return {error:null,data:{session:{user:{id:a},access_token:token}}};},
    async getUser(actual){authCalls.push(actual);return {error:null,data:{user:{id:a,is_anonymous:false}}};},
    ...providerOverride,
  };
  const runtime=createConnectedPlannerShopping({url:'https://descip.example.invalid',publishableKey:'sb_publishable_synthetic_only'},
    provider,controller,(url,init)=>{
      requests.push({url,init});
      const next=responses.shift();
      if(!next)throw new Error('unexpected transport');
      return Promise.resolve(typeof next==='function'?next():next);
    });
  return {runtime,authCalls,requests,listeners,
    switchTo(next){current=next; for(const listener of listeners)listener();}};
}

test('constructing the connected runtime starts no Auth check, reads or writes',()=>{
  const h=fixture();
  assert.deepEqual(h.authCalls,[]);
  assert.deepEqual(h.requests,[]);
  assert.equal(h.listeners.size,0);
});

test('selected week load verifies the exact cached bearer then performs one scoped bounded query',async()=>{
  const h=fixture([json([{user_id:a,week_start:week,revision:2,entries:[plan]}])]);
  const out=await h.runtime.loadWeek(scope,week,new AbortController().signal);
  assert.deepEqual(out,{ok:true,value:{weekStart:week,revision:2,entries:[plan]}});
  assert.deepEqual(h.authCalls,['cached',token]);
  assert.equal(h.requests[0].url.searchParams.get('user_id'),'eq.'+a);
  assert.equal(h.requests[0].url.searchParams.get('week_start'),'eq.'+week);
  assert.equal(h.requests[0].url.searchParams.get('limit'),'1');
  assert.equal(new Headers(h.requests[0].init.headers).get('authorization'),'Bearer '+token);
  assert.equal(h.listeners.size,0);
});

test('only explicit shopping save sends one RPC, with a verified bearer and no client owner field',async()=>{
  const h=fixture([json(1)]);
  const out=await h.runtime.saveShopping(scope,{expectedRevision:0,items:[item]},new AbortController().signal);
  assert.deepEqual(out,{ok:true,value:{revision:1}});
  assert.equal(h.requests.length,1);
  assert.equal(h.requests[0].url.pathname,'/rest/v1/rpc/save_shopping_list');
  assert.deepEqual(JSON.parse(h.requests[0].init.body),{p_expected_revision:0,p_items:[item]});
  assert.deepEqual(h.authCalls,['cached',token]);
});

test('wrong cached or server-verified account cannot read or save with another account token',async()=>{
  for(const overrides of [
    {getSession:async()=>({error:null,data:{session:{user:{id:b},access_token:token}}})},
    {getUser:async()=>({error:null,data:{user:{id:b,is_anonymous:false}}})},
    {getUser:async()=>({error:null,data:{user:{id:a,is_anonymous:true}}})},
  ]){
    const h=fixture([],overrides);
    const out=await h.runtime.saveWeek(scope,{weekStart:week,expectedRevision:0,entries:[plan]},new AbortController().signal);
    assert.ok(['session_required','forbidden'].includes(out.code));
    assert.equal(h.requests.length,0);
  }
});

test('account or same-UID epoch changes before bearer verification do not reach Data API',async()=>{
  const waiting=deferred(), began=deferred();
  const h=fixture([],{getUser(){began.resolve();return waiting.promise;}});
  const loading=h.runtime.loadShopping(scope,new AbortController().signal);
  await began.promise;
  h.switchTo({...scope,epoch:8});
  waiting.resolve({error:null,data:{user:{id:a,is_anonymous:false}}});
  assert.deepEqual(await loading,{ok:false,code:'session_changed'});
  assert.equal(h.requests.length,0);
  assert.equal(h.listeners.size,0);
});

test('switching scope aborts a live request and a late old-account response cannot escape',async()=>{
  const waiting=deferred(), began=deferred();
  const h=fixture([()=>{began.resolve();return waiting.promise;}]);
  const loading=h.runtime.loadShopping(scope,new AbortController().signal);
  await began.promise;
  h.switchTo({uid:b,epoch:8,role:'member'});
  assert.equal(h.requests[0].init.signal.aborted,true);
  waiting.resolve(json([{user_id:a,revision:3,items:[item]}]));
  assert.deepEqual(await loading,{ok:false,code:'session_changed'});
  assert.equal(h.listeners.size,0);
});

test('conflict and ambiguous write results remain typed and never auto-read, retry or rebase',async()=>{
  const h=fixture([json({code:'40001',message:'provider internals'},500),json({},502)]);
  const signal=new AbortController().signal;
  assert.deepEqual(await h.runtime.saveWeek(scope,{weekStart:week,expectedRevision:3,entries:[plan]},signal),
    {ok:false,code:'conflict'});
  assert.deepEqual(await h.runtime.saveShopping(scope,{expectedRevision:3,items:[item]},signal),
    {ok:false,code:'uncertain'});
  assert.equal(h.requests.length,2);
});

test('editor cannot save before explicit load, nor save unchanged batch',()=>{
  let area=emptyPlanningArea();
  assert.equal(canSavePlanning(area),false);
  area=receivePlanningRead(area,{revision:0,rows:[]});
  assert.equal(canSavePlanning(area),false);
  area=replacePlanningRows(area,[plan]);
  assert.equal(canSavePlanning(area),true);
  area=commitPlanningRevision(area,1);
  assert.equal(canSavePlanning(area),false);
  assert.deepEqual(area.base,{revision:1,rows:[plan]});
});

test('conflict comparison preserves uncommitted edits, locks Save and accepts only chosen server snapshot',()=>{
  let area=receivePlanningRead(emptyPlanningArea(),{revision:1,rows:[plan]});
  area=replacePlanningRows(area,[{...plan,servings:3}]);
  area=requirePlanningReload(area);
  assert.equal(canSavePlanning(area),false);
  const remote={revision:2,rows:[{...plan,servings:4}]};
  area=receivePlanningRead(area,remote);
  assert.equal(area.rows[0].servings,3);
  assert.deepEqual(area.comparison,remote);
  assert.equal(canSavePlanning(area),false);
  area=acceptPlanningComparison(area);
  assert.equal(area.base.revision,2);
  assert.equal(area.rows[0].servings,4);
  assert.equal(canSavePlanning(area),false);
});

test('matching server snapshot clears the uncertainty without creating duplicate rows',()=>{
  const clean=receivePlanningRead(emptyPlanningArea(),{revision:0,rows:[]});
  const dirty=requirePlanningReload(replacePlanningRows(clean,[item]));
  const loaded=receivePlanningRead(dirty,{revision:1,rows:[{quantity:2,...item}]});
  assert.equal(loaded.comparison,null);
  assert.equal(loaded.base.revision,1);
  assert.equal(canSavePlanning(loaded),false);
  assert.equal(loaded.rows.length,1);
});

test('scope-independent 12-row pagination and changed IDs are deterministic',()=>{
  const rows=Array.from({length:25},(_,j)=>({...item,id:'s'+j}));
  assert.deepEqual(planningPage(rows,1).rows.map(x=>x.id),rows.slice(12,24).map(x=>x.id));
  assert.equal(planningPage(rows,100).page,2);
  assert.equal(planningPage([],99).page,0);
  assert.deepEqual(planningDifference(rows.slice(0,2),rows.slice(1,3)),['s0','s2']);
});

test('comparison against the unchanged base safely keeps edits without rebasing',()=>{
  const snapshot={revision:1,rows:[plan]};
  const edited=replacePlanningRows(receivePlanningRead(emptyPlanningArea(),snapshot),[{...plan,servings:3}]);
  const refreshed=receivePlanningRead(requirePlanningReload(edited),snapshot);
  assert.equal(refreshed.rows[0].servings,3);
  assert.equal(refreshed.base.revision,1);
  assert.equal(refreshed.comparison,null);
  assert.equal(canSavePlanning(refreshed),true);
});
