import assert from 'node:assert/strict';
import test from 'node:test';
import { createPersonalRecipeDraftRepository } from '../src/services/personalRecipeDraftRepository.ts';
import type { DraftSession, DraftTransport, PersonalRecipeDraftBody } from '../src/services/personalRecipeDraftRepository.ts';

const a = 'a1000000-0000-4000-8000-000000000001';
const b = 'a1000000-0000-4000-8000-000000000002';
const one = 'b2000000-0000-4000-8000-000000000001';
const two = 'b2000000-0000-4000-8000-000000000002';
const t0 = '2026-12-19T01:00:00.123456+00:00';
const t1 = '2026-12-19T01:10:00.456789+00:00';
const body = {titleId:'Resep',titleEn:'Recipe',ingredients:[{nameId:'Air',nameEn:'Water',quantity:1,unit:'ml'}]};
const active = {uid:a,generation:1,accessToken:'fake.header.signature',approved:true} as const;
const row = (overrides:Record<string,unknown>={}) => ({id:one,user_id:a,status:'draft',created_at:t0,updated_at:t0,body,...overrides});
const response = (x:unknown,status=200) => new Response(JSON.stringify(x),{status});

function fake(reply:(url:URL,init:RequestInit)=>Promise<Response>|Response = ()=>response([row()])) {
  let session: DraftSession | null = active;
  const calls: {url:URL;init:RequestInit}[]=[];
  const fetch: DraftTransport = async (url,init) => {calls.push({url,init});return reply(url,init);};
  const repo=createPersonalRecipeDraftRepository({projectUrl:'https://project.supabase.example',publishableKey:'sb_publishable_fixture',currentSession:()=>session,fetch});
  return {repo,calls,setSession:(next:DraftSession|null)=>{session=next;}};
}

test('list scopes to current owner, no store, one lookahead and private browser headers',async()=>{
  const x=fake(()=>response([row({updated_at:t1}),row({id:two})]));
  const out=await x.repo.list({limit:1});
  assert.deepEqual(out,{ok:true,value:{
    drafts:[{id:one,userId:a,status:'draft',createdAt:t0,updatedAt:t1,body}],
    nextCursor:{id:one,updatedAt:t1},
  }});
  const {url,init}=x.calls[0];
  assert.equal(url.pathname,'/rest/v1/personal_recipes');
  assert.equal(url.searchParams.get('user_id'),'eq.'+a);
  assert.equal(url.searchParams.get('order'),'updated_at.desc,id.asc');
  assert.equal(url.searchParams.get('limit'),'2');
  assert.equal(url.searchParams.get('select'),'id,user_id,status,body,created_at,updated_at');
  assert.equal(init.cache,'no-store');
  assert.equal(init.credentials,'omit');
  assert.equal(init.redirect,'error');
  assert.equal(new Headers(init.headers).get('apikey'),'sb_publishable_fixture');
  assert.equal(new Headers(init.headers).get('Authorization'),'Bearer '+active.accessToken);
});
test('list cursor is stable under tied update time; malformed inputs are rejected locally',async()=>{
  const x=fake(()=>response([]));
  assert.deepEqual(await x.repo.list({cursor:{id:one,updatedAt:t0},limit:3}),{ok:true,value:{drafts:[],nextCursor:null}});
  assert.equal(x.calls[0].url.searchParams.get('or'),'('+'updated_at.lt.'+t0+',and(updated_at.eq.'+t0+',id.gt.'+one+'))');
  assert.deepEqual(await x.repo.list({limit:51}),{ok:false,code:'invalid_input'});
  assert.deepEqual(await x.repo.list({cursor:{id:one,updatedAt:'not-a-date)'}}),{ok:false,code:'invalid_input'});
  assert.deepEqual(await x.repo.get(one+',or=true'),{ok:false,code:'invalid_input'});
  assert.equal(x.calls.length,1);
});
test('create transmits body alone; update/delete require ID, owner, exact original timestamp',async()=>{
  const x=fake();
  assert.equal((await x.repo.create(body)).ok,true);
  assert.equal(x.calls[0].init.method,'POST');
  assert.deepEqual(JSON.parse(String(x.calls[0].init.body)),{body});
  assert.equal(x.calls[0].url.searchParams.get('user_id'),null);
  assert.equal((await x.repo.update({id:one,expectedUpdatedAt:t0,body})).ok,true);
  assert.equal((await x.repo.delete({id:one,expectedUpdatedAt:t0})).ok,true);
  for (const {url,init} of x.calls.slice(1)) {
    assert.equal(url.searchParams.get('id'),'eq.'+one);
    assert.equal(url.searchParams.get('user_id'),'eq.'+a);
    assert.equal(url.searchParams.get('updated_at'),'eq.'+t0);
    assert.equal(new Headers(init.headers).get('Prefer'),'return=representation,handling=strict,max-affected=1');
  }
  assert.equal(x.calls[1].init.method,'PATCH');
  assert.deepEqual(JSON.parse(String(x.calls[1].init.body)),{body});
  assert.equal(x.calls[2].init.method,'DELETE');
  assert.equal(x.calls[2].init.body,undefined);
});
test('forged identity, status, media, provenance and bad draft fields never dispatch',async()=>{
  const x=fake();
  for(const injected of [
    {...body,id:one},{...body,user_id:b},{...body,status:'published'},{...body,authorId:b},
    {...body,forkedFromRecipeId:two},{...body,imageUrl:'https://not-accessed.invalid/test'},{titleId:' '},
    {...body,ingredients:[{...body.ingredients[0],authorId:b}]},{...body,servings:900},
    {...body,steps:[{id:'step',titleId:'a',titleEn:'b',instructionId:'c',instructionEn:'d',timerSeconds:-1}]},
  ]) assert.deepEqual(await x.repo.create(injected as PersonalRecipeDraftBody),{ok:false,code:'invalid_input'});
  assert.equal(x.calls.length,0);
});
test('blocked or absent approval never dispatches',async()=>{
  const x=fake();
  x.setSession(null);
  assert.deepEqual(await x.repo.list(),{ok:false,code:'session_required'});
  x.setSession({...active,approved:false});
  assert.deepEqual(await x.repo.create(body),{ok:false,code:'forbidden'});
  x.setSession({...active,uid:'bad'});
  assert.deepEqual(await x.repo.get(one),{ok:false,code:'session_required'});
  assert.equal(x.calls.length,0);
});
test('in-flight reads cannot publish data after account switch',async()=>{
  let finish:(r:Response)=>void=()=>{};
  const x=fake(()=>new Promise(resolve=>{finish=resolve;}));
  const work=x.repo.get(one);
  x.setSession({...active,uid:b,generation:2});
  finish(response([row()]));
  assert.deepEqual(await work,{ok:false,code:'session_changed'});
});
test('same-UID newer generation and switching during asynchronous response decoding fail closed',async()=>{
  let finish:(r:unknown)=>void=()=>{};
  let enter:()=>void=()=>{};
  const ready=new Promise<void>(r=>{enter=r;});
  const fakeResponse={ok:true,status:200,text:()=>new Promise<string>(r=>{enter();finish=x=>r(JSON.stringify(x));})} as Response;
  const x=fake(()=>fakeResponse);
  const work=x.repo.get(one);
  await ready;
  x.setSession({...active,generation:2});
  finish([row()]);
  assert.deepEqual(await work,{ok:false,code:'session_changed'});
});
test('stale mutations or transport errors cannot update a new session',async()=>{
  let reject:(reason?:unknown)=>void=()=>{};
  const x=fake(()=>new Promise((_,r)=>{reject=r;}));
  const work=x.repo.update({id:one,expectedUpdatedAt:t0,body});
  x.setSession({...active,uid:b,generation:2});
  reject(new Error('sensitive transport message'));
  assert.deepEqual(await work,{ok:false,code:'session_changed'});
});
test('foreign, published, mismatched, overlimit, duplicated and bad-shaped rows are rejected',async()=>{
  for(const answer of [
    [row({user_id:b})],[row({status:'published'})],[row({id:two})],[row({body:{titleId:'ok',status:'published'}})],
    [row({updated_at:'yesterday'})],[row(),row()],{id:one},
  ]) {
    const x=fake(()=>response(answer));
    assert.deepEqual(await x.repo.get(one),{ok:false,code:'invalid_response'});
  }
  const duplicate=fake(()=>response([row(),row()]));
  assert.deepEqual(await duplicate.repo.list(),{ok:false,code:'invalid_response'});
});
test('empty reads and missing/stale writes have distinct safe errors, no retries',async()=>{
  const x=fake(()=>response([]));
  assert.deepEqual(await x.repo.get(one),{ok:false,code:'not_found'});
  assert.deepEqual(await x.repo.update({id:one,expectedUpdatedAt:t0,body}),{ok:false,code:'conflict'});
  assert.deepEqual(await x.repo.delete({id:one,expectedUpdatedAt:t0}),{ok:false,code:'conflict'});
  assert.deepEqual(await x.repo.create(body),{ok:false,code:'invalid_response'});
  assert.equal(x.calls.length,4);
});
test('HTTP mapping and malformed transport do not leak origin error details',async()=>{
  for(const [status,code] of [[401,'session_required'],[403,'forbidden'],[409,'conflict'],[503,'unavailable']] as const){
    const x=fake(()=>response({message:'PRIVATE TEXT'},status));
    assert.deepEqual(await x.repo.list(),{ok:false,code});
  }
  const invalid=fake(()=>response({code:'23514',message:'PRIVATE TEXT'},400));
  assert.deepEqual(await invalid.repo.create(body),{ok:false,code:'invalid_input'});
  const noJson=fake(()=>new Response('invalid html',{status:200}));
  assert.deepEqual(await noJson.repo.list(),{ok:false,code:'invalid_response'});
  const down=fake(()=>{throw new Error('PRIVATE NETWORK DETAIL');});
  assert.deepEqual(await down.repo.list(),{ok:false,code:'unavailable'});
});
test('already cancelled input never dispatches and refuses server-only keys or overrides',async()=>{
  const x=fake(), abort=new AbortController();abort.abort();
  assert.deepEqual(await x.repo.get(one,{signal:abort.signal}),{ok:false,code:'aborted'});
  assert.equal(x.calls.length,0);
  for(const [projectUrl,publishableKey] of [
    ['https://project.supabase.example','sb_secret_fixture'],
    ['https://project.supabase.example/path?override=1','sb_publishable_fixture'],
    ['http://project.supabase.example','sb_publishable_fixture'],
  ]) assert.throws(()=>createPersonalRecipeDraftRepository({projectUrl,publishableKey,currentSession:()=>active,fetch:()=>Promise.resolve(response([]))}),/invalid_configuration/);
});
