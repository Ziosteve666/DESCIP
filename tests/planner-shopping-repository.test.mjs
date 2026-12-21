import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlannerShoppingRepository } from '../src/services/plannerShoppingRepository.ts';

const A = '50000000-0000-4000-8000-000000000001';
const B = '50000000-0000-4000-8000-000000000002';
const WEEK = '2026-12-14';
const KEY = 'sb_publishable_synthetic_test_only';
const TOKEN = 'synthetic.test.jwt';
const meal = {id:'mp_a', dateISO:'2026-12-20', slot:'dinner', recipeId:'IDN-0190', servings:1.5};
const item = {id:'shop_a', nameId:'Beras', nameEn:'Rice', ingredientId:'ing_rice', quantity:250,
  unit:'g', purchased:true, sourceLabel:'Rencana Makan', quantityBasis:'raw', mealPlanWeekStart:WEEK,
  mealPlanPurchasedQuantity:260, excludedByKitchen:false};
const json = (value, status=200) => new Response(JSON.stringify(value), {status,headers:{'Content-Type':'application/json'}});
const planRow = (data={}) => ({user_id:A, week_start:WEEK, revision:3, entries:[meal], ...data});
const listRow = (data={}) => ({user_id:A, revision:3, items:[item], ...data});
const denied = (code) => ({ok:false,code});
function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve=r; });
  return {promise, resolve};
}
function harness(handlers=[]) {
  let session={uid:A,generation:7,approved:true,accessToken:TOKEN};
  const controller=new AbortController();
  const requests=[];
  const options={
    projectUrl:'https://descip.example.invalid', publishableKey:KEY,
    scope:{uid:A,generation:7,signal:controller.signal},
    currentSession:()=>session,
    fetch(url,init) {
      requests.push({url,init});
      const next=handlers.shift();
      if (!next) throw new Error('unexpected network call');
      return Promise.resolve(typeof next==='function' ? next(url,init) : next);
    },
  };
  return {repository:createPlannerShoppingRepository(options),options,requests,controller,
    setSession(next) { session=next; }};
}

test('reads only one authenticated account week and projects its canonical values',async()=>{
  const h=harness([json([planRow()])]);
  assert.deepEqual(await h.repository.readMealPlanWeek(WEEK),{ok:true,value:{weekStart:WEEK,revision:3,entries:[meal]}});
  const {url,init}=h.requests[0];
  assert.equal(url.pathname,'/rest/v1/meal_plan_weeks');
  assert.deepEqual(Object.fromEntries(url.searchParams),
    {select:'user_id,week_start,revision,entries',user_id:'eq.'+A,week_start:'eq.'+WEEK,limit:'1'});
  assert.equal(init.method,'GET');
  assert.equal(new Headers(init.headers).get('Authorization'),'Bearer '+TOKEN);
  assert.equal(new Headers(init.headers).get('apikey'),KEY);
  assert.equal(init.redirect,'error');
  assert.equal(init.cache,'no-store');
});

test('reads one own shopping snapshot including exact checked, quantity basis and week metadata',async()=>{
  const h=harness([json([listRow()])]);
  assert.deepEqual(await h.repository.readShoppingList(),{ok:true,value:{revision:3,items:[item]}});
  assert.equal(h.requests[0].url.pathname,'/rest/v1/user_shopping_lists');
  assert.deepEqual(Object.fromEntries(h.requests[0].url.searchParams),
    {select:'user_id,revision,items',user_id:'eq.'+A,limit:'1'});
});

test('empty reads represent revision zero without importing defaults',async()=>{
  const h=harness([json([]),json([])]);
  assert.deepEqual(await h.repository.readMealPlanWeek(WEEK),{ok:true,value:{weekStart:WEEK,revision:0,entries:[]}});
  assert.deepEqual(await h.repository.readShoppingList(),{ok:true,value:{revision:0,items:[]}});
});

test('rejects foreign accounts, wrong weeks, unexpected fields, duplicate rows and malformed data',async()=>{
  for (const body of [[planRow({user_id:B})],[planRow({week_start:'2026-12-21'})],[planRow({secret:'x'})],
    [planRow(),planRow()],[planRow({revision:-1})],[planRow({entries:[{...meal,servings:'2'}]})],planRow()]) {
    const h=harness([json(body)]);
    assert.deepEqual(await h.repository.readMealPlanWeek(WEEK),denied('invalid_response'));
  }
  const h=harness([json([listRow({user_id:B})])]);
  assert.deepEqual(await h.repository.readShoppingList(),denied('invalid_response'));
});

test('streaming response limit rejects large bodies without returning partial data',async()=>{
  const h=harness([new Response('x'.repeat(170*1024))]);
  assert.deepEqual(await h.repository.readShoppingList(),denied('invalid_response'));
});

test('saves only the exact documented RPC fields (one operation per batch)',async()=>{
  const h=harness([json(4),json(3)]);
  assert.deepEqual(await h.repository.saveMealPlanWeek({weekStart:WEEK,expectedRevision:3,entries:[meal]}),
    {ok:true,value:{revision:4}});
  assert.deepEqual(await h.repository.saveShoppingList({expectedRevision:3,items:[item]}),{ok:true,value:{revision:3}});
  assert.deepEqual(h.requests.map(({url,init})=>[url.pathname,init.method,JSON.parse(init.body)]),[
    ['/rest/v1/rpc/save_meal_plan_week','POST',{p_week_start:WEEK,p_expected_revision:3,p_entries:[meal]}],
    ['/rest/v1/rpc/save_shopping_list','POST',{p_expected_revision:3,p_items:[item]}],
  ]);
  assert.ok(h.requests.every(x=>!x.url.search));
});

test('rejects malformed weeks, payloads, quantities and derived preview rows before sending',async()=>{
  const h=harness();
  assert.deepEqual(await h.repository.readMealPlanWeek('2026-12-15'),denied('invalid_input'));
  for(const entries of [[{...meal,dateISO:'2026-12-21'}],[meal,meal],[{...meal,servings:NaN}],Array(101).fill(meal)])
    assert.deepEqual(await h.repository.saveMealPlanWeek({weekStart:WEEK,expectedRevision:0,entries}),denied('invalid_input'));
  for(const items of [[{...item,quantity:Infinity}],[{...item,quantity:0.0000001}],[{...item,purchased:false}],
    [{...item,quantityBasis:'pantry-shortage'}],[{...item,coveredByKitchenQty:1}],Array(251).fill(item)])
    assert.deepEqual(await h.repository.saveShoppingList({expectedRevision:0,items}),denied('invalid_input'));
  assert.equal(h.requests.length,0);
});

test('legacy shopping without quantity basis remains accepted and undefined optional fields are omitted',async()=>{
  const old={id:'shop_legacy',nameId:'Cabai',nameEn:'Chili',quantity:0,unit:'buah',
    purchased:false,sourceLabel:'Manual',ingredientId:undefined};
  const h=harness([json(1)]);
  assert.deepEqual(await h.repository.saveShoppingList({expectedRevision:0,items:[old]}),{ok:true,value:{revision:1}});
  assert.equal(Object.hasOwn(JSON.parse(h.requests[0].init.body).p_items[0],'ingredientId'),false);
});

test('PostgREST 40001 even via HTTP 500 is a conflict requiring an explicit read, never a retry',async()=>{
  const h=harness([json({code:'40001',message:'private diagnostics'},500),json([listRow({revision:4})])]);
  assert.deepEqual(await h.repository.saveShoppingList({expectedRevision:3,items:[item]}),denied('conflict'));
  assert.equal(h.requests.length,1);
  assert.deepEqual(await h.repository.readShoppingList(),{ok:true,value:{revision:4,items:[item]}});
});

test('only an explicit single-use retry can repeat the original exact body after ambiguous send',async()=>{
  const h=harness([()=>{throw new Error('private busted transport');},json(4)]);
  const mutable={...item};
  const input={expectedRevision:3,items:[mutable]};
  const first=await h.repository.saveShoppingList(input);
  assert.equal(first.code,'uncertain');
  assert.equal(h.requests.length,1);
  assert.equal(JSON.stringify(first).includes('private busted transport'),false);
  mutable.quantity=2;
  input.expectedRevision=7;
  assert.deepEqual(await h.repository.retryUncertain(first.retry),{ok:true,value:{revision:4}});
  assert.equal(h.requests[0].init.body,h.requests[1].init.body);
  assert.equal(h.requests[0].url.href,h.requests[1].url.href);
  assert.deepEqual(await h.repository.retryUncertain(first.retry),denied('invalid_input'));
  assert.equal(h.requests.length,2);
});

test('unresolved second attempt has no retry handle; no retry can be invented or transferred',async()=>{
  const first=harness([json({code:'backend_down'},502),json({code:'backend_down'},502)]);
  const second=harness();
  const pending=await first.repository.saveMealPlanWeek({weekStart:WEEK,expectedRevision:3,entries:[meal]});
  assert.equal(pending.code,'uncertain');
  assert.deepEqual(await second.repository.retryUncertain(pending.retry),denied('invalid_input'));
  assert.deepEqual(await first.repository.retryUncertain({}),denied('invalid_input'));
  assert.deepEqual(await first.repository.retryUncertain(pending.retry),denied('uncertain'));
  assert.equal(first.requests.length,2);
  assert.equal(second.requests.length,0);
});

test('noncurrent session cannot read, save, or replay old account data',async()=>{
  const h=harness([json({code:'backend_down'},502)]);
  const pending=await h.repository.saveShoppingList({expectedRevision:0,items:[item]});
  h.setSession({uid:B,generation:8,approved:true,accessToken:TOKEN});
  assert.deepEqual(await h.repository.retryUncertain(pending.retry),denied('session_changed'));
  assert.deepEqual(await h.repository.saveShoppingList({expectedRevision:0,items:[item]}),denied('session_changed'));
  assert.deepEqual(await h.repository.readMealPlanWeek(WEEK),denied('session_changed'));
  assert.equal(h.requests.length,1);
});

test('passed request aborts with the scope and ignores transport returning old data anyway',async()=>{
  const p=deferred(); const h=harness([()=>p.promise]);
  const read=h.repository.readMealPlanWeek(WEEK);
  assert.equal(h.requests.length,1);
  h.setSession({uid:A,generation:8,approved:true,accessToken:TOKEN});
  h.controller.abort();
  assert.equal(h.requests[0].init.signal.aborted,true);
  p.resolve(json([planRow()]));
  assert.deepEqual(await read,denied('session_changed'));
});

test('checks generation again after streaming body before exposing rows or save receipt',async()=>{
  const started=deferred(); let output;
  const stream=new ReadableStream({start(controller){output=controller;},pull(){started.resolve();}});
  const h=harness([new Response(stream)]);
  const write=h.repository.saveShoppingList({expectedRevision:3,items:[item]});
  await started.promise;
  h.setSession({uid:A,generation:8,approved:true,accessToken:TOKEN});
  output.enqueue(new TextEncoder().encode('4'));
  output.close();
  assert.deepEqual(await write,denied('session_changed'));
});

test('explicit caller cancellation gets no data or retry token',async()=>{
  const p=deferred(); const h=harness([()=>p.promise]);
  const caller=new AbortController();
  const write=h.repository.saveShoppingList({expectedRevision:3,items:[item]},{signal:caller.signal});
  caller.abort();
  assert.equal(h.requests[0].init.signal.aborted,true);
  p.resolve(json(4));
  assert.deepEqual(await write,denied('aborted'));
});

test('missing or unapproved account makes no request; configured secret or redirect URL is rejected',async()=>{
  const h=harness();
  h.setSession(null);
  assert.deepEqual(await h.repository.readShoppingList(),denied('session_required'));
  h.setSession({uid:A,generation:7,approved:false,accessToken:TOKEN});
  assert.deepEqual(await h.repository.readShoppingList(),denied('forbidden'));
  assert.equal(h.requests.length,0);
  for(const patch of [{publishableKey:'sb_secret_synthetic'},{projectUrl:'https://descip.example.invalid/extra'},
    {projectUrl:'http://descip.example.invalid'}])
    assert.throws(()=>createPlannerShoppingRepository({...h.options,...patch}),/invalid_configuration/);
});

test('unauthorized HTTP responses are sanitized, never offered for retry',async()=>{
  const h=harness([json({code:'42501',message:'do not leak'},403),json({code:'22023',details:'do not leak'},400),json({},401)]);
  assert.deepEqual(await h.repository.saveShoppingList({expectedRevision:3,items:[item]}),denied('forbidden'));
  assert.deepEqual(await h.repository.saveShoppingList({expectedRevision:3,items:[item]}),denied('invalid_input'));
  assert.deepEqual(await h.repository.readShoppingList(),denied('session_required'));
});

test('impossible success revision is uncertain and cannot be passed off as a saved snapshot',async()=>{
  const h=harness([json(10)]);
  const out=await h.repository.saveShoppingList({expectedRevision:3,items:[item]});
  assert.equal(out.code,'uncertain');
  assert.ok(out.retry);
});
