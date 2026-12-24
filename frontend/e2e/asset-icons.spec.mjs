import {test,expect} from '@playwright/test';
const a='0x'+'a'.repeat(40),b='0x'+'b'.repeat(40),c='0x'+'c'.repeat(40);
const rows=[
 {id:1,chain:'ethereum',pair_address:b,token0_address:a,token1_address:c,token0_symbol:'SAME',token1_symbol:'USDT',token0_image_url:'https://icons.example/eth.png',price_usd:1,liquidity_usd:200000,volume_24h_usd:10,price_change_24h:2,dex_id:'FIXTURE'},
 {id:2,chain:'base',pair_address:b,token0_address:a,token1_address:c,token0_symbol:'SAME',token1_symbol:'USDT',token0_image_url:'https://icons.example/base.png',price_usd:2,liquidity_usd:200000,volume_24h_usd:20,price_change_24h:-3,dex_id:'FIXTURE'},
 {id:3,chain:'solana',pair_address:'PoolCase',token0_address:'MintCase',token0_symbol:'BROKEN',token1_symbol:'SOL',token0_image_url:'https://icons.example/broken.png',liquidity_usd:200000,price_change_24h:null},
 {id:4,chain:'solana',pair_address:'NoMint',token0_symbol:'SAME',token0_image_url:'https://icons.example/eth.png',liquidity_usd:200000}
];
const featured=[{chain:'base',token_address:a,token_name:'Base token',placement_tier:'front'},
 {chain:'ethereum',token_address:a,token_name:'Ethereum token',placement_tier:'front'},
 {chain:'solana',token_address:'mintcase',token_name:'Wrong case',placement_tier:'extended'}];
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#54c5ff"/></svg>';
let errors,images;
test.beforeEach(async({page})=>{
 errors=[];images=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin==='http://127.0.0.1:3120')return route.continue();
  if(u.hostname==='cdn.robinhood.com')return route.fulfill({contentType:'image/svg+xml',body:svg});
  if(u.hostname==='icons.example'){images.push(u.pathname);return u.pathname.includes('broken')?route.fulfill({status:404,body:''}):route.fulfill({contentType:'image/svg+xml',body:svg});}
  if(u.pathname==='/api/promotions/featured-tokens')return route.fulfill({json:featured});
  if(u.pathname==='/api/pairs'||u.pathname==='/api/pairs/all')return route.fulfill({json:u.searchParams.has('network')?rows.filter(p=>p.chain===u.searchParams.get('network')):rows});
  if(u.pathname==='/api/pairs/ethereum/'+b)return route.fulfill({json:rows[0]});
  if(u.pathname.endsWith('/ohlcv'))return route.fulfill({json:{candles:[[1700000000,1,1.1,.9,1,0]],diagnostics:{token_side:'base'}}});
  if(u.pathname.endsWith('/trades'))return route.fulfill({json:{trades:[]}});
  if(u.pathname.startsWith('/api/'))return route.fulfill({json:[]});
  return route.abort();
 });
});
test.afterEach(()=>expect(errors).toEqual([]));
for(const width of [1280,768,390])test(`logos, identity fallbacks and compact market layouts at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.goto('/');
 const table=page.getByRole('region',{name:'All Pairs market table',exact:true});await expect(table.getByText('BROKEN')).toBeVisible();
 const eth=table.locator('[data-token-identity="ethereum:'+a+'"] img');const base=table.locator('[data-token-identity="base:'+a+'"] img');
 await expect(eth).toHaveAttribute('src','https://icons.example/eth.png');await expect(base).toHaveAttribute('src','https://icons.example/base.png');
 await expect.poll(()=>eth.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
 await expect(table.getByRole('img',{name:'BROKEN logo unavailable',exact:true})).toBeVisible();
 await expect(table.getByRole('img',{name:'SAME logo unavailable',exact:true})).toHaveCount(1);
 await expect(table.locator('td.asset-positive')).toHaveText('+2.00%');await expect(table.locator('td.asset-negative')).toHaveText('-3.00%');
 await expect(table.locator('td.asset-neutral')).toHaveCount(2);
 const networkImages=page.locator('.side-networks img');await expect(networkImages).toHaveCount(20);
 expect(await networkImages.evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0))).toBe(true);
 await page.getByLabel('Filter pairs by network').selectOption('base');
 await expect(page.locator('.market-tools .asset-network-select img')).toHaveAttribute('src','/networks/base.svg');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.goto('/liquidity');await expect(page.getByRole('region',{name:'Liquidity market table'}).locator('.asset-token-icon')).toHaveCount(4);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('Featured ordering untouched and same-symbol contracts cannot borrow another chain/native-case artwork',async({page})=>{
 await page.goto('/');const front=page.locator('.cdex-featured-list .asset-token-icon img');await expect(front).toHaveCount(2);
 await expect(front.nth(0)).toHaveAttribute('src','https://icons.example/base.png');await expect(front.nth(1)).toHaveAttribute('src','https://icons.example/eth.png');
 await page.getByRole('button',{name:'Open all featured tokens'}).click();const dialog=page.getByRole('dialog',{name:'All featured tokens'});
 await expect(dialog.locator('.cdex-featured-name b')).toHaveText(['Base token','Ethereum token','Wrong case']);
 await expect(dialog.getByRole('img',{name:'Wrong case logo unavailable'})).toBeVisible();
});
test('Coin Details token artwork and network badge load without altering reported values',async({page})=>{
 await page.goto('/coin/ethereum/'+b);await expect(page.locator('.coin-avatar img')).toHaveAttribute('src','https://icons.example/eth.png');
 await expect(page.locator('.coin-name .asset-network-badge')).toHaveText('Ethereum');
 await expect(page.locator('.coin-hero-price strong')).toHaveText('$1.00');
 await expect(page.locator('.coin-contract-panel')).toContainText(a);
});
test('token identity and URL changes remount artwork; failed image never hides fallback after filtering',async({page})=>{
 await page.goto('/');await expect(page.getByRole('img',{name:'BROKEN logo unavailable'}).first()).toBeVisible();
 await page.getByLabel('Filter pairs by network').selectOption('base');
 const table=page.getByRole('region',{name:'All Pairs market table',exact:true});await expect(table.locator('.asset-token-icon img')).toHaveAttribute('src','https://icons.example/base.png');
 await page.getByLabel('Filter pairs by network').selectOption('solana');await expect(table.getByRole('img',{name:'BROKEN logo unavailable'})).toBeVisible();
});
test('network image failure shows neutral fallback rather than another network mark',async({page})=>{
 await page.route('**/networks/ethereum.svg',route=>route.fulfill({status:404,body:''}));
 await page.goto('/');
 await expect(page.locator('.side-networks [aria-label="Ethereum logo unavailable"]')).toBeVisible();
 await expect(page.locator('.side-networks img[src="/networks/base.svg"]')).toBeVisible();
});
