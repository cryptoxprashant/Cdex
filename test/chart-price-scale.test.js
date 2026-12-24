import test from 'node:test';
import assert from 'node:assert/strict';
import {wheelPriceRange,installPriceAxisWheel} from '../frontend/app/shared/chart-price-scale.mjs';
import {minimumHistory,studyAvailability,study} from '../frontend/app/shared/chart-indicators.mjs';
test('wheel span zooms both ways, anchors pointer, supports delta units and bounds repeat zoom',()=>{
 const base={from:90,to:110};
 const inward=wheelPriceRange(base,base,-100,0,480,.25);assert.ok(inward.to-inward.from<20);
 const outward=wheelPriceRange(inward,base,100,0,480,.25);assert.ok(Math.abs(outward.from-90)<1e-10);
 assert.ok(Math.abs(inward.to-(inward.to-inward.from)*.25-105)<1e-10);
 assert.deepEqual(wheelPriceRange(base,base,1,1),wheelPriceRange(base,base,16,0));
 assert.deepEqual(wheelPriceRange(base,base,1,2,100),wheelPriceRange(base,base,100,0,100));
 let range=base;for(let i=0;i<1000;i++)range=wheelPriceRange(range,base,-100);assert.ok(range.to-range.from>=1.999999);
 for(let i=0;i<1000;i++)range=wheelPriceRange(range,base,100);assert.ok(range.to-range.from<=200.000001);
 assert.equal(wheelPriceRange(null,base,5),null);assert.equal(wheelPriceRange(base,base,0),null);
});
test('axis listener changes price only over matching pane right axis; plot keeps native handling; cleanup works',()=>{
 let listener,range={from:0,to:100},stops=0,prevents=0,removed=false;
 const host={addEventListener(n,fn,opts){assert.equal(n,'wheel');assert.equal(opts.passive,false);listener=fn},removeEventListener(n,fn){assert.equal(fn,listener);removed=true}};
 const scale={width:()=>90,getVisibleRange:()=>range,setVisibleRange:r=>range=r};
 const pane={getHTMLElement:()=>({getBoundingClientRect:()=>({top:10,bottom:210,right:600,height:200})}),priceScale:()=>scale};
 const control=installPriceAxisWheel(host,()=>({panes:()=>[pane]}));
 const e={clientX:550,clientY:100,deltaY:-50,deltaMode:0,cancelable:true,preventDefault(){prevents++},stopImmediatePropagation(){stops++}};
 listener(e);assert.equal(stops,1);assert.equal(prevents,1);assert.ok(range.to-range.from<100);
 const saved=range;listener({...e,clientX:100});assert.equal(stops,1);assert.equal(range,saved);
 control.reset();control.destroy();assert.equal(removed,true);
});
test('warmup explanations count required and available candles instead of promising a plot',()=>{
 const rows=[{time:1,open:1,high:2,low:1,close:1,volume:1}];
 for(const [kind,settings,count] of [['EMA',{period:200},200],['SMA',{period:20},20],['RSI',{period:14},15],['MACD',{},34],['Bollinger',{},20]]){
  assert.equal(minimumHistory(kind,settings),count);assert.match(studyAvailability(rows,kind,settings,study(rows,kind,settings)),new RegExp(`requires ${count} candles; 1 available`));
 }
 for(const kind of ['VWAP','VWMA','MFI'])assert.match(studyAvailability(rows,kind,{},study(rows,kind)),/Requires base-token volume/);
});
