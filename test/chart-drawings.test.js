import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAWING_TOOLS, anchorCount, storageKey, validateDrawing, encodeDrawings, decodeDrawings, historyStep, timeToLogical, logicalToTime, clipLine, geometry, hitTest, moveDrawing } from '../frontend/app/shared/chart-drawings.mjs';
const drawing=(tool='trend')=>({id:tool,tool,points:[{time:100,price:10},{time:200,price:20},{time:120,price:30}].slice(0,anchorCount(tool)),color:'#00e5ff',width:2,text:'My note'});
const project=p=>({x:p.time,y:p.price});
test('time-price anchors round trip across timeframes, sparse gaps, future and rolled windows',()=>{
 const minute=[{time:100},{time:160},{time:340}],five=[{time:100},{time:400}],rolled=[{time:160},{time:340},{time:400}];
 for(const [rows,interval] of [[minute,60],[five,300],[rolled,60]])for(const time of [40,100,130,160,250,340,500]){
  assert.ok(Math.abs(logicalToTime(timeToLogical(time,rows,interval),rows,interval)-time)<1e-8);
 }
 assert.notEqual(timeToLogical(250,minute,60),timeToLogical(250,five,300));
 assert.equal(drawing().points[0].time,100);
});
test('every visible drawing has distinct geometry and validated anchor contract',()=>{
 for(const tool of Object.keys(DRAWING_TOOLS)){const d=drawing(tool);assert.equal(validateDrawing(d),true,tool);const g=geometry(d,project,500,400);assert.ok(g.lines.length||g.labels.length,tool);}
 assert.equal(geometry(drawing('channel'),project,500,400).lines.length,4);
 assert.equal(geometry(drawing('fib'),project,500,400).labels.length,7);
 assert.equal(geometry(drawing('rectangle'),project,500,400).lines.length,4);
 assert.equal(geometry(drawing('vertical'),project,500,800).lines[0][1].y,800);
});
test('ray and extended line clip to actual viewport rather than arbitrary multipliers',()=>{
 const a={x:100,y:100},b={x:200,y:200};
 assert.deepEqual(clipLine(a,b,300,400,'ray'),[a,{x:300,y:300}]);
 assert.deepEqual(clipLine(a,b,300,400,'line'),[{x:0,y:0},{x:300,y:300}]);
 assert.equal(clipLine({x:-10,y:0},{x:-10,y:40},300,400,'line'),null);
});
test('hit testing selects handles, segments and text without enabling a blocking SVG layer',()=>{
 const d=drawing();assert.deepEqual(hitTest([d],{x:100,y:10},project,500,400),{id:'trend',anchor:0});
 assert.deepEqual(hitTest([d],{x:150,y:15},project,500,400),{id:'trend',anchor:null});
 assert.equal(hitTest([d],{x:10,y:300},project,500,400),null);
 assert.equal(hitTest([drawing('text')],{x:130,y:9},project,500,400).id,'text');
});
test('move whole drawing or edit one handle preserves time-price semantics without mutating original',()=>{
 const d=drawing();const moved=moveDrawing(d,{time:100,price:10},{time:130,price:12});assert.deepEqual(moved.points,[{time:130,price:12},{time:230,price:22}]);
 assert.deepEqual(moveDrawing(d,{time:100,price:10},{time:130,price:12},0).points,[{time:130,price:12},{time:200,price:20}]);
 assert.equal(d.points[0].time,100);
});
test('undo redo delete clear and pair-local reload are lossless; commits reset redo',()=>{
 let h={past:[],present:[],future:[]};const commit=a=>h=historyStep(h,{type:'commit',drawings:a});
 const d=drawing();commit([d]);commit([]);h=historyStep(h,{type:'undo'});assert.deepEqual(h.present,[d]);h=historyStep(h,{type:'redo'});assert.deepEqual(h.present,[]);
 h=historyStep(h,{type:'undo'});commit([drawing('text')]);assert.equal(h.future.length,0);
 assert.deepEqual(decodeDrawings(encodeDrawings(h.present)),h.present);
 assert.notEqual(storageKey('solana','ABC'),storageKey('solana','abc'));assert.notEqual(storageKey('base','ABC'),storageKey('solana','ABC'));
 assert.deepEqual(historyStep(h,{type:'load',drawings:[d]}),{past:[],present:[d],future:[]});
});
test('local storage rejects corrupt/nonfinite/unsupported/oversized drawing records',()=>{
 for(const value of ['oops','{}','{"version":2,"drawings":[]}'])assert.deepEqual(decodeDrawings(value),[]);
 assert.equal(validateDrawing({...drawing(),tool:'proxy-url'}),false);
 assert.equal(validateDrawing({...drawing(),points:[{time:1,price:NaN}]}),false);
 assert.equal(decodeDrawings(encodeDrawings(Array.from({length:150},()=>drawing()))).length,100);
});

test('native primitive recomputes rendered coordinates on each draw after pan, zoom and resize',async()=>{
 const {DrawingPrimitive}=await import('../frontend/app/shared/chart-drawings.mjs');let xScale=1,xOffset=0,yScale=1;
 const data={rows:[{time:100},{time:200}],interval:100,drawings:[drawing()],selected:null};
 const p=new DrawingPrimitive(()=>data);p.attached({chart:{timeScale:()=>({logicalToCoordinate:i=>i*100*xScale+xOffset})},series:{priceToCoordinate:price=>price*yScale},requestUpdate(){}});
 const calls=[];const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},moveTo(x,y){calls.push([x,y]);},lineTo(x,y){calls.push([x,y]);},stroke(){},fillText(){},arc(){},fill(){}};
 p.draw(ctx,{width:500,height:400});assert.deepEqual(calls,[[0,10],[100,20]]);
 xScale=2;xOffset=30;yScale=3;calls.length=0;p.draw(ctx,{width:800,height:600});assert.deepEqual(calls,[[30,30],[230,60]]);
 assert.deepEqual(data.drawings[0].points,[{time:100,price:10},{time:200,price:20}]);
});

test('monthly off-window transforms honor leap/calendar month lengths, never nominal 30-day anchors',()=>{
 const january=Date.UTC(2024,0,1)/1000,february=Date.UTC(2024,1,1)/1000,march=Date.UTC(2024,2,1)/1000;
 const rows=[{time:january}];assert.equal(logicalToTime(1,rows,2592000,'1M'),february);assert.equal(logicalToTime(2,rows,2592000,'1M'),march);
 for(const time of [january-15*86400,february+14*86400,march])assert.ok(Math.abs(logicalToTime(timeToLogical(time,rows,2592000,'1M'),rows,2592000,'1M')-time)<1e-7);
});
