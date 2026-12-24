import test from 'node:test';
import assert from 'node:assert/strict';
import { average, rsi, study, DEFINITIONS, initialIndicators, indicatorPoints, validateSettings } from '../frontend/app/shared/chart-indicators.mjs';
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const rows=values=>values.map((close,i)=>({time:1700000000+i*60,open:close,high:close+1,low:close-1,close,volume:10}));

test('SMA/EMA/Wilder averages: hand-calculated seeds and recurrences; null stays warm-up',()=>{
 assert.deepEqual(average([1,2,3,4,5],3),[null,null,2,3,4]);
 assert.deepEqual(average([1,2,3,7,5],3,'ema'),[null,null,2,4.5,4.75]);
 near(average([1,2,3,7],3,'rma')[3],11/3);
 assert.deepEqual(average([null,null,3,6,9],3),[null,null,null,null,6]);
});
test('RSI matches published Wilder worked-example prices, not the previous sum-seed bug',()=>{
 // Wilder worksheet values commonly reproduced in ChartSchool RSI calculation examples.
 const closes=[44.34,44.09,44.15,43.61,44.33,44.83,45.10,45.42,45.84,46.08,45.89,46.03,45.61,46.28,46.28,46.00,46.03,46.41,46.22,45.64,46.21];
 const result=rsi(closes,14);
 near(result[14],70.464135,1e-5); near(result[15],66.249619,1e-5);near(result[20],62.880718,1e-5);
 assert.equal(result.slice(0,14).every(x=>x===null),true);
 assert.equal(rsi(Array(20).fill(5),14).at(-1),50);
 assert.equal(rsi(Array.from({length:20},(_,i)=>i+1),14).at(-1),100);
 assert.equal(rsi(Array.from({length:20},(_,i)=>20-i),14).at(-1),0);
});
test('MACD independently hand-calculated short periods and signal warm-up',()=>{
 const [m,s,h]=study(rows([1,2,3,4,5,6]),'MACD',{fast:2,slow:3,signal:2});
 assert.deepEqual(m.values,[null,null,.5,.5,.5,.5]);
 assert.deepEqual(s.values,[null,null,null,.5,.5,.5]);
 assert.deepEqual(h.values,[null,null,null,0,0,0]);
});
test('ATR includes gap true range and uses Wilder smoothing, not a rolling SMA',()=>{
 const r=[{high:11,low:9,close:10},{high:16,low:14,close:15},{high:15,low:12,close:13},{high:14,low:10,close:11},{high:12,low:9,close:10}];
 const a=study(r,'ATR',{period:3})[0].values;
 near(a[2],11/3); near(a[3],34/9);near(a[4],95/27);
});
test('ADX seed/recurrence match a separate directional-movement sum implementation',()=>{
 const r=rows([10,12,11,15,13,14,18,16,20,17,19,22]); const n=3;
 // Independent reference keeps smoothed SUMS (production keeps RMA averages).
 let tr=0,p=0,m=0,dx=[],expected=null;const out=Array(r.length).fill(null);
 for(let i=1;i<r.length;i++){
  const u=r[i].high-r[i-1].high,d=r[i-1].low-r[i].low;
  const t=Math.max(r[i].high-r[i].low,Math.abs(r[i].high-r[i-1].close),Math.abs(r[i].low-r[i-1].close));
  const plus=u>d&&u>0?u:0,minus=d>u&&d>0?d:0;
  if(i<=n){tr+=t;p+=plus;m+=minus;}else{tr=tr-tr/n+t;p=p-p/n+plus;m=m-m/n+minus;}
  if(i>=n){const a=tr?100*p/tr:0,b=tr?100*m/tr:0;dx.push(a+b?100*Math.abs(a-b)/(a+b):0);
   if(dx.length===n)expected=dx.reduce((x,y)=>x+y,0)/n;else if(dx.length>n)expected=(expected*(n-1)+dx.at(-1))/n;
   out[i]=expected;
  }
 }
 const actual=study(r,'ADX',{period:n})[0].values;
 out.forEach((x,i)=>x===null?assert.equal(actual[i],null):near(actual[i],x));
 assert.equal(study(rows(Array.from({length:40},(_,i)=>i+1)),'ADX')[0].values.at(-1),100);
});
test('Stochastic %K/%D and StochRSI do not coerce missing inputs to zero',()=>{
 const r=rows([1,2,3,4,5]);const [k,d]=study(r,'Stochastic',{period:3,smooth:1,signal:2});
 near(k.values[2],75);assert.equal(d.values[2],null);near(d.values[3],75);
 const [a,b]=study(rows(Array.from({length:60},(_,i)=>10+(i%7))),'Stochastic RSI');
 assert.equal(a.values.findIndex(Number.isFinite),29);assert.equal(b.values.findIndex(Number.isFinite),31);
});
test('all required moving average presets independently exist; SMA200 needs 200 bars',()=>{
 const initial=initialIndicators();
 for(const n of [9,20,50,100,200])assert.ok(initial.some(x=>x.kind==='EMA'&&x.settings.period===n));
 for(const n of [20,50,200]){assert.ok(initial.some(x=>x.kind==='SMA'&&x.settings.period===n));near(study(rows(Array.from({length:210},(_,i)=>i+1)),'SMA',{period:n})[0].values[n-1],(n+1)/2);}
 assert.equal(study(rows([1,2]),'SMA',{period:200})[0].values.every(x=>x===null),true);
});
test('Bollinger uses explicit population deviation; weighted averages use correct denominators',()=>{
 const [mid,upper,lower]=study(rows([1,2,3]),'Bollinger',{period:3,multiplier:2});
 near(mid.values[2],2);near(upper.values[2],2+2*Math.sqrt(2/3));near(lower.values[2],2-2*Math.sqrt(2/3));
 near(study(rows([1,2,3]),'WMA',{period:3})[0].values[2],14/6);
 const r=rows([1,2,3]);r[2].volume=20;near(study(r,'VWMA',{period:3},'base')[0].values[2],2.25);
});
test('VWAP never treats USD turnover as base quantity or fabricates zero-denominator values',()=>{
 const r=rows([10,20]);r[0].volume=0;r[1].volume=0;
 assert.ok(study(r,'VWAP')[0].unavailable);assert.deepEqual(study(r,'VWAP',{},'base')[0].values,[null,null]);
 r[0].volume=1;r[1].volume=3;near(study(r,'VWAP',{},'base')[0].values[1],17.5);
 r[1].time=r[0].time+86400;near(study(r,'VWAP',{},'base')[0].values[1],20);
 for(const k of ['MFI','VWMA'])assert.ok(study(r,k)[0].unavailable);
});
test('preserved studies: flat edge policies, actual-volume source, full Ichimoku output',()=>{
 const r=rows(Array(80).fill(10));
 for(const [kind,value] of [['CCI',0],['ROC',0],['OBV',0],['MFI',50],['Williams %R',-50]])near(study(r,kind,{},'base')[0].values.at(-1),value);
 assert.equal(study(r,'Ichimoku').length,5);
 assert.deepEqual(study(r,'Ichimoku').map(x=>x.offset||0),[0,0,26,26,-26]);
 assert.equal(study(r,'Donchian').length,3);assert.equal(study(r,'Supertrend')[0].values.every(x=>x===null||Number.isFinite(x)),true);
 assert.deepEqual(study(r,'Volume')[0].values,r.map(x=>x.volume));
});
test('every visible study handles real-row-shaped input without mutation and has valid settings',()=>{
 const r=rows(Array.from({length:300},(_,i)=>10+Math.sin(i)));const original=structuredClone(r);
 for(const kind of Object.keys(DEFINITIONS))for(const output of study(r,kind))assert.equal(output.values.length,r.length);
 assert.deepEqual(r,original);assert.equal(validateSettings('EMA',{period:1.5}),false);assert.equal(validateSettings('MACD',{fast:30,slow:10}),false);
 assert.equal(validateSettings('RSI',{lower:80,upper:20}),false);
 const output=indicatorPoints(r,study(r,'SMA',{period:20})[0],60);assert.equal(output.length,300);assert.deepEqual(output[0],{time:r[0].time});
});

test('Supertrend hand-worked gap/reversal case retains final bands across direction changes',()=>{
 const values=study(rows([10,12,14,11,8,12,15]),'Supertrend',{period:3,multiplier:2})[0].values;
 const expected=[null,null,26/3,26/3,400/27,400/27,15-2*(962/243)];
 expected.forEach((x,i)=>x===null?assert.equal(values[i],null):near(values[i],x));
});
test('CCI/ROC/OBV/MFI/Williams and Donchian match simple independently computed sequences',()=>{
 const r=rows([1,2,3,4]);r.forEach((x,i)=>x.volume=i+1);
 near(study(r,'CCI',{period:3})[0].values[2],100);
 near(study(r,'ROC',{period:2})[0].values[2],200);
 assert.deepEqual(study(r,'OBV')[0].values,[0,2,5,9]);
 near(study(r,'MFI',{period:2},'base')[0].values[2],100);
 near(study(r,'Williams %R',{period:3})[0].values[2],-25);
 const channels=study(r,'Donchian',{period:3});assert.deepEqual(channels.map(x=>x.values[2]),[4,2,0]);
});
test('Ichimoku uses complete five outputs with independently configured windows and offsets',()=>{
 const out=study(rows([1,2,3,4,5]),'Ichimoku',{conversion:2,base:3,span:4,displacement:2});
 near(out[0].values[3],3.5);near(out[1].values[3],3);near(out[2].values[3],3.25);near(out[3].values[3],2.5);
 assert.equal(out[4].values[3],4);assert.equal(out[4].offset,-2);
});
