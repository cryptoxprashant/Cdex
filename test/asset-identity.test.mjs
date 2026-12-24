import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {NETWORK_ASSETS,tokenIdentity,pairTokenArtwork,findTokenArtwork,safeImageUrl,movementClass} from '../frontend/app/shared/asset-identity.mjs';
test('twenty stable keys have pinned local marks or the official Robinhood Chain asset',async()=>{
 const keys=['ethereum','bsc','solana','base','polygon','arbitrum','avalanche','optimism','fantom','tron','robinhood','sui','ton','aptos','sei','zksync','linea','scroll','mantle','berachain'];
 assert.deepEqual(Object.keys(NETWORK_ASSETS),keys);
 for(const key of keys){const n=NETWORK_ASSETS[key];assert.match(n.color,/^#[0-9a-f]{6}$/i);if(key==='robinhood'){assert.equal(n.src,'https://cdn.robinhood.com/assets/generated_assets/hoodchain_docsite/feather-dark.svg');continue;}const svg=await readFile(new URL('../frontend/public'+n.src,import.meta.url),'utf8');assert.match(svg,/<svg/);assert.doesNotMatch(svg,/<script|onload=|href\s*=|<foreignObject/i);}
 assert.equal(NETWORK_ASSETS.fantom.name,'Sonic');assert.equal(NETWORK_ASSETS.robinhood.name,'Robinhood Chain');
});
test('logos require exact network and token contract, never ticker or pool address',()=>{
 const a='0x'+'a'.repeat(40),b='0x'+'b'.repeat(40),url='https://assets.example/token.png';
 const pair={chain:'ethereum',pair_address:b,token0_address:a,token0_symbol:'SAME',token0_image_url:url};
 assert.equal(pairTokenArtwork(pair,'ethereum',a.toUpperCase().replace('0X','0x')),url);
 assert.equal(pairTokenArtwork(pair,'base',a),null);assert.equal(pairTokenArtwork(pair,'ethereum',b),null);
 assert.equal(pairTokenArtwork({...pair,token0_address:null},'ethereum',a),null);
 assert.equal(findTokenArtwork([pair],'ethereum',a),url);assert.equal(findTokenArtwork([pair],'base',a),null);
 assert.equal(tokenIdentity('ethereum','SAME'),null);
});
test('native case-sensitive tokens never share icons, missing identity never borrows a logo',()=>{
 const pair={chain:'solana',token0_address:'CaseMint',token0_image_url:'https://assets.example/sol.png'};
 assert.ok(pairTokenArtwork(pair,'solana','CaseMint'));assert.equal(pairTokenArtwork(pair,'solana','casemint'),null);
 for(const value of [null,undefined,'',' CaseMint'])assert.equal(tokenIdentity('solana',value),null);
 assert.equal(tokenIdentity('not-a-chain','CaseMint'),null);
});
test('unsafe image protocols and embedded credentials fail closed',()=>{
 for(const url of ['http://example.com/a','javascript:alert(1)','data:image/svg+xml,x','https://user:pass@example.com/a','/symbol.png',null])assert.equal(safeImageUrl(url),null);
 assert.equal(safeImageUrl('https://example.com/a.png'),'https://example.com/a.png');
});
test('market color never treats missing, zero or invalid change as positive or negative',()=>{
 for(const value of [null,undefined,'','invalid',0,'0'])assert.equal(movementClass(value),'asset-neutral');
 assert.equal(movementClass('1.2'),'asset-positive');assert.equal(movementClass(-3),'asset-negative');
});
