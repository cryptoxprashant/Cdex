"use client";
import {useEffect,useMemo,useState} from "react";
import {Activity,ArrowLeftRight,Brush,ChevronDown,Crosshair,MoveHorizontal,MoveVertical,MousePointer2,RectangleHorizontal,RefreshCw,Slash,Type,ZoomIn,ZoomOut,Trash2} from "lucide-react";

const TIMEFRAMES=["1m","5m","15m","1h","4h","1d","1w","1M"];
const INDICATORS=["Moving Average","EMA 9","EMA 20","EMA 50","EMA 100","EMA 200","SMA 20","SMA 50","VWAP","Bollinger Bands","Supertrend","Ichimoku Cloud","Parabolic SAR","Donchian Channels","RSI","MACD","Stochastic RSI","Stochastic","CCI","ADX","ATR","OBV","MFI","Williams %R","Momentum","ROC","Volume"];
const DRAW_TOOLS=[["cursor","Cursor"],["crosshair","Crosshair"],["trend","Trend Line"],["ray","Ray"],["horizontal","Horizontal Line"],["vertical","Vertical Line"],["rectangle","Rectangle"],["fib","Fibonacci Retracement"],["brush","Brush"],["text","Text"],["measure","Measure"]];
const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");
const fmt=v=>!Number.isFinite(v)?"—":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:v<.01?10:5}).format(v);
const compact=v=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(v||0);
const avg=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((s,v)=>s+v,0)/n);
const ema=(a,n)=>{const k=2/(n+1);let p=null;return a.map(v=>(p=p===null?v:v*k+p*(1-k)))};
const path=(a,x,y)=>a.reduce((d,v,i)=>v==null||!Number.isFinite(v)?d:d+(d?"L":"M")+x(i)+","+y(v),"");

export default function MarketChart({chain,address,pairSymbol,apiBase=API}){
 const [tf,setTf]=useState("5m"),[candles,setCandles]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const [bars,setBars]=useState(120),[offset,setOffset]=useState(0),[active,setActive]=useState([]),[indicatorOpen,setIndicatorOpen]=useState(false);
 const [tool,setTool]=useState("cursor"),[drawings,setDrawings]=useState([]),[pending,setPending]=useState(null),[hover,setHover]=useState(null),[selectedDrawing,setSelectedDrawing]=useState(null);
 useEffect(()=>{if(!chain||!address)return;const ac=new AbortController();let live=true;(async()=>{setLoading(true);setError("");try{const r=await fetch(`${apiBase}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/ohlcv?timeframe=${encodeURIComponent(tf)}`,{cache:"no-store",signal:ac.signal});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||"Unable to load chart data");if(live){setCandles(Array.isArray(j.candles)?j.candles:[]);setOffset(0)}}catch(e){if(e.name!=="AbortError"&&live){setCandles([]);setError(e.message||"Unable to load chart data")}}finally{if(live)setLoading(false)}})();return()=>{live=false;ac.abort()}},[chain,address,tf,apiBase]);
 const chart=useMemo(()=>{const all=candles.filter(r=>Array.isArray(r)&&r.length>=6&&r.slice(0,6).every(v=>Number.isFinite(Number(v))));const end=Math.max(0,all.length-offset),rows=all.slice(Math.max(0,end-bars),end);if(!rows.length)return null;const c=rows.map(r=>+r[4]),h=rows.map(r=>+r[2]),l=rows.map(r=>+r[3]),vol=rows.map(r=>+r[5]||0);const rawMin=Math.min(...l),rawMax=Math.max(...h),pad=(rawMax-rawMin)*.08||Math.abs(rawMax)*.01||1e-8,min=rawMin-pad,max=rawMax+pad,top=20,priceBottom=420,volumeTop=450,volumeBottom=555,left=8,right=1085,w=right-left,slot=w/rows.length,x=i=>left+i*slot+slot/2,y=v=>priceBottom-(Number(v)-min)/(max-min)*(priceBottom-top),volMax=Math.max(...vol,1),body=Math.max(2,Math.min(10,slot*.68));const sma20=avg(c,20),sma50=avg(c,50),e9=ema(c,9),e20=ema(c,20),e50=ema(c,50),e100=ema(c,100),e200=ema(c,200);let pv=0,vv=0;const vwap=rows.map(r=>{const t=(+r[2]+ +r[3]+ +r[4])/3;pv+=t*(+r[5]||0);vv+=+r[5]||0;return vv?pv/vv:t});const mid=avg(c,20),sd=c.map((_,i)=>i<19?null:Math.sqrt(c.slice(i-19,i+1).reduce((s,v)=>s+(v-mid[i])**2,0)/20)),upper=mid.map((v,i)=>v==null?null:v+2*sd[i]),lower=mid.map((v,i)=>v==null?null:v-2*sd[i]);const rsi=c.map((_,i)=>{if(i<14)return null;let g=0,z=0;for(let j=i-13;j<=i;j++){const d=c[j]-c[j-1];if(d>0)g+=d;else z-=d}return z===0?100:100-100/(1+g/z)});const fast=ema(c,12),slow=ema(c,26),macd=fast.map((v,i)=>v-slow[i]),signal=ema(macd,9);return{rows,c,h,l,vol,min,max,top,priceBottom,volumeTop,volumeBottom,left,right,w,slot,x,y,volMax,body,sma20,sma50,e9,e20,e50,e100,e200,vwap,upper,lower,rsi,macd,signal}},[candles,bars,offset]);
 const last=chart?.rows.at(-1),first=chart?.rows[0],change=last&&first?(+last[4]- +first[1])/(+first[1]||1)*100:0;
 const toggle=name=>setActive(a=>a.includes(name)?a.filter(x=>x!==name):[...a,name]);
 const pointFromEvent = (e) => {
   const rect = e.currentTarget.getBoundingClientRect();
   return {
     x: Math.max(8, Math.min(1085, ((e.clientX - rect.left) / rect.width) * 1200)),
     y: Math.max(20, Math.min(555, ((e.clientY - rect.top) / rect.height) * 590))
   };
 };
 const drawClick = (e) => {
   if (!chart) return;
   const p = pointFromEvent(e);
   if (tool === "cursor") {
     let best = -1;
     let bestDistance = 18;
     drawings.forEach((d, i) => {
       const dx = d.x2 - d.x1;
       const dy = d.y2 - d.y1;
       const len = dx * dx + dy * dy || 1;
       const projection = Math.max(0, Math.min(1, ((p.x - d.x1) * dx + (p.y - d.y1) * dy) / len));
       const distance = Math.hypot(p.x - (d.x1 + projection * dx), p.y - (d.y1 + projection * dy));
       if (distance < bestDistance) { best = i; bestDistance = distance; }
     });
     setSelectedDrawing(best < 0 ? null : best);
     return;
   }
   if (tool === "crosshair") return;
   if (!pending) { setPending({ tool, ...p }); return; }
   setDrawings((items) => [...items, { tool: pending.tool, x1: pending.x, y1: pending.y, x2: p.x, y2: p.y }]);
   setSelectedDrawing(drawings.length);
   setPending(null);
 };
 const handleWheel = (e) => {
   e.preventDefault();
   const step = Math.max(5, Math.round(bars * 0.12));
   setBars((v) => Math.max(20, Math.min(300, v + (e.deltaY < 0 ? -step : step))));
 };
 const deleteDrawing = () => {
   if (selectedDrawing === null) return;
   setDrawings((items) => items.filter((_, i) => i !== selectedDrawing));
   setSelectedDrawing(null);
 };
 const clearDrawings = () => { setDrawings([]); setPending(null); setSelectedDrawing(null); };
