export const DRAWING_TOOLS = {
 trend:'Trendline',horizontal:'Horizontal line',vertical:'Vertical line',ray:'Ray',extended:'Extended line',fib:'Fibonacci retracement',rectangle:'Rectangle',range:'Price range',text:'Text annotation',channel:'Parallel channel',brush:'Brush',measure:'Measure'
};
export const anchorCount = tool => ['horizontal','vertical','text'].includes(tool)?1:tool==='channel'?3:2;
export const storageKey = (chain,pair) => `cdex:chart:drawings:v1:${chain}:${pair}`;
const validAnchor = p => p && Number.isFinite(p.time)&&p.time>0&&p.time<1e12&&Number.isFinite(p.price)&&p.price>0;
export function validateDrawing(d) {
 return d && typeof d.id==='string'&&d.id.length<=80&&d.tool in DRAWING_TOOLS&&Array.isArray(d.points)&&d.points.length>0&&d.points.length<=2000&&
  (d.tool==='brush'||d.points.length===anchorCount(d.tool))&&d.points.every(validAnchor)&&/^#[0-9a-f]{6}$/i.test(d.color)&&Number.isInteger(d.width)&&d.width>=1&&d.width<=5&&typeof(d.text??'')==='string'&&(d.text??'').length<=160;
}
export function decodeDrawings(text) {
 try {const value=JSON.parse(text);return value.version===1&&Array.isArray(value.drawings)?value.drawings.slice(0,100).filter(validateDrawing):[];}catch{return [];}
}
export const encodeDrawings = drawings => JSON.stringify({version:1,drawings:drawings.slice(0,100).filter(validateDrawing)});
export function historyStep(history, action) {
 if(action.type==='undo')return history.past.length?{past:history.past.slice(0,-1),present:history.past.at(-1),future:[history.present,...history.future].slice(0,50)}:history;
 if(action.type==='redo')return history.future.length?{past:[...history.past,history.present].slice(-50),present:history.future[0],future:history.future.slice(1)}:history;
 if(action.type==='load')return {past:[],present:action.drawings,future:[]};
 if(action.type==='commit')return {past:[...history.past,history.present].slice(-50),present:action.drawings.slice(0,100),future:[]};
 return history;
}
const monthShift = (time, months) => {const d=new Date(time*1000);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months,1)/1000;};
const extrapolateTime = (time,index,interval,tf) => tf==='1M' ? monthShift(time,Math.floor(index))+(index-Math.floor(index))*(monthShift(time,Math.floor(index)+1)-monthShift(time,Math.floor(index))) : time+index*interval;
const extrapolateIndex = (time,anchor,interval,tf) => {if(tf!=='1M')return (time-anchor)/interval;const d=new Date(time*1000),a=new Date(anchor*1000),n=(d.getUTCFullYear()-a.getUTCFullYear())*12+d.getUTCMonth()-a.getUTCMonth();return n+(time-monthShift(anchor,n))/(monthShift(anchor,n+1)-monthShift(anchor,n));};
// Index is used ONLY for the current view transform. Persistent anchors are timestamps.
export function timeToLogical(time, rows, interval, timeframe) {
 if(!rows.length)return null;
 if(time<=rows[0].time)return extrapolateIndex(time,rows[0].time,interval,timeframe);
 const last=rows.length-1;if(time>=rows[last].time)return last+extrapolateIndex(time,rows[last].time,interval,timeframe);
 let lo=0,hi=last;while(hi-lo>1){const mid=(lo+hi)>>1;if(rows[mid].time<=time)lo=mid;else hi=mid;}
 return lo+(time-rows[lo].time)/(rows[hi].time-rows[lo].time);
}
export function logicalToTime(index, rows, interval, timeframe) {
 if(!rows.length)return null;
 if(index<=0)return extrapolateTime(rows[0].time,index,interval,timeframe);
 const last=rows.length-1;if(index>=last)return extrapolateTime(rows[last].time,index-last,interval,timeframe);
 const lo=Math.floor(index);return rows[lo].time+(index-lo)*(rows[lo+1].time-rows[lo].time);
}
const distance=(p,a,b)=>{const x=b.x-a.x,y=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y);};
// Liang-Barsky clipping, with the ray/line parameter interval chosen explicitly.
export function clipLine(a,b,w,h,mode='segment') {
 let start=mode==='line'?-Infinity:0,end=mode==='segment'?1:Infinity;
 const dx=b.x-a.x,dy=b.y-a.y;
 for(const [p,q] of [[-dx,a.x],[dx,w-a.x],[-dy,a.y],[dy,h-a.y]]){
  if(p===0){if(q<0)return null;continue;}const t=q/p;if(p<0)start=Math.max(start,t);else end=Math.min(end,t);if(start>end)return null;
 }
 if(!Number.isFinite(start)||!Number.isFinite(end))return null;
 return [{x:a.x+start*dx,y:a.y+start*dy},{x:a.x+end*dx,y:a.y+end*dy}];
}
export function geometry(d, project, width, height) {
 const p=d.points.map(project);if(p.some(x=>!x||!Number.isFinite(x.x)||!Number.isFinite(x.y)))return {lines:[],labels:[],handles:[]};
 const a=p[0],b=p[1]||a,lines=[],labels=[];
 const add=(x,y,mode='segment')=>{const clipped=clipLine(x,y,width,height,mode);if(clipped)lines.push(clipped);};
 if(d.tool==='horizontal')add({x:0,y:a.y},{x:width,y:a.y});
 else if(d.tool==='vertical')add({x:a.x,y:0},{x:a.x,y:height});
 else if(['rectangle','range'].includes(d.tool)){
  add(a,{x:b.x,y:a.y});add({x:b.x,y:a.y},b);add(b,{x:a.x,y:b.y});add({x:a.x,y:b.y},a);
  if(d.tool==='range'){const delta=d.points[1].price-d.points[0].price;labels.push({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y)-8,text:`${delta>=0?'+':''}${delta.toPrecision(5)} (${(delta/d.points[0].price*100).toFixed(2)}%)`});}
 }else if(d.tool==='fib')for(const n of [0,.236,.382,.5,.618,.786,1]){const y=a.y+(b.y-a.y)*n,price=d.points[0].price+(d.points[1].price-d.points[0].price)*n;add({x:a.x,y},{x:b.x,y});labels.push({x:Math.min(a.x,b.x)+4,y:y-4,text:`${(n*100).toFixed(1)}% ${price.toPrecision(6)}`});}
 else if(d.tool==='text')labels.push({x:a.x,y:a.y,text:d.text||'Text'});
 else if(d.tool==='brush')p.slice(1).forEach((x,i)=>add(p[i],x));
 else {add(a,b,d.tool==='ray'?'ray':d.tool==='extended'?'line':'segment');
  if(d.tool==='channel'&&p[2]){const offset={x:p[2].x-a.x,y:p[2].y-a.y};add(p[2],{x:b.x+offset.x,y:b.y+offset.y});add(a,p[2]);add(b,{x:b.x+offset.x,y:b.y+offset.y});}
  if(d.tool==='measure'){const delta=d.points[1].price-d.points[0].price;labels.push({x:(a.x+b.x)/2,y:(a.y+b.y)/2-8,text:`${delta.toPrecision(5)} (${(delta/d.points[0].price*100).toFixed(2)}%)`});}
 }
 return {lines,labels,handles:p};
}
export function hitTest(drawings,point,project,w,h,tolerance=8) {
 for(let i=drawings.length-1;i>=0;i--){const d=drawings[i],g=geometry(d,project,w,h);
  const anchor=g.handles.findIndex(a=>Math.hypot(a.x-point.x,a.y-point.y)<=tolerance);
  if(anchor>=0)return {id:d.id,anchor};
  if(g.lines.some(([a,b])=>distance(point,a,b)<=tolerance)||g.labels.some(a=>point.x>=a.x-tolerance&&point.x<=a.x+a.text.length*7+tolerance&&point.y>=a.y-16-tolerance&&point.y<=a.y+tolerance))return {id:d.id,anchor:null};
 }
 return null;
}
export function moveDrawing(d, from, to, anchor=null) {
 const dt=to.time-from.time,dp=to.price-from.price;
 const points=d.points.map((p,i)=>anchor===null||anchor===i?{time:p.time+dt,price:p.price+dp}:p);
 return points.every(validAnchor)?{...d,points}:d;
}
// Native series primitive is redrawn on chart pan, price-scale changes, zoom and resize.
// No React overlay coordinates or stale pixel fallback.
export class DrawingPrimitive {
 constructor(read){this.read=read;this.redraw=()=>{};this.view={zOrder:()=> 'top',renderer:()=>({draw:target=>target.useMediaCoordinateSpace(({context,mediaSize})=>this.draw(context,mediaSize))})};}
 attached({chart,series,requestUpdate}){this.chart=chart;this.series=series;this.redraw=requestUpdate;}
 detached(){this.chart=null;this.series=null;this.redraw=()=>{};}
 updateAllViews(){}
 paneViews(){return [this.view];}
 project(point){const {rows,interval,timeframe}=this.read();const logical=timeToLogical(point.time,rows,interval,timeframe);if(logical===null)return null;const x=this.chart?.timeScale().logicalToCoordinate(logical),y=this.series?.priceToCoordinate(point.price);return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;}
 draw(ctx,size){const {drawings,selected}=this.read();ctx.save();ctx.beginPath();ctx.rect(0,0,size.width,size.height);ctx.clip();
  for(const d of drawings){const g=geometry(d,p=>this.project(p),size.width,size.height);ctx.strokeStyle=d.id===selected?'#ffffff':d.color;ctx.fillStyle=d.color;ctx.lineWidth=d.width;ctx.font='12px sans-serif';
   for(const [a,b] of g.lines){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
   for(const l of g.labels)ctx.fillText(l.text,l.x,l.y);
   if(d.id===selected)for(const p of g.handles){ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);ctx.fillStyle='#07111d';ctx.fill();ctx.stroke();}
  }ctx.restore();}
}

// Indicator fill primitive: uses the same chart lifecycle/scales as candles and drawings.
export class BandPrimitive {
 constructor(read){this.read=read;this.view={zOrder:()=> 'bottom',renderer:()=>({draw:target=>target.useMediaCoordinateSpace(({context})=>this.draw(context))})};this.redraw=()=>{};}
 attached({chart,series,requestUpdate}){this.chart=chart;this.series=series;this.redraw=requestUpdate;}
 detached(){this.chart=null;this.series=null;this.redraw=()=>{};}
 updateAllViews(){}
 paneViews(){return [this.view];}
 draw(ctx){const {rows,report}=this.read();if(!rows.length)return;
  const project=(i,value)=>{const x=this.chart.timeScale().logicalToCoordinate(i),y=this.series.priceToCoordinate(value);return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;};
  ctx.save();for(const {config,outputs} of report){let top,bottom,offset=0;if(config.kind==='Bollinger'){top=outputs[1]?.values;bottom=outputs[2]?.values;}else if(config.kind==='Ichimoku'){top=outputs[2]?.values;bottom=outputs[3]?.values;offset=config.settings.displacement;}else continue;
   for(let i=1;i<rows.length;i++){if(![top[i-1],bottom[i-1],top[i],bottom[i]].every(Number.isFinite))continue;const p=[project(i-1+offset,top[i-1]),project(i+offset,top[i]),project(i+offset,bottom[i]),project(i-1+offset,bottom[i-1])];if(p.some(x=>!x))continue;ctx.fillStyle=config.kind==='Ichimoku'?(top[i]>=bottom[i]?'#16c78422':'#ea394322'):'#42a5f51a';ctx.beginPath();ctx.moveTo(p[0].x,p[0].y);for(const x of p.slice(1))ctx.lineTo(x.x,x.y);ctx.closePath();ctx.fill();}
  }ctx.restore();
 }
}
