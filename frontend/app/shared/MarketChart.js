"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {createChart,CandlestickSeries,LineSeries,HistogramSeries} from "lightweight-charts";
import "./MarketChart.css";
import {Activity,Brush,ChevronDown,Crosshair,Minus,MousePointer2,Plus,RefreshCw,Slash,Trash2,Type,MoveHorizontal,MoveVertical,RectangleHorizontal,ArrowLeftRight,Magnet,PanelBottom,Settings2} from "lucide-react";

const TIMEFRAMES=["1m","5m","15m","1h","4h","1d","1w","1M"];
const OVERLAYS=["EMA 9","EMA 20","EMA 50","EMA 100","EMA 200","SMA 20","SMA 50","VWAP","Bollinger Bands","Donchian Channels"];
const PANES=["RSI 14","MACD 12 26 9","Stochastic 14 3","CCI 20","ATR 14","OBV","MFI 14","Williams %R"];
const TOOLS=[["cursor","Select"],["crosshair","Crosshair"],["trend","Trend line"],["ray","Ray"],["horizontal","Horizontal line"],["vertical","Vertical line"],["channel","Parallel channel"],["rectangle","Rectangle"],["fib","Fibonacci retracement"],["brush","Brush"],["text","Text"],["measure","Measure"]];
const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");
const COLORS=["#f6c85f","#42a5f5","#c084fc","#fb923c","#2dd4bf","#e879f9","#a3e635","#f87171"];
const fmt=v=>!Number.isFinite(v)?"—":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:v<.01?10:5}).format(v);
const ema=(a,n)=>{const k=2/(n+1);let p=null;return a.map(v=>(p=p===null?v:v*k+p*(1-k)))};
const sma=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((x,y)=>x+y,0)/n);
function bollinger(rows){const c=rows.map(x=>x.close),mid=sma(c,20);return {mid,upper:mid.map((m,i)=>m==null?null:m+2*Math.sqrt(c.slice(i-19,i+1).reduce((s,v)=>s+(v-m)**2,0)/20)),lower:mid.map((m,i)=>m==null?null:m-2*Math.sqrt(c.slice(i-19,i+1).reduce((s,v)=>s+(v-m)**2,0)/20))}}
function calcOverlay(name,rows){
 const c=rows.map(x=>x.close),h=rows.map(x=>x.high),l=rows.map(x=>x.low),v=rows.map(x=>x.volume);
 if(name.startsWith("EMA "))return [ema(c,Number(name.split(" ")[1]))];
 if(name.startsWith("SMA "))return [sma(c,Number(name.split(" ")[1]))];
 if(name==="VWAP"){let pv=0,vol=0;return [rows.map((r)=>{pv+=(r.high+r.low+r.close)/3*r.volume;vol+=r.volume;return vol?pv/vol:r.close})]}
 if(name==="Bollinger Bands"){const b=bollinger(rows);return [b.upper,b.mid,b.lower]}
 if(name==="Donchian Channels")return [h.map((_,i)=>i<19?null:Math.max(...h.slice(i-19,i+1))),c.map((_,i)=>i<19?null:(Math.max(...h.slice(i-19,i+1))+Math.min(...l.slice(i-19,i+1)))/2),l.map((_,i)=>i<19?null:Math.min(...l.slice(i-19,i+1)))]
 return [];
}
function calcPane(name,rows){
 const c=rows.map(x=>x.close),h=rows.map(x=>x.high),l=rows.map(x=>x.low),v=rows.map(x=>x.volume);
 if(name.startsWith("RSI")){let ag=0,al=0;return c.map((_,i)=>{if(i===14){for(let j=1;j<=14;j++){const d=c[j]-c[j-1];ag+=Math.max(d,0);al+=Math.max(-d,0)}}else if(i>14){const d=c[i]-c[i-1];ag=(ag*13+Math.max(d,0))/14;al=(al*13+Math.max(-d,0))/14}if(i<14)return null;return al===0?100:100-100/(1+ag/al)})}
 if(name.startsWith("MACD")){const a=ema(c,12),b=ema(c,26),m=a.map((x,i)=>x-b[i]),sig=ema(m,9);return {a:m,b:sig,h:m.map((x,i)=>x-sig[i])}}
 if(name.startsWith("Stochastic")){const k=c.map((x,i)=>{if(i<13)return null;const hi=Math.max(...h.slice(i-13,i+1)),lo=Math.min(...l.slice(i-13,i+1));return hi===lo?50:(x-lo)/(hi-lo)*100});return {a:k,b:sma(k,3)}}
 if(name.startsWith("CCI"))return c.map((x,i)=>{if(i<19)return null;const tp=rows.slice(i-19,i+1).map(r=>(r.high+r.low+r.close)/3),m=tp.reduce((a,b)=>a+b,0)/20,d=tp.reduce((a,b)=>a+Math.abs(b-m),0)/20;return d?(tp[19]-m)/(.015*d):0})
 if(name.startsWith("ATR"))return c.map((x,i)=>{if(i<14)return null;const tr=rows.slice(i-13,i+1).map((r,j)=>Math.max(r.high-r.low,Math.abs(r.high-(rows[i-13+j-1]?.close??r.open)),Math.abs(r.low-(rows[i-13+j-1]?.close??r.open))));return tr.reduce((a,b)=>a+b,0)/14})
 if(name==="OBV"){let n=0;return c.map((x,i)=>{if(i&&x>c[i-1])n+=v[i];else if(i&&x<c[i-1])n-=v[i];return n})}
 if(name.startsWith("MFI"))return c.map((x,i)=>{if(i<14)return null;let p=0,n=0;for(let j=i-13;j<=i;j++){const t=(h[j]+l[j]+c[j])/3,prev=(h[j-1]+l[j-1]+c[j-1])/3,f=t*v[j];if(t>prev)p+=f;else n+=f}return n?100-100/(1+p/n):100})
 if(name==="Williams %R")return c.map((x,i)=>{if(i<13)return null;const hi=Math.max(...h.slice(i-13,i+1)),lo=Math.min(...l.slice(i-13,i+1));return hi===lo?0:(hi-x)/(hi-lo)*-100})
 return [];
}
function points(rows,values){return rows.map((r,i)=>values[i]==null?null:{time:r.time,value:values[i]}).filter(Boolean)}
function IndicatorPane({name,rows,onRemove,mainChartRef}){
 const host=useRef(null),chart=useRef(null),series=useRef([]);
 useEffect(()=>{if(!host.current)return;const el=host.current;const c=createChart(el,{width:el.clientWidth,height:112,layout:{background:{color:"#07111d"},textColor:"#91a4b8",fontFamily:"Arial",fontSize:10},grid:{vertLines:{color:"#152438"},horzLines:{color:"#152438"}},rightPriceScale:{borderColor:"#24374b"},timeScale:{visible:true,borderColor:"#24374b",timeVisible:true,secondsVisible:false},handleScroll:{mouseWheel:false,pressedMouseMove:false},handleScale:{mouseWheel:false,axisPressedMouseMove:false}});chart.current=c;
 const rs=calcPane(name,rows);const add=(vals,color,width=1.7)=>{const s=c.addSeries(LineSeries,{color,lineWidth:width,priceLineVisible:false,lastValueVisible:true});s.setData(points(rows,vals));series.current.push(s)};
 if(name.startsWith("MACD")){add(rs.a,"#32a8ff");add(rs.b,"#ff9f43");const hist=c.addSeries(HistogramSeries,{priceLineVisible:false,lastValueVisible:false});hist.setData(rows.map((r,i)=>({time:r.time,value:rs.h[i]||0,color:rs.h[i]>=0?"#19c78499":"#ea394399"})));series.current.push(hist)}
 else if(name.startsWith("Stochastic")){add(rs.a,"#32a8ff");add(rs.b,"#ff9f43")}
 else add(rs,name.startsWith("RSI")?"#c084fc": "#4ecdc4");
 if(name.startsWith("RSI")||name.startsWith("Stochastic")||name==="Williams %R"){const levels=name.startsWith("RSI")?[30,70]:name.startsWith("Stochastic")?[20,80]:[-80,-20];levels.forEach(v=>{const s=c.addSeries(LineSeries,{color:"#71849a55",lineStyle:2,lineWidth:1,priceLineVisible:false,lastValueVisible:false});s.setData(rows.map(r=>({time:r.time,value:v})));series.current.push(s)})}
 const resize=new ResizeObserver(es=>{if(es[0])c.applyOptions({width:es[0].contentRect.width})});resize.observe(el);
 const sync=range=>{if(range&&chart.current)c.timeScale().setVisibleLogicalRange(range)};mainChartRef.current?.timeScale().subscribeVisibleLogicalRangeChange(sync);
 return()=>{resize.disconnect();mainChartRef.current?.timeScale().unsubscribeVisibleLogicalRangeChange(sync);c.remove();chart.current=null;series.current=[]}
 },[name,rows,mainChartRef]);
 return <div className="pro-indicator-pane"><div className="pro-pane-label"><b>{name}</b><span>{name.startsWith("MACD")?"12, 26, 9":name.startsWith("RSI")?"14":name.startsWith("Stochastic")?"14, 3, 3":""}</span><button onClick={onRemove} aria-label={"Remove "+name}>×</button></div><div ref={host} className="pro-pane-chart"/></div>
}
export default function MarketChart({chain,address,pairSymbol,apiBase=API}){
 const host=useRef(null),chartRef=useRef(null),candleRef=useRef(null),seriesRef=useRef([]),overlayRef=useRef(null);
 const [tf,setTf]=useState("5m"),[candles,setCandles]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const [overlays,setOverlays]=useState([]),[panes,setPanes]=useState([]),[indicatorOpen,setIndicatorOpen]=useState(false),[tool,setTool]=useState("cursor"),[drawings,setDrawings]=useState([]),[pending,setPending]=useState(null),[selected,setSelected]=useState(-1),[drawLabel,setDrawLabel]=useState("");
 const rows=useMemo(()=>candles.filter(r=>Array.isArray(r)&&r.length>=6&&r.slice(0,6).every(v=>Number.isFinite(Number(v)))).map(r=>({time:Math.floor(+r[0]),open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[5]||0})).sort((a,b)=>a.time-b.time).filter((r,i,a)=>!i||r.time>a[i-1].time),[candles]);
 useEffect(()=>{if(!chain||!address)return;const ac=new AbortController();let live=true;(async()=>{setLoading(true);setError("");try{const r=await fetch(`${apiBase}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/ohlcv?timeframe=${encodeURIComponent(tf)}`,{cache:"no-store",signal:ac.signal});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||"Unable to load chart data");if(live)setCandles(Array.isArray(j.candles)?j.candles:[])}catch(e){if(e.name!=="AbortError"&&live){setCandles([]);setError(e.message||"Unable to load chart data")}}finally{if(live)setLoading(false)}})();return()=>{live=false;ac.abort()}},[chain,address,tf,apiBase]);
 useEffect(()=>{if(!host.current)return;const el=host.current;const c=createChart(el,{width:el.clientWidth,height:430,layout:{background:{color:"#07111d"},textColor:"#91a4b8",fontFamily:"Arial",fontSize:11},grid:{vertLines:{color:"#142236"},horzLines:{color:"#142236"}},rightPriceScale:{borderColor:"#26394d",scaleMargins:{top:.08,bottom:.18}},timeScale:{borderColor:"#26394d",timeVisible:true,secondsVisible:false},crosshair:{mode:1,vertLine:{color:"#7890a8",style:2},horzLine:{color:"#7890a8",style:2}},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true}});const cs=c.addSeries(CandlestickSeries,{upColor:"#16c784",downColor:"#ea3943",borderUpColor:"#16c784",borderDownColor:"#ea3943",wickUpColor:"#16c784",wickDownColor:"#ea3943",priceLineVisible:true});chartRef.current=c;candleRef.current=cs;
 const resize=new ResizeObserver(es=>{if(es[0])c.applyOptions({width:es[0].contentRect.width})});resize.observe(el);
 return()=>{resize.disconnect();c.remove();chartRef.current=null;candleRef.current=null;seriesRef.current=[]}},[]);
 useEffect(()=>{const c=chartRef.current,cs=candleRef.current;if(!c||!cs)return;cs.setData(rows.map(({time,open,high,low,close})=>({time,open,high,low,close})));seriesRef.current.forEach(s=>{try{c.removeSeries(s)}catch{}});seriesRef.current=[];
 const vol=c.addSeries(HistogramSeries,{priceScaleId:"volume",priceFormat:{type:"volume"},priceLineVisible:false,lastValueVisible:false});vol.setData(rows.map(r=>({time:r.time,value:r.volume,color:r.close>=r.open?"#16c78488":"#ea394388"})));c.priceScale("volume").applyOptions({scaleMargins:{top:.84,bottom:0},visible:false});seriesRef.current.push(vol);
 const add=(vals,color,width=1.7,dash=0)=>{const s=c.addSeries(LineSeries,{color,lineWidth:width,lineStyle:dash,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});s.setData(points(rows,vals));seriesRef.current.push(s)};
 overlays.forEach(name=>calcOverlay(name,rows).forEach((vals,i)=>add(vals,name==="Bollinger Bands"?"#399de0":name==="VWAP"?"#24d6a4":COLORS[OVERLAYS.indexOf(name)%COLORS.length],name==="Bollinger Bands"?1.3:1.8,name==="Bollinger Bands"?2:0)));
 if(rows.length>1&&!c.__fit){c.timeScale().fitContent();c.timeScale().applyOptions({barSpacing:7,minBarSpacing:2});c.__fit=true}
 },[rows,overlays]);
 const toggleOverlay=n=>setOverlays(a=>a.includes(n)?a.filter(x=>x!==n):[...a,n]);
 const togglePane=n=>setPanes(a=>a.includes(n)?a.filter(x=>x!==n):[...a,n]);
 useEffect(()=>{setIndicatorOpen(false);setOverlays([]);setPanes([]);setDrawings([]);setPending(null);setSelected(-1)},[chain,address]);
 const timePrice=(e)=>{const rect=host.current.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;const t=chartRef.current?.timeScale().coordinateToTime(x),p=candleRef.current?.coordinateToPrice(y);return t&&Number.isFinite(p)?{time:t,price:p,x,y}:null};
 const startDraw=e=>{if(tool==="cursor"||tool==="crosshair")return;const pt=timePrice(e);if(!pt)return;if(tool==="text"){const label=window.prompt("Label for chart");if(label)setDrawings(a=>[...a,{tool,points:[pt],label}]);return}if(!pending){setPending(pt);return}const pts=[pending,pt];if(tool==="fib"){setDrawings(a=>[...a,{tool,points:pts}])}else if(tool==="horizontal"||tool==="vertical"){setDrawings(a=>[...a,{tool,points:[pending]}])}else setDrawings(a=>[...a,{tool,points:pts}]);setPending(null);setTool("cursor")};
 const coords=pt=>{const x=chartRef.current?.timeScale().timeToCoordinate(pt.time),y=candleRef.current?.priceToCoordinate(pt.price);return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null};
 const removeSelected=()=>{if(selected>=0){setDrawings(a=>a.filter((_,i)=>i!==selected));setSelected(-1)}};
 const last=rows.at(-1),first=rows[0],change=last&&first?(last.close-first.open)/(first.open||1)*100:0;
 const activeNames=[...overlays,...panes];
 return <div className="market-chart cdex-pro-chart">
  <div className="pro-chart-head"><div className="pro-chart-symbol"><b>{pairSymbol||"TOKEN / USD"}</b><span className={change>=0?"positive":"negative"}>{last?fmt(last.close):"—"}　{last?(change>=0?"+":"")+change.toFixed(2)+"%":""}</span><small>{last?`O ${fmt(last.open)}　H ${fmt(last.high)}　L ${fmt(last.low)}　C ${fmt(last.close)}`:"Live market chart"}</small></div><div className="pro-chart-actions"><button onClick={()=>chartRef.current?.timeScale().fitContent()} title="Fit data"><RefreshCw size={13}/></button><button onClick={()=>chartRef.current?.timeScale().scrollToRealTime()} title="Latest"><Crosshair size={13}/></button></div></div>
  <div className="pro-chart-controls"><div className="pro-timeframes">{TIMEFRAMES.map(v=><button key={v} className={tf===v?"selected":""} onClick={()=>setTf(v)}>{v}</button>)}</div><button className="pro-indicator-trigger" onClick={()=>setIndicatorOpen(v=>!v)}><Activity size={13}/> Indicators <ChevronDown size={12}/>{activeNames.length>0&&<em>{activeNames.length}</em>}</button><div className="pro-chart-spacer"/><span className="chart-zoom-hint">Wheel: time zoom · price scale: vertical zoom</span></div>
  {indicatorOpen&&<div className="pro-indicator-panel"><div className="pro-panel-title"><b>Indicators & overlays</b><span>Price overlays and independent oscillator panels</span><button onClick={()=>setIndicatorOpen(false)}>×</button></div><div className="pro-indicator-groups"><section><b>PRICE OVERLAYS</b>{OVERLAYS.map(n=><button className={overlays.includes(n)?"selected":""} key={n} onClick={()=>toggleOverlay(n)}>{overlays.includes(n)?"✓":"＋"} {n}</button>)}</section><section><b>SEPARATE PANELS</b>{PANES.map(n=><button className={panes.includes(n)?"selected":""} key={n} onClick={()=>togglePane(n)}>{panes.includes(n)?"✓":"＋"} {n}</button>)}</section></div></div>}
  <div className="pro-chart-workspace"><div className="pro-drawing-toolbar" aria-label="Professional drawing tools">{TOOLS.map(([id,label])=><button key={id} title={label} aria-label={label} className={tool===id?"selected":""} onClick={()=>{setTool(id);setPending(null)}}>{id==="cursor"?<MousePointer2/>:id==="crosshair"?<Crosshair/>:id==="trend"||id==="ray"?<Slash/>:id==="horizontal"?<MoveHorizontal/>:id==="vertical"?<MoveVertical/>:id==="channel"?<PanelBottom/>:id==="rectangle"?<RectangleHorizontal/>:id==="fib"?<Activity/>:id==="brush"?<Brush/>:id==="text"?<Type/>:id==="measure"?<ArrowLeftRight/>:<Magnet/>}</button>)}<i/><button title="Delete selected" onClick={removeSelected} disabled={selected<0}><Trash2/></button><button title="Clear drawings" onClick={()=>{setDrawings([]);setPending(null);setSelected(-1)}}>×</button></div>
   <div className="pro-chart-stack"><div className="pro-chart-plot"><div ref={host} className="pro-lwc-host" onClick={startDraw} style={{cursor:tool==="crosshair"?"crosshair":tool==="cursor"?"default":"crosshair"}}/>
    <svg className="pro-drawing-overlay" viewBox="0 0 1000 430" preserveAspectRatio="none">{drawings.map((d,i)=>{const a=coords(d.points[0]),b=d.points[1]?coords(d.points[1]):null;if(!a)return null;const stroke=selected===i?"#fff08a":"#f6c85f";return <g key={i} stroke={stroke} strokeWidth="1.5" fill="none" onClick={()=>setSelected(i)}>{d.tool==="horizontal"?<line x1="0" x2="1000" y1={a.y} y2={a.y}/>:d.tool==="vertical"?<line x1={a.x} x2={a.x} y1="0" y2="430"/>:d.tool==="rectangle"&&b?<rect x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(a.x-b.x)} height={Math.abs(a.y-b.y)}/>:d.tool==="fib"&&b?[0,.236,.382,.5,.618,.786,1].map(n=><line key={n} x1={a.x} x2={b.x} y1={a.y+(b.y-a.y)*n} y2={a.y+(b.y-a.y)*n}/>):b?<line x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>:null}{d.label&&<text x={a.x+5} y={a.y-5} fill="#f6c85f" stroke="none">{d.label}</text>}</g>})}</svg>
    {loading&&<div className="chart-state pro-chart-state">Loading {tf} candles…</div>}{error&&<div className="chart-state chart-error pro-chart-state">{error}</div>}{!loading&&!error&&!rows.length&&<div className="chart-state pro-chart-state">No OHLCV data returned for this pair and interval.</div>}{!loading&&!error&&rows.length>0&&rows.length<30&&<div className="chart-sparse-note">Only {rows.length} real candles returned. Select a longer interval or use a newer pool with more history. No bars are fabricated.</div>}
   </div>
   {panes.map(n=><IndicatorPane key={n} name={n} rows={rows} onRemove={()=>togglePane(n)} mainChartRef={chartRef}/>)}
  </div></div>
  <div className="pro-chart-footer"><span>{rows.length.toLocaleString()} candles · {tf}</span><span>Volume {last?new Intl.NumberFormat("en-US",{notation:"compact"}).format(last.volume):"—"}</span><span>{TOOLS.find(x=>x[0]===tool)?.[1]}{pending?" · select second anchor":""}</span><span>{activeNames.length?activeNames.join(" · "):"No indicators selected"}</span><span>{first&&last?`${new Date(first.time*1000).toLocaleDateString()} — ${new Date(last.time*1000).toLocaleDateString()}`:""}</span></div>
 </div>
}
