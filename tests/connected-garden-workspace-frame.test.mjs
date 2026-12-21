import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as frame from '../src/components/modules/ConnectedWorkspaceFrame.tsx';
import ConnectedAuthApp from '../src/components/modules/ConnectedAuthApp.tsx';
import { OwnerCatalogReviewShell } from '../src/components/modules/OwnerCatalogReviewShell.tsx';
import ConnectedReleasedCatalogCard from '../src/components/modules/ConnectedReleasedCatalogCard.tsx';

const fallback=()=>assert.fail('shell rendering must not call any backend or action');
const inputs={lang:'id',dark:false,activeTab:'explore',isSubViewActive:false,releasedCatalogAvailable:true,owner:false,
  onSelectTab:fallback,onPlanner:fallback,onOwner:fallback,onSignOut:fallback,onToggleLang:fallback,onToggleTheme:fallback,busy:false};

test('connected workspace restores the original three-zone chrome, desktop/mobile tabs and full-width main',()=>{
  const html=renderToStaticMarkup(createElement(frame.ConnectedWorkspaceFrame,inputs,createElement('article',null,'Approved fixture content')));
  assert.match(html,/max-w-7xl mx-auto px-4 sm:px-6 h-16/);
  assert.match(html,/flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-24 lg:pb-10/);
  assert.match(html,/lg:hidden fixed bottom-3 left-3 right-3 z-40/);
  assert.match(html,/Descip.*Beranda.*Jelajah.*Dapur Saya.*Studio Resep.*Komunitas/);
  assert.match(html,/aria-label="Menu akun"/);
  assert.match(html,/Approved fixture content/);
  assert.doesNotMatch(html,/Selamat datang|lg:col-span-6|Katalog Demo/);
});

test('unsupported Home and Community remain clearly unavailable; Explore is available only with the released reader',()=>{
  for(const enabled of [true,false]){
    const html=renderToStaticMarkup(createElement(frame.ConnectedWorkspaceFrame,{...inputs,releasedCatalogAvailable:enabled}));
    const unavailable=[...html.matchAll(/<button[^>]*aria-disabled="true"[^>]*>(.*?)<\/button>/gs)]
      .map(row=>row[1].match(/<span[^>]*>([^<]+)<\/span>/)?.[1]).filter(Boolean);
    assert.ok(unavailable.includes('Beranda'));
    assert.ok(unavailable.includes('Komunitas'));
    assert.equal(unavailable.includes('Jelajah'),!enabled);
    assert.ok(!unavailable.includes('Dapur Saya')&&!unavailable.includes('Studio Resep'));
    assert.doesNotMatch(html,/body dummy|Katalog Demo|Favorit/);
  }
});

test('logged-out frame keeps the Garden Kitchen hero and fails closed without configuration',()=>{
  const html=renderToStaticMarkup(createElement(ConnectedAuthApp,{startup:{kind:'unavailable'}}));
  assert.match(html,/hero_garden_kitchen_1796958127204\.jpg/);
  assert.match(html,/Login belum tersedia/);
  assert.doesNotMatch(html,/Katalog Demo|Beranda|Komunitas|Approved fixture/);
});

test('Explore can mount the released reader without the extra Studio open button or eager render-time fetch',()=>{
  const html=renderToStaticMarkup(createElement(ConnectedReleasedCatalogCard,{
    scope:{uid:'00000000-0000-4000-8000-000000000001',epoch:1,role:'member'},
    create:fallback,lang:'id',embedded:true,
  }));
  assert.match(html,/Memuat katalog/);
  assert.doesNotMatch(html,/Buka Katalog Resep|<img\b|Owner|Draf/);
});

test('released detail restores the original wide Garden Kitchen summary and photo area without propping up missing facts',()=>{
  const html=renderToStaticMarkup(createElement(OwnerCatalogReviewShell,{
    presentation:'released',lang:'en',state:{kind:'ready',rows:[{recipeId:'TST-0042'}],canPrevious:false,canNext:false},
    selection:{ref:{recipeId:'TST-0042'},detail:{kind:'ready',item:{recipeId:'TST-0042',
      title:{id:'Judul uji',en:'Fixture title'},description:{en:'Verified fixture summary'},
      servings:null,prepMinutes:0,cookMinutes:7,ingredients:[{name:{en:'Fixture ingredient'},quantityText:'0.125',unit:'g'}]}}},
    onPage(){},onSelect(){},onClose(){},onRetry(){},detailAccessory:createElement('button',{type:'button'},'View photo'),
  }));
  assert.match(html,/max-w-4xl/);
  assert.match(html,/md:col-span-5 rounded-3xl overflow-hidden aspect-\[4\/3\]/);
  assert.match(html,/md:col-span-7/);
  assert.match(html,/Fixture title/);
  assert.match(html,/Verified fixture summary/);
  assert.match(html,/View photo/);
  assert.match(html,/0\.125 g Fixture ingredient/);
  assert.doesNotMatch(html,/Servings|Make It Mine|Favorite|<img\b|Demo/);
});
