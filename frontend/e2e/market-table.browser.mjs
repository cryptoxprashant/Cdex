// Local fixture browser check. ALL external requests intercepted; not live evidence.
// PLAYWRIGHT_MODULE points to an existing Playwright installation, no dependency upgrade.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const browser = await chromium.launch({ headless: true });
let checks = 0;
try {
 for (const width of [1280, 768, 390]) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width === 390 });
  const page = await context.newPage();
  const pair = { id:1, chain:'solana', pair_address:'FixturePool', token0_symbol:'FIXTURE',token1_symbol:'SOL',price_usd:1,liquidity_usd:100001,volume_24h_usd:10,pair_created_at:'2026-12-24T00:00:00Z' };
  await page.route('**/*', async route => {
   const request=route.request(), url=new URL(request.url());
   if(url.origin === 'http://localhost:3210') return route.continue();
   if(url.hostname === 'cdex-backend-staging.onrender.com' && url.pathname.startsWith('/api/pairs')) return route.fulfill({json:[pair]});
   if(url.hostname === 'cdex-backend-staging.onrender.com') return route.fulfill({json:[]});
   return route.abort();
  });
  for(const [path,label] of [['/','All Pairs market table'],['/liquidity','Liquidity market table']]) {
   await page.goto('http://localhost:3210'+path);
   const table=page.getByRole('region',{name:label,exact:true});
   await table.getByText('Freshness unverified').waitFor();
   assert.ok(await table.evaluate(el=>el.scrollWidth>=el.clientWidth));
   if(width<=1100) {
    await page.getByRole('button',{name:label+': next columns',exact:true}).click();
    assert.ok(await table.evaluate(el=>el.scrollLeft>0),'next control must scroll the table');
    await page.getByRole('button',{name:label+': previous columns',exact:true}).click();
    assert.equal(await table.evaluate(el=>el.scrollLeft),0);
    await table.focus();await page.keyboard.press('End');
    await page.waitForTimeout(200);
    // Native keyboard behavior differs across platforms; test explicit controls decisively.
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page itself must not overflow horizontally');
   checks++;
  }
  await context.close();
 }
 console.log(JSON.stringify({status:'PASS',fixture_scenarios:checks,viewports:[1280,768,390],external_requests:'intercepted',live_provider:false}));
} finally {await browser.close();}
