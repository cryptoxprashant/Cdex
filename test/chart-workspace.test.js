import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceIndicators,paneHeights} from '../frontend/app/shared/chart-workspace.mjs';
import {study} from '../frontend/app/shared/chart-indicators.mjs';
test('approved catalog has one editable EMA and SMA entry, thin lines and unchanged math',()=>{
 const configs=workspaceIndicators();assert.equal(configs.filter(c=>c.kind==='EMA').length,1);assert.equal(configs.filter(c=>c.kind==='SMA').length,1);
 assert.equal(new Set(configs.map(c=>c.id)).size,configs.length);assert.ok(configs.every(c=>c.width===1));assert.equal(configs.find(c=>c.kind==='EMA').settings.period,20);
 const rows=Array.from({length:40},(_,i)=>({time:i+1,open:i+1,high:i+2,low:i+.5,close:i+1,volume:1}));
 assert.deepEqual(study(rows,'EMA',configs.find(c=>c.kind==='EMA').settings),study(rows,'EMA',{period:20,source:'close'}));
});
test('pane allocations stay inside bounded canvas rather than growing by indicator count',()=>{
 for(const height of [180,280,480])for(const count of [0,1,3,6]){const sizes=paneHeights(height,count);assert.equal(sizes.length,count+1);assert.ok(sizes.every(x=>x>0));assert.ok(sizes.reduce((a,b)=>a+b,0)<=height+1);}
});
