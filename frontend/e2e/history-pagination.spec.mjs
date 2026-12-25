// Controlled historical fixtures, never provider-access or market-history evidence.
import {test,expect} from '@playwright/test';
import {processOhlcv,CHART_TIMEFRAMES} from '../../src/ohlcv.js';
const start=Date.UTC(2026,11,7)/1000;
const daily=Array.from({length:14},(_,i)=>[start+i*86400,10+i,12+i,9+i,11+i,i+1]);
const payload=(rows,before=null,more=false)=>{
 const r=processOhlcv(rows,CHART_TIMEFRAMES['1w'],{timeframe:'1w'});
 return {candles:r.candles,source_candles:r.sourceCandles,diagnostics:r.diagnostics,has_more:more,next_before_timestamp:before};
};
let errors,olderRequests;
test.beforeEach(async({page})=>{
 errors=[];olderRequests=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),path=url.pathname;
  if(url.origin==='http://127.0.0.1:3140')return route.continue();
  if(path.endsWith('/ohlcv')){
   const before=url.searchParams.get('before_timestamp');
   if(before){olderRequests.push(Number(before));return route.fulfill({json:payload([...daily.slice(0,9).reverse(),daily[9]],null,false)});}
   return route.fulfill({json:payload(daily.slice(9).reverse(),daily[9][0]-1,true)});
  }
  if(path==='/api/pairs/solana/history-fixture')return route.fulfill({json:{chain:'solana',pair_address:'history-fixture',token0_symbol:'HISTORY',token1_symbol:'SOL',token0_address:'FixtureMint',price_usd:23}});
  if(path.endsWith('/trades'))return route.fulfill({json:{trades:[]}});
  if(path.startsWith('/api/'))return route.fulfill({json:[]});
  return route.abort();
 });
 await page.goto('/coin/solana/history-fixture');await expect(page.locator('.pc-status')).toContainText('1 candles');
 await page.getByRole('button',{name:'1w',exact:true}).click();await expect(page.locator('.pc-status')).toContainText('1 candles · 1w');
});
test.afterEach(()=>expect(errors).toEqual([]));

test('older raw days extend weekly history, recompute the shared week, and survive latest polling',async({page})=>{
 await page.getByRole('button',{name:'Indicators',exact:true}).click();await page.getByRole('checkbox',{name:'Enable EMA 20',exact:true}).check();await page.getByRole('button',{name:'Close indicator manager'}).click();
 await page.getByRole('button',{name:'Load older candles',exact:true}).click();
 await expect(page.locator('.pc-status')).toContainText('2 candles · 1w');
 expect(olderRequests).toEqual([daily[9][0]-1]);
 // Last complete week has 7 actual observations; no half-week/drop or duplicate sum.
 await expect(page.locator('.pc-header small')).toContainText('Volume USD 77');
 await expect(page.getByRole('button',{name:'Load older candles',exact:true})).toHaveCount(0);
 await expect(page.locator('.pc-studies')).toContainText('EMA 20');
 await page.clock.install();await page.clock.fastForward('01:01');
 await expect(page.locator('.pc-status')).toContainText('2 candles · 1w');
 await expect(page.locator('.pc-header small')).toContainText('Volume USD 77');
});

test('delayed older week response cannot overwrite another selected timeframe or cursor',async({page})=>{
 await page.route('**/ohlcv?*',async route=>{
  const url=new URL(route.request().url());
  if(url.searchParams.has('before_timestamp')){await new Promise(r=>setTimeout(r,350));return route.fulfill({json:payload(daily,null,true)}).catch(()=>{});}
  return route.fulfill({json:{candles:daily.slice(-4),has_more:false,next_before_timestamp:null,diagnostics:{token_side:'base'}}});
 });
 await page.getByRole('button',{name:'Load older candles',exact:true}).click();
 await page.getByRole('button',{name:'1m',exact:true}).click();
 await expect(page.locator('.pc-status')).toContainText('4 candles · 1m');
 await page.waitForTimeout(500);await expect(page.locator('.pc-status')).toContainText('4 candles · 1m');
 await expect(page.getByRole('button',{name:'Load older candles',exact:true})).toHaveCount(0);
});

test('older grouped page without raw-source support leaves current chart intact with a clear error',async({page})=>{
 await page.route('**/ohlcv?*',route=>route.fulfill({json:{candles:payload(daily).candles,has_more:false}}));
 await page.getByRole('button',{name:'Load older candles',exact:true}).click();
 await expect(page.locator('.pc-status')).toContainText('compatible backend');
 await expect(page.locator('.pc-status')).toContainText('1 candles · 1w');
});
