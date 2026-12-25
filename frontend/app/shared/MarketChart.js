"use client";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {createChart,createSeriesMarkers,CandlestickSeries,LineSeries,HistogramSeries} from 'lightweight-charts';
import {mergeOhlcvHistory} from '../../../src/ohlcv.js';
import {normalizeChartCandles,chartSeriesCandles,candleHistoryNotice,buildTradeMarkers} from './chart-data.mjs';
import {DEFINITIONS,PANE_KINDS,study,indicatorPoints,validateSettings,studyAvailability} from './chart-indicators.mjs';
import {DRAWING_TOOLS,anchorCount,storageKey,encodeDrawings,decodeDrawings,historyStep,DrawingPrimitive,BandPrimitive,logicalToTime,hitTest,moveDrawing} from './chart-drawings.mjs';
import {installPriceAxisWheel} from './chart-price-scale.mjs';
import {workspaceIndicators,paneHeights,STUDY_NAMES} from './chart-workspace.mjs';
import ChartToolIcon from './ChartToolIcon';
import './MarketChart.css';
import './CompactMarketChart.css';

const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||'https://cdex-backend-staging.onrender.com').replace(/\/$/,'');
const INTERVALS={'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400,'1d':86400,'1w':604800,'1M':2592000};
const TIMEFRAMES=Object.keys(INTERVALS);
const COLORS=['#f6c85f','#42a5f5','#c084fc','#2dd4bf','#fb923c'];
const money=value=>!Number.isFinite(value)?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumSignificantDigits:8}).format(value);
const label=c=>`${c.kind}${c.settings.period?' '+c.settings.period:''}`;
const historyEmpty=()=>({past:[],present:[],future:[]});

// The chart instance is market-local. No chart/provider state is shared between pairs.
export default function MarketChart(props){return <ChartWorkspace key={`${props.chain}:${props.address}`} {...props}/>;}

function Dialog({title,onClose,children}){
 const ref=useRef(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{const old=document.activeElement;ref.current?.focus();return()=>old?.isConnected&&old.focus?.();},[]);
 return createPortal(<div className="pc-modal pc-workspace-modal" onPointerDown={e=>{if(e.target===e.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onKeyDown={e=>{
  if(e.key==='Escape'){e.stopPropagation();close.current();}
  if(e.key==='Tab'){const nodes=[...ref.current.querySelectorAll('button,input,select,textarea,[tabindex="0"]')].filter(x=>!x.disabled);if(!nodes.length){e.preventDefault();return;}if(e.shiftKey&&(document.activeElement===nodes[0]||document.activeElement===ref.current)){nodes.at(-1).focus();e.preventDefault();}else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){nodes[0].focus();e.preventDefault();}}
 }}><header><h3>{title}</h3><button aria-label={`Close ${title}`} onClick={onClose}>×</button></header>{children}</section></div>,document.fullscreenElement||document.body);
}
function Settings({config,onApply,onRemove,onClose}){
 const [draft,setDraft]=useState(()=>structuredClone(config)),[error,setError]=useState('');
 return <Dialog title={`${label(config)} settings`} onClose={onClose}><form onSubmit={e=>{e.preventDefault();if(!validateSettings(draft.kind,draft.settings)){setError('Use integer periods 1–500, positive multipliers, ordered levels and fast < slow.');return;}onApply(draft);onClose();}}>
 {Object.entries(DEFINITIONS[draft.kind]).map(([key])=><label key={key}>{key}<span>{key==='source'?<select aria-label={key} value={draft.settings[key]} onChange={e=>setDraft(d=>({...d,settings:{...d.settings,[key]:e.target.value}}))}>{['open','high','low','close','hlc3'].map(x=><option key={x}>{x}</option>)}</select>:key==='anchor'?<select aria-label={key} value={draft.settings[key]} onChange={e=>setDraft(d=>({...d,settings:{...d.settings,[key]:e.target.value}}))}><option value="utc-day">UTC daily session</option><option value="loaded-window">Loaded window (not session VWAP)</option></select>:<input aria-label={key} required type="number" step={key==='multiplier'?'.1':'1'} value={draft.settings[key]} onChange={e=>setDraft(d=>({...d,settings:{...d.settings,[key]:Number(e.target.value)}}))}/>}</span></label>)}
 <label>Color<input aria-label="Indicator color" type="color" value={draft.color} onChange={e=>setDraft(d=>({...d,color:e.target.value}))}/></label>
 <label>Line width<select aria-label="Line width" value={draft.width} onChange={e=>setDraft(d=>({...d,width:Number(e.target.value)}))}>{(config.kind==='Bollinger'?[1]:[1,2,3,4,5]).map(x=><option key={x}>{x}</option>)}</select></label>
 {['VWAP','VWMA','MFI'].includes(config.kind)&&<p>Canonical {config.kind} requires base-token volume. The current USD-turnover feed cannot supply it; no substitute values will be plotted.</p>}
 {error&&<p role="alert">{error}</p>}<footer><button type="button" onClick={onRemove}>Remove indicator</button><button type="button" onClick={onClose}>Cancel</button><button type="submit">Apply settings</button></footer></form></Dialog>;
}
function DrawingSettings({drawing,onApply,onClose}){
 const [draft,setDraft]=useState(()=>structuredClone(drawing));
 return <Dialog title="Edit drawing" onClose={onClose}><form onSubmit={e=>{e.preventDefault();if(draft.points.some(p=>!Number.isFinite(p.time)||p.time<=0||!Number.isFinite(p.price)||p.price<=0))return;onApply(draft);onClose();}}>
 <label>Text<input aria-label="Drawing text" maxLength={160} value={draft.text||''} onChange={e=>setDraft(d=>({...d,text:e.target.value}))}/></label>
 <label>Color<input aria-label="Drawing color" type="color" value={draft.color} onChange={e=>setDraft(d=>({...d,color:e.target.value}))}/></label>
 <label>Width<select aria-label="Drawing width" value={draft.width} onChange={e=>setDraft(d=>({...d,width:Number(e.target.value)}))}>{[1,2,3,4,5].map(x=><option key={x}>{x}</option>)}</select></label>
 {draft.tool!=='brush'&&draft.points.map((p,i)=><fieldset key={i}><legend>Anchor {i+1}</legend><label>UTC time<input aria-label={`Anchor ${i+1} UTC time`} type="datetime-local" step="1" value={new Date(p.time*1000).toISOString().slice(0,19)} onChange={e=>{const time=Date.parse(e.target.value+'Z')/1000;if(Number.isFinite(time)&&time>0)setDraft(d=>({...d,points:d.points.map((x,j)=>j===i?{...x,time}:x)}));}}/></label><label>Price USD<input aria-label={`Anchor ${i+1} price`} type="number" step="any" min="0.000000000000001" required value={p.price} onChange={e=>setDraft(d=>({...d,points:d.points.map((x,j)=>j===i?{...x,price:Number(e.target.value)}:x)}))}/></label></fieldset>)}
 <footer><button type="button" onClick={onClose}>Cancel</button><button type="submit">Save drawing</button></footer></form></Dialog>;
}
function ChartWorkspace({chain,address,pairSymbol,apiBase=API}){
 const root=useRef(null),host=useRef(null),chart=useRef(null),candle=useRef(null),marker=useRef(null),primitive=useRef(null),series=useRef(new Map()),fitKey=useRef(null),priceWheel=useRef(null),olderRequest=useRef(null),loadedOlder=useRef(false);
 const [tf,setTf]=useState('5m'),[response,setResponse]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[trades,setTrades]=useState([]),[tradeStatus,setTradeStatus]=useState('Loading swaps');
 const [configs,setConfigs]=useState(workspaceIndicators),[manager,setManager]=useState(false),[search,setSearch]=useState(''),[settings,setSettings]=useState(null),[hover,setHover]=useState(null),[crosshair,setCrosshair]=useState(true);
 const [history,setHistory]=useState(historyEmpty),[loaded,setLoaded]=useState(false),[storageError,setStorageError]=useState(''),[historyCursor,setHistoryCursor]=useState(null),[olderLoading,setOlderLoading]=useState(false),[olderError,setOlderError]=useState(''),[tool,setTool]=useState('select'),[selected,setSelected]=useState(null),[draft,setDraft]=useState(null),[editor,setEditor]=useState(null),[clear,setClear]=useState(false),[resetIndicators,setResetIndicators]=useState(false),[full,setFull]=useState(false),[showMarkers,setShowMarkers]=useState(false);
 const gesture=useRef(null),anchors=useRef([]),latest=useRef({}),key=`${chain}:${address}:${tf}`;
 const rows=useMemo(()=>response?.key===key?normalizeChartCandles(response.candles):[],[response,key]);
 const report=useMemo(()=>configs.filter(c=>c.enabled).map(c=>({config:c,outputs:study(rows,c.kind,c.settings,'usd')})),[configs,rows]);
 const notice=candleHistoryNotice(rows,response?.key===key?response.diagnostics:null);
 const enabledPanes=configs.filter(c=>c.enabled&&PANE_KINDS.has(c.kind)).length;
 const interval=INTERVALS[tf];
 const current=hover===null?rows.at(-1):rows.find(r=>r.time===hover);
 const rangeChange=rows.length?(rows.at(-1).close/rows[0].open-1)*100:null;
 latest.current={key,response,rows,interval,timeframe:tf,drawings:draft?[...history.present.filter(d=>d.id!==draft.id),draft]:history.present,selected,tool,configs,report};
 const commit=drawings=>{setHistory(h=>historyStep(h,{type:'commit',drawings}));setDraft(null);};
 const cancel=()=>{gesture.current=null;anchors.current=[];setDraft(null);setTool('select');};
 const remove=()=>{if(selected){commit(history.present.filter(d=>d.id!==selected));setSelected(null);}};
 const undo=()=>{cancel();setSelected(null);setHistory(h=>historyStep(h,{type:'undo'}));};
 const redo=()=>{cancel();setSelected(null);setHistory(h=>historyStep(h,{type:'redo'}));};
 useEffect(()=>{try{setHistory(historyStep(historyEmpty(),{type:'load',drawings:decodeDrawings(localStorage.getItem(storageKey(chain,address)))}));}catch{setStorageError('Local drawing storage is unavailable. Drawings remain in this tab only.');}setLoaded(true);},[chain,address]);
 useEffect(()=>{if(!loaded)return;try{localStorage.setItem(storageKey(chain,address),encodeDrawings(history.present));}catch{setStorageError('Could not save drawings locally. Keep this tab open.');}},[history.present,loaded,chain,address]);
 useEffect(()=>{
  if(!chain||!address)return;let live=true,controller;
  setError('');
  const load=async()=>{if(document.visibilityState==='hidden')return;controller?.abort();controller=new AbortController();const signal=controller.signal;setLoading(true);
   try{const r=await fetch(`${apiBase}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/ohlcv?timeframe=${encodeURIComponent(tf)}`,{cache:'no-store',signal});const body=await r.json();if(!r.ok)throw Error(body.error||'Chart request failed');if(body.diagnostics?.token_side==='quote')throw Error('Base-token history unavailable; quote-token candles cannot price this token.');if(live&&!signal.aborted){const previous=latest.current.response;
     if(loadedOlder.current&&previous?.key===key){
      const merged=mergeOhlcvHistory(body,previous,tf);
      setResponse({...body,key,candles:merged.candles,...(merged.source_candles?{source_candles:merged.source_candles}:{})});
     }else{setResponse({...body,key});setHistoryCursor(body.has_more&&Number.isSafeInteger(body.next_before_timestamp)?body.next_before_timestamp:null);} setOlderError('');setError('');}}
   catch(e){if(live&&!signal.aborted)setError(e.message||'Unable to load candles');}finally{if(live&&!signal.aborted)setLoading(false);}};
  load();const timer=setInterval(load,60000),visible=()=>{if(document.visibilityState==='visible')load();};document.addEventListener('visibilitychange',visible);
  return()=>{live=false;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[chain,address,tf,apiBase,key]);
 useEffect(()=>{
  if(!chain||!address)return;let live=true,controller;
  const load=async()=>{if(document.visibilityState==='hidden')return;controller?.abort();controller=new AbortController();const signal=controller.signal;
   try{const r=await fetch(`${apiBase}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/trades?limit=100`,{cache:'no-store',signal});const body=await r.json();if(!r.ok)throw Error('Swap data unavailable');if(live&&!signal.aborted){setTrades(Array.isArray(body.trades)?body.trades:[]);setTradeStatus('Recent swap sample');}}
   catch{if(live&&!signal.aborted)setTradeStatus('Swap data unavailable');}};
  load();const timer=setInterval(load,60000),visible=()=>{if(document.visibilityState==='visible')load();};document.addEventListener('visibilitychange',visible);
  return()=>{live=false;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[chain,address,apiBase]);
 // Native chart and primitive own all rendering coordinates, including native pane scales.
 useLayoutEffect(()=>{
  const c=createChart(host.current,{width:host.current.clientWidth,height:host.current.clientHeight,layout:{background:{color:'#07111d'},textColor:'#a9bdcf',panes:{separatorColor:'#34475d',separatorHoverColor:'#59c9e7',enableResize:true}},grid:{vertLines:{color:'#142236'},horzLines:{color:'#142236'}},rightPriceScale:{minimumWidth:90,scaleMargins:{top:.08,bottom:.08}},timeScale:{timeVisible:true,secondsVisible:false,minBarSpacing:3,barSpacing:8,rightOffset:3},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true},crosshair:{mode:0}});
  chart.current=c;priceWheel.current=installPriceAxisWheel(host.current,()=>chart.current);candle.current=c.addSeries(CandlestickSeries,{upColor:'#16c784',downColor:'#ea3943',borderUpColor:'#16c784',borderDownColor:'#ea3943',wickUpColor:'#16c784',wickDownColor:'#ea3943',priceFormat:{type:'price',precision:8,minMove:1e-8}});
  marker.current=createSeriesMarkers(candle.current,[]);
  const p=new DrawingPrimitive(()=>latest.current);primitive.current=p;candle.current.attachPrimitive(p);
  const bands=new BandPrimitive(()=>({...latest.current,report:latest.current.report.filter(r=>r.config.kind!=='Bollinger')}));candle.current.attachPrimitive(bands);
  const onHover=e=>setHover(typeof e.time==='number'?e.time:null);c.subscribeCrosshairMove(onHover);
  const observer=new ResizeObserver(()=>{if(host.current&&host.current.clientWidth>0&&host.current.clientHeight>0){c.resize(Math.round(host.current.clientWidth),Math.round(host.current.clientHeight));const heights=paneHeights(host.current.clientHeight,c.panes().length-1);c.panes().forEach((p,i)=>p.setHeight(heights[i]));}});observer.observe(host.current);
  return()=>{priceWheel.current?.destroy();priceWheel.current=null;observer.disconnect();c.unsubscribeCrosshairMove(onHover);marker.current?.detach();candle.current?.detachPrimitive(p);candle.current?.detachPrimitive(bands);c.remove();chart.current=null;candle.current=null;primitive.current=null;series.current.clear();};
 },[]);
 useEffect(()=>{
  const c=chart.current;if(!c)return;
  for(const list of series.current.values())for(const s of list)c.removeSeries(s);
  series.current.clear();let pane=0;
  for(const config of configs.filter(c=>c.enabled)){
   const paneIndex=PANE_KINDS.has(config.kind)?++pane:0;
   const outputs=study(latest.current.rows,config.kind,config.settings,'usd');
   const handles=outputs.map((output,i)=>c.addSeries(output.histogram?HistogramSeries:LineSeries,{color:config.kind==='Bollinger'?config.color:i?COLORS[i%COLORS.length]:config.color,lineWidth:config.kind==='Bollinger'?1:config.width,priceLineVisible:false,lastValueVisible:true,...(output.histogram?{priceFormat:{type:'volume'}}:{})},paneIndex));
   series.current.set(config.id,handles);
  }
  // Adding an overlay after manual axis zoom must not leave it off-screen.
  const heights=paneHeights(host.current.clientHeight,c.panes().length-1);c.panes().forEach((p,i)=>{p.setHeight(heights[i]);p.priceScale('right').setAutoScale(true);});
  priceWheel.current?.reset();
 },[configs]);
 useEffect(()=>{
  if(!chart.current)return;const c=chart.current,cs=candle.current;
  cs.setData(chartSeriesCandles(rows));
  const smallest=rows.reduce((m,r)=>Math.min(m,r.low),Infinity),precision=Number.isFinite(smallest)?Math.max(2,Math.min(14,Math.ceil(-Math.log10(smallest))+3)):8;
  cs.applyOptions({priceFormat:{type:'price',precision,minMove:10**-precision}});
  for(const {config,outputs} of report)outputs.forEach((output,i)=>{
   const handle=series.current.get(config.id)?.[i];if(!handle)return;
   handle.setData(indicatorPoints(rows,output,interval,tf).map((point,j)=>output.histogram&&point.value!==undefined?{...point,color:config.kind==='Volume'?(rows[j]?.close>=rows[j]?.open?'#16c78499':'#ea394399'):(point.value>=0?'#16c784':'#ea3943')}:point));
   handle.applyOptions(output.histogram?{}:{priceFormat:{type:'price',precision:config.kind==='RSI'||config.kind==='ADX'?2:precision,minMove:10**-(config.kind==='RSI'||config.kind==='ADX'?2:precision)}});
   if(i===0&&['RSI','Stochastic','Stochastic RSI','MFI','Williams %R'].includes(config.kind)){
    // Levels are part of the settings, drawn once per current series instance.
    for(const line of handle.__levels||[])handle.removePriceLine(line);
    handle.__levels=[config.settings.lower,config.settings.upper].map(price=>handle.createPriceLine({price,color:'#8194aa88',lineWidth:1,lineStyle:2,axisLabelVisible:false}));
   }
  });
  if(rows.length&&fitKey.current!==key){c.timeScale().setVisibleLogicalRange({from:Math.max(-5,rows.length-100),to:rows.length+4});fitKey.current=key;c.panes().forEach(p=>p.priceScale('right').setAutoScale(true));priceWheel.current?.reset();}
  primitive.current?.redraw();
 },[rows,report,key,interval,configs]);
 useEffect(()=>{const c=chart.current;if(!c)return;c.applyOptions({crosshair:{mode:crosshair?0:2},handleScroll:{mouseWheel:tool==='select'||tool==='crosshair',pressedMouseMove:tool==='select'||tool==='crosshair',horzTouchDrag:tool==='select'||tool==='crosshair',vertTouchDrag:false},handleScale:{mouseWheel:tool==='select'||tool==='crosshair',pinch:tool==='select'||tool==='crosshair',axisPressedMouseMove:true}});},[tool,crosshair]);
 useEffect(()=>{primitive.current?.redraw();},[history,draft,selected]);
 useEffect(()=>{const onChange=()=>setFull(document.fullscreenElement===root.current);document.addEventListener('fullscreenchange',onChange);return()=>document.removeEventListener('fullscreenchange',onChange);},[]);
 useEffect(()=>{loadedOlder.current=false;cancel();setHover(null);olderRequest.current?.abort();setOlderLoading(false);setOlderError('');return()=>olderRequest.current?.abort();},[key]); // cancel only transient gestures; saved time-price drawings stay.
 const loadOlder=async()=>{
  if(!historyCursor||olderLoading||!response||response.key!==key)return;
  const controller=new AbortController();olderRequest.current=controller;
  setOlderLoading(true);setOlderError('');
  try{
   const url=`${apiBase}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/ohlcv?timeframe=${encodeURIComponent(tf)}&before_timestamp=${historyCursor}`;
   const r=await fetch(url,{cache:'no-store',signal:controller.signal});const body=await r.json();
   if(!r.ok)throw Error(body.error||'Older chart history request failed');
   if(body.diagnostics?.token_side==='quote')throw Error('Base-token history unavailable; quote-token candles cannot price this token.');
   if(controller.signal.aborted||latest.current.key!==key)return;
   const combined=mergeOhlcvHistory(latest.current.response,body,tf);
   loadedOlder.current=true;
   setResponse(prev=>prev?.key===key?{...combined,key}:prev);
   setHistoryCursor(body.has_more&&Number.isSafeInteger(body.next_before_timestamp)&&body.next_before_timestamp<historyCursor?body.next_before_timestamp:null);
  }catch(e){if(!controller.signal.aborted&&latest.current.key===key)setOlderError(e.message||'Unable to load older candles');}finally{if(olderRequest.current===controller){olderRequest.current=null;setOlderLoading(false);}}
 };
 const markers=useMemo(()=>buildTradeMarkers(rows,trades,tf,interval),[trades,rows,tf,interval]);
 useEffect(()=>{marker.current?.setMarkers(showMarkers?markers:[]);},[markers,showMarkers]);
 const location=e=>{
  if(!chart.current||!candle.current||!rows.length)return null;const r=host.current.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,w=chart.current.timeScale().width(),h=chart.current.panes()[0].getHeight();
  if(x<0||x>w||y<0||y>h)return null;const logical=chart.current.timeScale().coordinateToLogical(x),price=candle.current.coordinateToPrice(y);
  const time=logical===null?null:logicalToTime(logical,rows,interval,tf);return Number.isFinite(time)&&time>0&&Number.isFinite(price)&&price>0?{time,price,x,y}:null;
 };
 const stop=e=>{e.preventDefault();e.stopPropagation();};
 const finishShape=points=>{
  if(history.present.length>=100){setStorageError('Limit of 100 drawings reached. Delete drawings before adding more.');cancel();return;}
  const d={id:crypto.randomUUID(),tool,points:points.map(({time,price})=>({time,price})),color:'#00e5ff',width:2,text:tool==='text'?'Text':''};
  if(tool==='text')setEditor({drawing:d,isNew:true});else{commit([...history.present,d]);setSelected(d.id);}cancel();
 };
 const pointerDown=e=>{
  if(!e.isPrimary){cancel();return;}
  if(e.button!==0&&e.pointerType!=='touch')return;const p=location(e);if(!p)return;
  if(tool==='select'||tool==='crosshair'){
   const hit=hitTest(history.present,{x:p.x,y:p.y},a=>primitive.current.project(a),chart.current.timeScale().width(),chart.current.panes()[0].getHeight(),e.pointerType==='touch'?14:8);
   if(!hit){setSelected(null);return;}stop(e);setSelected(hit.id);gesture.current={mode:'move',hit,original:history.present.find(d=>d.id===hit.id),start:p};
  }else {stop(e);gesture.current={mode:'create',start:p,path:[p]};}
  host.current.setPointerCapture(e.pointerId);
 };
 const pointerMove=e=>{
  const p=location(e),g=gesture.current;if(!p)return;
  if(g){stop(e);if(g.mode==='move')setDraft(moveDrawing(g.original,g.start,p,g.hit.anchor));
   else if(tool==='brush'){if(g.path.length<2000)g.path.push(p);setDraft({id:'preview',tool,points:g.path,color:'#f6c85f',width:2});}
   else {const points=anchors.current.length?[...anchors.current,p]:[g.start,p];setDraft({id:'preview',tool,points:tool==='channel'&&points.length===2?[...points,points[0]]:points,color:'#f6c85f',width:2});}
  }else if(anchors.current.length){setDraft({id:'preview',tool,points:[...anchors.current,p],color:'#f6c85f',width:2});}
 };
 const pointerUp=e=>{
  const g=gesture.current;if(!g)return;stop(e);const p=location(e)||g.start;gesture.current=null;
  if(host.current.hasPointerCapture(e.pointerId))host.current.releasePointerCapture(e.pointerId);
  if(g.mode==='move'){const moved=moveDrawing(g.original,g.start,p,g.hit.anchor);if(JSON.stringify(moved)!==JSON.stringify(g.original))commit(history.present.map(d=>d.id===moved.id?moved:d));else setDraft(null);return;}
  if(tool==='brush'){finishShape(g.path);return;}
  const count=anchorCount(tool),moved=Math.hypot(p.x-g.start.x,p.y-g.start.y)>5;
  if(!anchors.current.length&&moved&&count===2){finishShape([g.start,p]);return;}
  anchors.current=[...anchors.current,p];if(anchors.current.length===count)finishShape(anchors.current);
 };
 const fullscreen=async()=>{try{if(document.fullscreenElement===root.current)await document.exitFullscreen();else if(root.current.requestFullscreen)await root.current.requestFullscreen();else setFull(x=>!x);}catch{setFull(x=>!x);}};
 const selectedDrawing=history.present.find(d=>d.id===selected);
 const setToolSafe=value=>{cancel();setTool(value);if(value==='crosshair')setCrosshair(true);};
 return <section ref={root} tabIndex={0} aria-label="Professional market chart" className={`pc-chart pc-compact${full?' pc-fullscreen':''}`} onKeyDown={e=>{
  if(e.target.closest('input,textarea,select,[role="dialog"]'))return;
  if(e.key==='Escape'){cancel();setSelected(null);if(!document.fullscreenElement)setFull(false);}
  if(e.key==='Delete'||e.key==='Backspace'){if(selected){e.preventDefault();remove();}}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
 }}>
 <header className="pc-header"><div><strong>{pairSymbol||'Pool'} · USD {money(rows.at(-1)?.close)}</strong><span className="pc-range-change">{rangeChange===null?'':`${rangeChange>=0?'+':''}${rangeChange.toFixed(2)}% · loaded window, not 24h`}</span><small>{current?`${new Date(current.time*1000).toISOString().replace('T',' ').slice(0,19)} UTC · O ${money(current.open)} H ${money(current.high)} L ${money(current.low)} C ${money(current.close)} · Volume USD ${current.volume.toLocaleString()}`:'No candle at cursor'}</small></div><div className="pc-actions">
 <button title="Fit data" onClick={()=>{if(rows.length){chart.current?.timeScale().setVisibleLogicalRange({from:Math.max(-5,rows.length-100),to:rows.length+4});chart.current?.panes().forEach(p=>p.priceScale('right').setAutoScale(true));priceWheel.current?.reset();}}}>Fit data</button>
 <button onClick={()=>chart.current?.timeScale().scrollToRealTime()}>Latest</button><button aria-pressed={crosshair} onClick={()=>setCrosshair(x=>!x)}>Crosshair</button><button aria-pressed={showMarkers} onClick={()=>setShowMarkers(x=>!x)}>Trade markers</button><button onClick={fullscreen}>{full?'Exit fullscreen':'Fullscreen'}</button></div></header>
 <nav className="pc-controls" aria-label="Chart controls"><div>{TIMEFRAMES.map(t=><button key={t} aria-pressed={tf===t} onClick={()=>setTf(t)}>{t}</button>)}</div><button aria-expanded={manager} onClick={()=>setManager(x=>!x)}>Indicators</button></nav>
 {manager&&!settings&&!resetIndicators&&<Dialog title="Indicators" onClose={()=>setManager(false)}><section className="pc-manager" aria-label="Indicator manager"><header><span>One entry per study · edit period in Settings</span><button onClick={()=>setManager(false)} aria-label="Close indicator manager">Close</button></header><input autoFocus aria-label="Search indicators" placeholder="Search indicators…" value={search} onChange={e=>setSearch(e.target.value)}/><div>{configs.filter(c=>(label(c)+' '+(STUDY_NAMES[c.kind]||'')).toLowerCase().includes(search.toLowerCase())).map(c=><div key={c.id}><label><input type="checkbox" aria-label={`Enable ${label(c)}`} checked={c.enabled} onChange={e=>setConfigs(a=>a.map(x=>x.id===c.id?{...x,enabled:e.target.checked}:x))}/><span>{STUDY_NAMES[c.kind]||c.kind}<small>{c.settings.period?`Period ${c.settings.period}`:PANE_KINDS.has(c.kind)?'Separate pane':'Price overlay'}</small></span></label><button aria-label={`Settings ${label(c)}`} onClick={()=>setSettings(c)}>Settings</button></div>)}</div><button onClick={()=>setResetIndicators(true)}>Reset indicator settings</button></section></Dialog>}

 <div className="pc-studies" aria-label="Active indicators">{report.map(({config:c,outputs})=>{
  const i=current?rows.findIndex(r=>r.time===current.time):-1;
  const explanation=studyAvailability(rows,c.kind,c.settings,outputs,i);
  return <span key={c.id} title={explanation||label(c)}><button aria-label={`Disable ${label(c)}`} onClick={()=>setConfigs(a=>a.map(x=>x.id===c.id?{...x,enabled:false}:x))}>×</button><button onClick={()=>setSettings(c)}>{label(c)}</button><small>{explanation||outputs.map(o=>`${o.title}: ${Number.isFinite(o.values[i])?o.values[i].toPrecision(6):'—'}`).join(' · ')}</small></span>;
 })}</div>
 <div className="pc-tools" aria-label="Drawing tools"><button title="Select / pan" aria-label="Select / pan" aria-pressed={tool==='select'} onClick={()=>setToolSafe('select')}><ChartToolIcon tool="select"/></button>{Object.entries(DRAWING_TOOLS).map(([id,name])=><button title={name} aria-label={name} key={id} aria-pressed={tool===id} onClick={()=>setToolSafe(id)}><ChartToolIcon tool={id}/></button>)}<button title="Undo" aria-label="Undo" disabled={!history.past.length} onClick={undo}><ChartToolIcon tool="undo"/></button><button title="Redo" aria-label="Redo" disabled={!history.future.length} onClick={redo}><ChartToolIcon tool="redo"/></button><button title="Edit drawing" aria-label="Edit drawing" disabled={!selectedDrawing} onClick={()=>setEditor({drawing:selectedDrawing,isNew:false})}><ChartToolIcon tool="edit"/></button><button title="Delete drawing" aria-label="Delete drawing" disabled={!selectedDrawing} onClick={remove}><ChartToolIcon tool="delete"/></button><button title="Clear drawings" aria-label="Clear drawings" disabled={!history.present.length} onClick={()=>setClear(true)}><ChartToolIcon tool="clear"/></button></div>
 <div className="pc-status" role="status">{loading?'Refreshing candles… ':''}{error?`Unable to refresh: ${error}. `:''}{rows.length} candles · {tf} · {tool==='select'?'Drag empty plot to pan; select a drawing or its handles to move it.':`${DRAWING_TOOLS[tool]||'Crosshair'}: ${anchorCount(tool)} anchor(s); drag or tap; Escape cancels.`} {notice}{historyCursor&&<button type="button" disabled={olderLoading||loading} onClick={loadOlder}>{olderLoading?'Loading older candles…':'Load older candles'}</button>}{olderError&&<span role="alert"> {olderError}</span>}</div>
 {storageError&&<p role="alert">{storageError}</p>}
 <div className="pc-host" ref={host} style={{touchAction:'none','--pane-count':enabledPanes}} onPointerDownCapture={pointerDown} onPointerMoveCapture={pointerMove} onPointerUpCapture={pointerUp} onPointerCancelCapture={()=>{gesture.current=null;anchors.current=[];setDraft(null);}} onDoubleClickCapture={e=>{if(selectedDrawing){stop(e);setEditor({drawing:selectedDrawing,isNew:false});}}}/>
 <footer className="pc-footer"><span>{history.present.length} drawings · local storage per network/pool{loaded?'':' (loading)'}</span><span>{tradeStatus} · {markers.length} candle groups marked</span><span>UTC · indicators use returned observations; gaps are not filled · USD price / USD turnover · wheel plot: time zoom; wheel/drag right axis: price scale; Fit data: auto-scale</span></footer>
 {settings&&<Settings config={settings} onRemove={()=>{setConfigs(a=>a.map(c=>c.id===settings.id?{...c,enabled:false}:c));setSettings(null);}} onClose={()=>setSettings(null)} onApply={value=>setConfigs(a=>a.map(x=>x.id===value.id?value:x))}/>}
 {editor&&<DrawingSettings drawing={editor.drawing} onClose={()=>setEditor(null)} onApply={value=>{commit(editor.isNew?[...history.present,value]:history.present.map(x=>x.id===value.id?value:x));setSelected(value.id);}}/>}
 {resetIndicators&&<Dialog title="Reset indicators?" onClose={()=>setResetIndicators(false)}><p>Restore all indicator presets and defaults? Drawings will not change.</p><footer><button onClick={()=>setResetIndicators(false)}>Cancel</button><button onClick={()=>{setConfigs(workspaceIndicators());setResetIndicators(false);}}>Confirm reset</button></footer></Dialog>}
 {clear&&<Dialog title="Clear drawings?" onClose={()=>setClear(false)}><p>Remove drawings for this network and pool only? You can undo this action.</p><footer><button onClick={()=>setClear(false)}>Cancel</button><button onClick={()=>{commit([]);setSelected(null);cancel();setClear(false);}}>Confirm clear</button></footer></Dialog>}
 </section>;
}
