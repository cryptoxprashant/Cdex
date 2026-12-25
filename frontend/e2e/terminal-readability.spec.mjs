import {test,expect} from '@playwright/test';
const pair={chain:'avalanche',pair_address:'readability-fixture',token0_address:'0x'+'a'.repeat(40),token0_symbol:'A-LONG-TOKEN-NAME',token1_symbol:'USAT',price_usd:'0.000000000123456789',liquidity_usd:'1538298166.1385',volume_24h_usd:'7387623891.125',market_cap_usd:'987654321012.25',fdv_usd:'987654321012345.67',buys_24h:123456789,sells_24h:987654321,price_change_24h:-1.5};
const candles=Array.from({length:220},(_,i)=>[1700000000+i*60,10,12,9,11,5]);
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:3140')return route.continue();
 if(u.pathname.endsWith('/ohlcv'))return route.fulfill({json:{candles,diagnostics:{token_side:'base'}}});
 if(u.pathname.endsWith('/trades'))return route.fulfill({json:{trades:[]}});
 if(u.pathname==='/api/pairs/avalanche/readability-fixture')return route.fulfill({json:pair});
 if(u.pathname.startsWith('/api/'))return route.fulfill({json:[]});return route.abort();});
 await page.goto('/coin/avalanche/readability-fixture');await expect(page.locator('.pc-status')).toContainText('220 candles');
});
for(const width of [1440,1280,768,390])test(`long exact statistics and token header stay within their boxes at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const values=page.locator('.coin-market-stats .market-stat strong');await expect(values).toHaveCount(8);
 expect(await values.evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1))).toBe(true);
 expect(await values.evaluateAll(nodes=>nodes.every(el=>{const a=el.getBoundingClientRect(),b=el.parentElement.getBoundingClientRect();return a.left>=b.left&&a.right<=b.right+1&&a.bottom<=b.bottom+1}))).toBe(true);
 await expect(page.locator('.coin-market-stats')).toContainText('1,538,298,166.1385');
 await expect(page.locator('.coin-hero-price')).toContainText('Freshness unverified');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 if(width>1100){const hero=await page.locator('.concept-two-hero').boundingBox(),rail=await page.locator('.coin-info-column').boundingBox();expect(hero.x+hero.width).toBeLessThanOrEqual(rail.x-4);}
});
test('every drawing control has a native vector icon and retains its accessible action',async({page})=>{
 const tools=page.locator('.pc-tools button');expect(await tools.count()).toBeGreaterThan(15);
 for(const button of await tools.all()){
  expect(await button.getAttribute('aria-label')).toBeTruthy();await expect(button.locator('svg path')).toHaveCount(1);
  expect((await button.textContent()).trim()).toBe('');
 }
 await page.getByRole('button',{name:'Horizontal line',exact:true}).click();
 await expect(page.locator('.pc-status')).toContainText('Horizontal line');
});
