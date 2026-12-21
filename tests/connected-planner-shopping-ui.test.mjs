import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConnectedPlannerShoppingCard } from '../src/components/modules/ConnectedPlannerShoppingCard.tsx';

test('approved card opens with explicit loads, disabled saves and no account or demo data reads in either language',()=>{
  let calls=0;
  const no=()=>{calls++;throw new Error('render started an operation');};
  const planner={loadWeek:no,loadShopping:no,saveWeek:no,saveShopping:no};
  const scope={uid:'50000000-0000-4000-8000-000000000001',epoch:4,role:'member'};
  for (const [lang, label, save, empty] of [
    ['id','Rencana Makan &amp; Belanja','Simpan eksplisit','Belum dimuat. Tidak ada data contoh.'],
    ['en','Meal Plan &amp; Shopping','Save explicitly','Not loaded. There is no demo data.'],
  ]) {
    const html=renderToStaticMarkup(React.createElement(ConnectedPlannerShoppingCard,{scope,planner,lang}));
    assert.ok(html.includes(label));
    assert.equal(html.split('disabled="">'+save).length-1,2);
    assert.equal(html.split(empty).length-1,2);
    assert.ok(!html.includes(scope.uid));
  }
  assert.equal(calls,0);
});
