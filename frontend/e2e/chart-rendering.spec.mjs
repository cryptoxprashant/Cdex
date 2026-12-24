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


async function colorPixels(page,color){
 return page.locator('.pc-host').evaluate((el,color)=>{
  const rgb=color.match(/../g).map(x=>parseInt(x,16));let count=0,minY=Infinity,maxY=-Infinity;const layers=[];
  for(const canvas of el.querySelectorAll('canvas')){const ctx=canvas.getContext('2d');if(!ctx)continue;const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;let hits=0;
   for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-rgb[0])<10&&Math.abs(data[i+1]-rgb[1])<10&&Math.abs(data[i+2]-rgb[2])<10&&data[i+3]>150){count++;hits++;const y=Math.floor(i/4/canvas.width);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}if(hits>10)layers.push(canvas.getBoundingClientRect().top-el.getBoundingClientRect().top);}
  return {count,minY,maxY,layers};
 },color.replace('#',''));
}
async function enableColored(page,name,color){
 await button(page,'Indicators').click();
 if(name.startsWith('EMA ')&&name!=='EMA 20'&&!(await page.getByRole('checkbox',{name:'Enable '+name,exact:true}).count())){const settings=page.locator('.pc-manager button[aria-label^="Settings EMA"]');await settings.click();await page.getByLabel('period',{exact:true}).fill(name.split(' ')[1]);await page.getByRole('button',{name:'Apply settings'}).click();}
 await page.getByRole('checkbox',{name:'Enable '+name,exact:true}).check();
 await page.getByRole('button',{name:'Settings '+name,exact:true}).click();await page.getByLabel('Indicator color',{exact:true}).fill(color);await page.getByRole('button',{name:'Apply settings',exact:true}).click();
 await page.getByRole('button',{name:'Close indicator manager'}).click();
}
test('overlay plots real magenta EMA pixels and removes them when disabled',async({page})=>{
 await enableColored(page,'EMA 20','#ff00ff');
 await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBeGreaterThan(40);
 await page.getByRole('button',{name:'Disable EMA 20',exact:true}).click();
 await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBe(0);
});
test('right price-axis wheel changes vertical pixels without moving page',async({page,isMobile})=>{
 test.skip(isMobile,'Physical mouse wheel covered by desktop project; touch regressions separate.');
 await enableColored(page,'EMA 20','#ff00ff');await button(page,'Fullscreen').click();await page.locator('.pc-host').scrollIntoViewIfNeeded();
 await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBeGreaterThan(40);
 await button(page,'Fit data').click();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const box=await page.locator('.pc-host').boundingBox();await page.mouse.move(box.x+box.width-20,box.y+150);
 const timeAxis=page.locator('.pc-host tr').last().locator('canvas').first();const beforeTime=await timeAxis.screenshot();
 const initial=await colorPixels(page,'#ff00ff'),scroll=await page.evaluate(()=>scrollY);
 await page.mouse.wheel(0,-100);
 await expect.poll(async()=>JSON.stringify(await colorPixels(page,'#ff00ff'))).not.toBe(JSON.stringify(initial));
 expect(await page.evaluate(()=>scrollY)).toBe(scroll);
 expect(await timeAxis.screenshot(),'right-axis wheel must not zoom time').toEqual(beforeTime);
 const inward=await colorPixels(page,'#ff00ff');expect(inward.maxY-inward.minY).toBeGreaterThan(initial.maxY-initial.minY);
 await page.mouse.wheel(0,100);await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).maxY-(await colorPixels(page,'#ff00ff')).minY).toBeLessThan(inward.maxY-inward.minY);
 for(let i=0;i<80;i++)await page.mouse.wheel(0,-5000);
 expect(await page.locator('.pc-host').boundingBox()).toEqual(box);
 await button(page,'Fit data').click();await expect.poll(async()=>Math.abs((await colorPixels(page,'#ff00ff')).count-initial.count)).toBeLessThan(10);
 await button(page,'Exit fullscreen').click();
 // This design fits the desktop viewport by intent. Give the controlled test
 // document actual overflow before asserting normal scroll outside the canvas.
 await page.evaluate(()=>{const spacer=document.createElement('div');spacer.style.height='100vh';spacer.dataset.testScrollSpace='true';document.body.appendChild(spacer)});
 await page.locator('.pc-header strong').scrollIntoViewIfNeeded();const outside=await page.locator('.pc-header strong').boundingBox();
 await page.mouse.move(outside.x+10,outside.y+5);const beforeScroll=await page.evaluate(()=>scrollY);await page.mouse.wheel(0,100);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(beforeScroll);
});

test('multiple overlays and oscillators paint distinct canvases and removal removes plotted pixels',async({page})=>{
 for(const [name,color]of [['EMA 20','#ff00ff'],['WMA 20','#ff8800'],['SMA 20','#bb00ff'],['Bollinger 20','#ffffff'],['RSI 14','#00ffff'],['MACD','#ff0088']]){
  await enableColored(page,name,color);
  await expect.poll(async()=>(await colorPixels(page,color)).count,name+' must paint pixels').toBeGreaterThan(40);
 }
 const rsi=await colorPixels(page,'#00ffff'),macd=await colorPixels(page,'#ff0088'),ema=await colorPixels(page,'#ff00ff');
 expect(rsi.layers.some(x=>!macd.layers.includes(x))).toBe(true);expect(rsi.layers.every(x=>!ema.layers.includes(x))).toBe(true);
 await page.getByRole('button',{name:'Disable RSI 14',exact:true}).click();await expect.poll(async()=>(await colorPixels(page,'#00ffff')).count).toBe(0);
 await expect.poll(async()=>(await colorPixels(page,'#ff0088')).count).toBeGreaterThan(40);
 await page.getByRole('button',{name:'Disable EMA 20',exact:true}).click();await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBe(0);
 await expect.poll(async()=>(await colorPixels(page,'#ff8800')).count).toBeGreaterThan(40);
});
test('new overlays are visible after manual price scaling and timeframe recalculates without losing settings',async({page})=>{
 await page.locator('.pc-host').scrollIntoViewIfNeeded();let box=await page.locator('.pc-host').boundingBox();
 await page.mouse.move(box.x+box.width-20,box.y+80);for(let i=0;i<20;i++)await page.mouse.wheel(0,-100);
 await enableColored(page,'EMA 200','#ff00ff');await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBeGreaterThan(40);
 const before=await colorPixels(page,'#ff00ff');
 await page.route('**/ohlcv?*',route=>route.fulfill({json:{candles:candles.map(r=>[r[0],r[1]*2,r[2]*2,r[3]*2,r[4]*2,r[5]]),diagnostics:{token_side:'base'}}}));
 await button(page,'1h').click();await expect(page.locator('.pc-status')).toContainText('300 candles · 1h');
 await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBeGreaterThan(40);
 await expect(page.locator('.pc-studies')).toContainText('EMA 200');
 await page.getByRole('button',{name:'Disable EMA 200',exact:true}).click();await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBe(0);
 for(let i=0;i<3;i++){await enableColored(page,'EMA 200','#ff00ff');await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBeGreaterThan(40);await page.getByRole('button',{name:'Disable EMA 200',exact:true}).click();}
 await expect.poll(async()=>(await colorPixels(page,'#ff00ff')).count).toBe(0);
});
test('sparse candles explain exact warmup; volume-weighted indicators never substitute USD turnover',async({page})=>{
 await page.goto('/coin/solana/sparse');await expect(page.locator('.pc-status')).toContainText('2 candles');
 for(const [name,required]of [['EMA 20',20],['SMA 20',20],['RSI 14',15],['MACD',34]]){
  await button(page,'Indicators').click();await page.getByRole('checkbox',{name:'Enable '+name,exact:true}).check();await page.getByRole('button',{name:'Close indicator manager'}).click();
  await expect(page.locator('.pc-studies')).toContainText(`requires ${required} candles; 2 available`);
 }
 for(const name of ['VWAP','VWMA 20','MFI 14']){await enableColored(page,name,'#ff00ff');await expect(page.locator('.pc-studies')).toContainText('Requires base-token volume');}
 expect((await colorPixels(page,'#ff00ff')).count).toBe(0);
});
