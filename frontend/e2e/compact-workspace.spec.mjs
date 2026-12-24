import {test,expect} from '@playwright/test';
const candles=Array.from({length:300},(_,i)=>{const c=100+i/10+Math.sin(i/5);return[1700000000+i*60,c-.2,c+.5,c-.5,c,100]});
const trades=Array.from({length:50},(_,i)=>({id:'swap'+i,kind:i%2?'buy':'sell',timestamp:new Date(1700017900000-i*1000).toISOString(),price_to_usd:100,to_token_amount:1,volume_usd:100,wallet:'FixtureWallet',tx_hash:'Tx'+i}));
let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://cdn.robinhood.com/**',route=>route.abort());
 await page.route('**/api/**',route=>{const u=new URL(route.request().url()),p=u.pathname;
 if(p.endsWith('/ohlcv'))return route.fulfill({json:{candles,diagnostics:{token_side:'base'}}});
 if(p.endsWith('/trades'))return route.fulfill({json:{trades}});
 if(p==='/api/pairs/solana/workspace-fixture')return route.fulfill({json:{chain:'solana',pair_address:'workspace-fixture',token0_address:'FixtureMint',token0_symbol:'FIX',token1_symbol:'SOL',price_usd:100}});
 return route.fulfill({json:[]});});
 await page.goto('/coin/solana/workspace-fixture');await expect(page.locator('.pc-status')).toContainText('300 candles');
});
test.afterEach(()=>expect(errors).toEqual([]));
const b=(page,name)=>page.locator('.pc-chart,.pc-workspace-modal').getByRole('button',{name,exact:true});
test('one editable EMA catalog, thin unfilled Bollinger and settings survive timeframe',async({page})=>{
 await b(page,'Indicators').click();await expect(page.locator('.pc-manager input[aria-label^="Enable EMA"]')).toHaveCount(1);await expect(page.getByRole('button',{name:'Add EMA',exact:true})).toHaveCount(0);
 await page.getByRole('checkbox',{name:'Enable EMA 20',exact:true}).check();await page.getByRole('button',{name:'Settings EMA 20'}).click();await page.getByLabel('period',{exact:true}).fill('50');await page.getByRole('button',{name:'Apply settings'}).click();
 await expect(page.getByRole('checkbox',{name:'Enable EMA 50'})).toBeChecked();await page.getByRole('checkbox',{name:'Enable Bollinger 20'}).check();
 await page.getByRole('button',{name:'Close indicator manager'}).click();await b(page,'1h').click();await expect(page.locator('.pc-studies')).toContainText('EMA 50');
 await b(page,'Indicators').click();await page.getByRole('button',{name:'Settings Bollinger 20'}).click();await expect(page.getByLabel('Line width')).toHaveValue('1');
});
for(const width of [1440,1280,768,390])test(`chart and activity are reachable at ${width}px without browser zoom`,async({page})=>{
 await page.setViewportSize({width,height:900});
 if(width<=720){await page.getByRole('tab',{name:'Transactions',exact:true}).click();await expect(page.getByRole('region',{name:'Scrollable recent transactions'})).toBeVisible();await page.getByRole('tab',{name:'Chart',exact:true}).click();await expect(page.locator('.pc-host')).toBeVisible();await page.getByRole('tab',{name:'Transactions',exact:true}).click();}
 const region=page.getByRole('region',{name:'Scrollable recent transactions'});await expect(region).toBeVisible();
 const box=await region.boundingBox();expect(box.height).toBeGreaterThan(40);expect(box.y).toBeLessThan(900);expect(box.y+Math.min(40,box.height)).toBeLessThan(900);
 await region.evaluate(el=>el.scrollTop=el.scrollHeight);expect(await region.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
 if(width>720){const split=page.getByRole('separator',{name:'Resize chart and transactions'});await split.focus();await page.keyboard.press('ArrowUp');await expect(split).toHaveAttribute('aria-valuenow','61');await page.keyboard.press('End');await expect(split).toHaveAttribute('aria-valuenow','75');await expect(region).toBeVisible();const activity=await region.boundingBox(),workspace=await page.locator('.trading-workspace').boundingBox();expect(activity.y+activity.height).toBeLessThanOrEqual(workspace.y+workspace.height+1);}
});
test('drawing creation and undo remain functional in the slim toolbar',async({page})=>{
 await b(page,'Horizontal line').click();const box=await page.locator('.pc-host').boundingBox();await page.mouse.click(box.x+box.width*.4,box.y+40);
 await expect(b(page,'Undo')).toBeEnabled();await b(page,'Undo').click();await expect(b(page,'Redo')).toBeEnabled();await b(page,'Redo').click();await expect(b(page,'Delete drawing')).toBeDisabled();
 await b(page,'Clear drawings').click();await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(b(page,'Clear drawings')).toBeEnabled();
});
test('short laptop keeps transaction heading and first rows reachable at normal zoom',async({page})=>{
 await page.setViewportSize({width:1366,height:640});const region=page.getByRole('region',{name:'Scrollable recent transactions'});await expect(region).toBeVisible();
 await region.scrollIntoViewIfNeeded();const box=await region.boundingBox();expect(box.height).toBeGreaterThan(40);expect(box.y).toBeLessThan(640);
 const original=await page.locator('.pc-host').boundingBox();await b(page,'Indicators').click();await page.getByRole('checkbox',{name:'Enable RSI 14'}).check();await page.getByRole('checkbox',{name:'Enable MACD',exact:true}).check();await page.getByRole('button',{name:'Close indicator manager'}).click();
 const changed=await page.locator('.pc-host').boundingBox();expect(Math.abs(changed.height-original.height)).toBeLessThan(3);await expect(region).toBeVisible();
});
test('trade marker visibility is optional and does not change transaction rows',async({page})=>{
 const toggle=b(page,'Trade markers');await expect(toggle).toHaveAttribute('aria-pressed','false');await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','true');await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','false');
 if((await page.viewportSize()).width<=720)await page.getByRole('tab',{name:'Transactions',exact:true}).click();
 const view=page.getByRole('region',{name:'Scrollable recent transactions'});await expect(view.locator('tbody tr')).toHaveCount(50);
});
