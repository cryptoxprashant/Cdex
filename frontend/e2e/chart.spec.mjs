// Deterministic LOCAL rendering fixtures only. These are NOT provider/staging market history.
// All API calls are intercepted; no credentials, paid requests or DB/application bootstrap.
import {test,expect} from '@playwright/test';
const pair='chart-fixture-pool',storage=`cdex:chart:drawings:v1:solana:${pair}`;
const candles=Array.from({length:300},(_,i)=>{const close=100+i/10+Math.sin(i/5);return [1700000000+i*60,close-.2,close+.5,close-.5,close,i%11?100:0];});
const metadata=address=>({chain:'solana',pair_address:address,token0_address:'fixture-token',token1_address:'fixture-sol',token0_symbol:'TEST',token1_symbol:'SOL',price_usd:100,liquidity_usd:1000,dex_id:'LOCAL TEST ONLY'});
let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://cdn.robinhood.com/**',route=>route.abort());
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url()),path=u.pathname;
  if(path.includes('/ohlcv'))return route.fulfill({json:{candles:u.pathname.includes('sparse')?candles.slice(-2):candles,diagnostics:{include_empty_intervals_requested:true}}});
  if(path.endsWith('/trades'))return route.fulfill({json:{trades:[{timestamp:1700017900,kind:'buy'}]}});
  if(/^\/api\/pairs\/solana\/[^/]+$/.test(path))return route.fulfill({json:metadata(path.split('/').at(-1))});
  if(path==='/api/pairs'||path==='/api/pairs/all')return route.fulfill({json:[metadata(pair)]});
  if(path.includes('/market/price/'))return route.fulfill({json:{price_usd:100}});
  if(path.includes('/security/'))return route.fulfill({status:503,json:{error:'Not tested by chart fixture'}});
  return route.fulfill({json:[]});
 });
 await page.goto(`/coin/solana/${pair}`);
 await expect(page.locator('.pc-status')).toContainText('300 candles');
 await expect(page.locator('.pc-host canvas').first()).toBeVisible();
});
test.afterEach(()=>expect(errors,'unexpected chart runtime errors').toEqual([]));
const button=(page,name)=>page.locator('.pc-chart,.pc-workspace-modal').getByRole('button',{name,exact:true});
async function stored(page){return page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'{"drawings":[]}').drawings,storage);}
async function point(page,fx=.5,fy=.3){
 await page.locator('.pc-host').scrollIntoViewIfNeeded();
 const b=await page.locator('.pc-host').boundingBox(),pane=await page.locator('.pc-host tr').first().boundingBox();
 const chrome=await page.locator('.topbar,.cdex-featured-bar').evaluateAll(nodes=>Math.max(0,...nodes.map(el=>el.getBoundingClientRect().bottom)));
 const top=Math.max(pane.y,chrome+6),bottom=Math.min(pane.y+pane.height,(await page.viewportSize()).height-8);
 expect(bottom-top,'visible native price pane must accept a real pointer').toBeGreaterThan(25);
 return {x:b.x+(b.width-100)*fx,y:top+(bottom-top)*fy};
}
async function tap(page,p,mobile){if(mobile)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);}
async function create(page,name,mobile){await button(page,name).click();const a=await point(page,.3,.4),b=await point(page,.65,.7);await tap(page,a,mobile);if(!['Horizontal line','Vertical line','Text annotation'].includes(name))await tap(page,b,mobile);if(name==='Parallel channel')await tap(page,await point(page,.3,.8),mobile);if(name==='Text annotation'){await page.getByLabel('Drawing text',{exact:true}).fill('Timestamp note');await page.getByRole('button',{name:'Save drawing',exact:true}).click();}}

test('all indicator toggles and settings work independently; unavailable volume-derived studies stay truthful',async({page,isMobile})=>{
 await button(page,'Indicators').click();
 const labels=await page.locator('.pc-manager input[type=checkbox]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
 for(const name of labels){const box=page.getByRole('checkbox',{name,exact:true});await box.check();await expect(box).toBeChecked();await expect(page.locator('.pc-studies')).toContainText(name.replace('Enable ',''));await box.uncheck();await expect(box).not.toBeChecked();}
 await page.getByRole('button',{name:'Settings EMA 20',exact:true}).click();await page.getByLabel('period',{exact:true}).fill('200');await page.getByRole('button',{name:'Apply settings'}).click();
 await page.getByRole('checkbox',{name:'Enable EMA 200',exact:true}).check();
 await page.getByRole('checkbox',{name:'Enable RSI 14',exact:true}).check();
 await page.getByRole('checkbox',{name:'Enable MACD',exact:true}).check();
 await page.getByRole('checkbox',{name:'Enable Volume',exact:true}).check();
 await page.getByRole('checkbox',{name:'Enable VWAP',exact:true}).check();
 await expect(page.locator('.pc-studies')).toContainText('Requires base-token volume');
 await page.getByRole('button',{name:'Settings RSI 14',exact:true}).click();
 await page.getByLabel('period',{exact:true}).fill('10');await page.getByRole('button',{name:'Apply settings',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'Enable RSI 10',exact:true})).toBeChecked();
 await page.getByRole('button',{name:'Close indicator manager'}).click();
 await button(page,'1h').click();await expect(page.locator('.pc-status')).toContainText('300 candles · 1h');await expect(page.locator('.pc-studies')).toContainText('EMA 200');
 await button(page,'Crosshair').click();await expect(button(page,'Crosshair')).toHaveAttribute('aria-pressed','false');
 await button(page,'Crosshair').click();await button(page,'Fit data').click();await button(page,'Latest').click();if(isMobile){await page.getByRole('tab',{name:'Transactions',exact:true}).click();await page.getByRole('tab',{name:'Chart',exact:true}).click();await expect(page.locator('.pc-studies')).toContainText('EMA 200');}else{await page.getByRole('separator',{name:'Resize chart and transactions'}).focus();await page.keyboard.press('ArrowUp');}
});

test('all drawing tools create, edit, delete, undo/redo and confirm clear; stable anchors survive tf and refresh',async({page,isMobile})=>{
 const names=['Trendline','Horizontal line','Vertical line','Ray','Extended line','Fibonacci retracement','Rectangle','Price range','Text annotation','Parallel channel','Measure'];
 for(const name of names){const before=(await stored(page)).length;await create(page,name,isMobile);await expect.poll(async()=>(await stored(page)).length).toBe(before+1);}
 await button(page,'Edit drawing').click();await page.getByLabel('Drawing color',{exact:true}).fill('#ff0000');await page.getByRole('button',{name:'Save drawing',exact:true}).click();
 await expect.poll(async()=>(await stored(page)).at(-1).color).toBe('#ff0000');
 const before=await stored(page);await button(page,'Delete drawing').click();await expect.poll(async()=>(await stored(page)).length).toBe(before.length-1);await button(page,'Undo').click();await expect.poll(async()=>(await stored(page)).length).toBe(before.length);await button(page,'Redo').click();await button(page,'Undo').click();
 for(const tf of ['1m','15m','4h','1d','1w','1M','5m']){await button(page,tf).click();await expect(page.locator('.pc-status')).toContainText(`300 candles · ${tf}`);expect(await stored(page)).toEqual(before);}
 await page.reload();await expect(page.locator('.pc-status')).toContainText('300 candles');expect(await stored(page)).toEqual(before);
 await button(page,'Clear drawings').click();await page.getByRole('button',{name:'Cancel',exact:true}).click();expect((await stored(page)).length).toBe(before.length);
 await button(page,'Clear drawings').click();await page.getByRole('button',{name:'Confirm clear'}).click();await expect.poll(async()=>(await stored(page)).length).toBe(0);await button(page,'Undo').click();await expect.poll(async()=>(await stored(page)).length).toBe(before.length);
});

test('select and move a shape by actual hit test; resize/pan/zoom do not mutate time-price anchors',async({page,isMobile})=>{
 await create(page,'Trendline',isMobile);const original=(await stored(page))[0];
 // Fit/view mapping has not changed; its first screen anchor is still at the creation position.
 const a=await point(page,.3,.4);await tap(page,a,isMobile);await expect(button(page,'Edit drawing')).toBeEnabled();
 if(!isMobile){await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(a.x+25,a.y+15,{steps:8});await page.mouse.up();}
 else {const cdp=await page.context().newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x,y:a.y}]});for(let i=1;i<=5;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+i*5,y:a.y+i*3}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 await expect.poll(async()=>(await stored(page))[0].points).not.toEqual(original.points);
 const saved=await stored(page);if(!isMobile){const p=await point(page);await page.mouse.move(p.x,p.y);await page.mouse.wheel(0,-1);await page.mouse.wheel(0,1);await page.mouse.move(p.x+150,p.y+40);await page.mouse.down();await page.mouse.move(p.x+200,p.y+40,{steps:6});await page.mouse.up();await page.setViewportSize({width:1280,height:800});}
 expect(await stored(page)).toEqual(saved);
 await page.goto('/coin/solana/other-fixture-pool');await expect(page.locator('.pc-status')).toContainText('300 candles');await expect(page.locator('.pc-footer')).toContainText('0 drawings');
 await page.goto(`/coin/solana/${pair}`);await expect(page.locator('.pc-status')).toContainText('300 candles');expect(await stored(page)).toEqual(saved);
});

test('sparse real-response-shaped data reports insufficient history instead of inventing indicator points',async({page})=>{
 await page.goto('/coin/solana/sparse');await expect(page.locator('.pc-status')).toContainText('2 candles');
 await button(page,'Indicators').click();await page.getByRole('button',{name:'Settings SMA 20',exact:true}).click();await page.getByLabel('period',{exact:true}).fill('200');await page.getByRole('button',{name:'Apply settings'}).click();await page.getByRole('checkbox',{name:'Enable SMA 200',exact:true}).check();await page.getByRole('checkbox',{name:'Enable RSI 14',exact:true}).check();
 await expect(page.locator('.pc-studies')).toContainText('Insufficient history');
});

test('brush gesture and fullscreen controls use real event paths',async({page,isMobile})=>{
 await button(page,'Brush').click();const a=await point(page,.3,.4);
 if(!isMobile){await page.mouse.move(a.x,a.y);await page.mouse.down();for(let i=1;i<6;i++)await page.mouse.move(a.x+i*10,a.y+i*3);await page.mouse.up();}
 else {const cdp=await page.context().newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x,y:a.y}]});for(let i=1;i<6;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+i*10,y:a.y+i*3}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 await expect.poll(async()=>(await stored(page)).length).toBe(1);
 await button(page,'Fullscreen').click();await expect(page.locator('.pc-chart')).toHaveClass(/pc-fullscreen/);await button(page,'Exit fullscreen').click();await expect(page.locator('.pc-chart')).not.toHaveClass(/pc-fullscreen/);
});


test('all study settings open/apply/cancel, search, custom EMA removal and reset are functional',async({page})=>{
 await button(page,'Indicators').click();
 const names=await page.locator('.pc-manager button[aria-label^="Settings "]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
 for(const name of names){await page.getByRole('button',{name,exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:'Apply settings',exact:true}).click();await expect(page.getByRole('dialog',{name:'Indicators',exact:true})).toBeVisible();}
 await page.getByLabel('Search indicators').fill('MACD');await expect(page.locator('.pc-manager input[type=checkbox]')).toHaveCount(1);await page.getByLabel('Search indicators').fill('');
 await expect(button(page,'Add EMA')).toHaveCount(0);await expect(page.locator('.pc-manager button[aria-label^="Settings EMA"]')).toHaveCount(1);
 await page.getByRole('button',{name:'Settings EMA 20',exact:true}).click();await page.getByRole('button',{name:'Remove indicator',exact:true}).click();await expect(page.getByRole('checkbox',{name:'Enable EMA 20',exact:true})).not.toBeChecked();
 await button(page,'Reset indicator settings').click();await page.getByRole('button',{name:'Cancel',exact:true}).click();await button(page,'Reset indicator settings').click();await page.getByRole('button',{name:'Confirm reset',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'Enable Volume',exact:true})).toBeChecked();await expect(page.getByRole('checkbox',{name:'Enable EMA 20',exact:true})).not.toBeChecked();
});


test('native drawing pixels redraw on zoom and pan; controls do not cause page scrolling',async({page,isMobile})=>{
 test.skip(isMobile, 'Wheel/pixel regression is desktop-specific; touch creation/dragging is tested separately.');
 await create(page,'Trendline',false);
 const blank=await point(page,.9,.9);await page.mouse.click(blank.x,blank.y);
 const pixels=()=>page.locator('.pc-host').evaluate(el=>{
  let min=Infinity,max=-Infinity,count=0;
  for(const c of el.querySelectorAll('canvas')){const ctx=c.getContext('2d');if(!ctx)continue;const d=ctx.getImageData(0,0,c.width,c.height).data;const scale=c.width/parseFloat(c.style.width||c.width);
   for(let i=0;i<d.length;i+=4)if(d[i]<20&&d[i+1]>210&&d[i+1]<245&&d[i+2]>245&&d[i+3]>100){const x=(i/4%c.width)/scale;min=Math.min(min,x);max=Math.max(max,x);count++;}}
  return {min,max,count};
 });
 await expect.poll(async()=>(await pixels()).count).toBeGreaterThan(10);
 const initial=await pixels(),anchors=await stored(page),p=await point(page,.8,.7),scroll=await page.evaluate(()=>scrollY);
 await page.mouse.move(p.x,p.y);await page.mouse.wheel(0,-50);
 await expect.poll(async()=>JSON.stringify(await pixels())).not.toBe(JSON.stringify(initial));
 expect(await stored(page)).toEqual(anchors);expect(await page.evaluate(()=>scrollY)).toBe(scroll);
 const zoomed=await pixels(),pan=await point(page,.92,.9);await page.mouse.move(pan.x,pan.y);await page.mouse.down();await page.mouse.move(pan.x-25,pan.y,{steps:5});await page.mouse.up();
 await expect.poll(async()=>JSON.stringify(await pixels())).not.toBe(JSON.stringify(zoomed));
 const beforeScale=await pixels(),box=await page.locator('.pc-host').boundingBox();await page.mouse.move(box.x+box.width-25,pan.y);await page.mouse.down();await page.mouse.move(box.x+box.width-25,pan.y+35,{steps:5});await page.mouse.up();
 await expect.poll(async()=>JSON.stringify(await pixels())).not.toBe(JSON.stringify(beforeScale));expect(await stored(page)).toEqual(anchors);
});

test('out-of-order timeframe responses cannot overwrite current data; polling retains drawings',async({page})=>{
 await create(page,'Horizontal line',false);const saved=await stored(page);
 await page.route('**/api/pairs/solana/*/ohlcv?*',async route=>{
  const tf=new URL(route.request().url()).searchParams.get('timeframe');
  if(tf==='1h')await new Promise(resolve=>setTimeout(resolve,600));
  await route.fulfill({json:{candles:tf==='1h'?candles.slice(-2):candles,diagnostics:{include_empty_intervals_requested:true}}}).catch(()=>{});
 });
 await button(page,'1h').click();await button(page,'1m').click();await expect(page.locator('.pc-status')).toContainText('300 candles · 1m');
 await page.clock.install();await page.clock.fastForward('01:01');await expect(page.locator('.pc-status')).toContainText('300 candles · 1m');
 expect(await stored(page)).toEqual(saved);
});

test('RSI MACD and volume panes stay reachable at short laptop and phone viewport sizes',async({page,isMobile})=>{
 await button(page,'Indicators').click();await page.getByRole('checkbox',{name:'Enable RSI 14',exact:true}).check();await page.getByRole('checkbox',{name:'Enable MACD',exact:true}).check();await page.getByRole('button',{name:'Close indicator manager'}).click();
 if(!isMobile)await page.setViewportSize({width:1366,height:640});
 const host=page.locator('.pc-host');await host.scrollIntoViewIfNeeded();const box=await host.boundingBox();expect(box.width).toBeGreaterThan(200);expect(box.height).toBeGreaterThan(80);expect(box.height).toBeLessThan(700);
 expect(await page.locator('.pc-chart').evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBe(true);
 await expect(page.locator('.pc-studies')).toContainText('RSI 14');await expect(page.locator('.pc-studies')).toContainText('MACD');
});

test('quote-token candles are rejected instead of displayed as the selected base token',async({page})=>{
 await page.route('**/ohlcv?*',route=>route.fulfill({json:{candles,diagnostics:{token_side:'quote'}}}));
 await button(page,'1h').click();
 await expect(page.locator('.pc-chart')).toContainText('quote-token candles cannot price this token');
 await expect(page.locator('.pc-status')).not.toContainText('300 candles · 1h');
});

test('recovered Coin Details does not overflow the document at desktop tablet or phone widths',async({page})=>{
 for(const width of [1280,768,390]){
  await page.setViewportSize({width,height:844});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  await expect(page.getByRole('heading',{name:'Token information',exact:true})).toBeAttached();
  await expect(page.locator('.pc-chart')).toBeAttached();
 }
});
