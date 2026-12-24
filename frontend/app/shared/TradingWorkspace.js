'use client';
import {useEffect,useRef,useState} from 'react';
import './TradingWorkspace.css';
export default function TradingWorkspace({chart,transactions}) {
 const root=useRef(null),drag=useRef(false);const [ratio,setRatio]=useState(64),[tab,setTab]=useState('chart');
 useEffect(()=>{
  const update=()=>{if(root.current){const top=root.current.getBoundingClientRect().top;root.current.style.setProperty('--workspace-height',`${Math.max(460,window.innerHeight-Math.max(120,top)-12)}px`)}};
  update();window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update);
 },[]);
 const move=e=>{if(!drag.current)return;const box=root.current.getBoundingClientRect();setRatio(Math.max(45,Math.min(75,(e.clientY-box.top)/box.height*100)))};
 return <div className="trading-workspace" ref={root} style={{'--chart-share':`${ratio}%`}} data-mobile-view={tab}>
 <div className="trading-mobile-tabs" role="tablist" aria-label="Market workspace view"><button role="tab" id="market-chart-tab" aria-selected={tab==='chart'} aria-controls="market-chart-view" onClick={()=>setTab('chart')}>Chart</button><button role="tab" id="market-trades-tab" aria-selected={tab==='transactions'} aria-controls="market-trades-view" onClick={()=>setTab('transactions')}>Transactions</button></div>
 <section id="market-chart-view" className="trading-chart-slot" aria-label="Price chart workspace">{chart}</section>
 <div className="trading-splitter" role="separator" tabIndex={0} aria-label="Resize chart and transactions" aria-orientation="horizontal" aria-valuemin={45} aria-valuemax={75} aria-valuenow={Math.round(ratio)}
 onKeyDown={e=>{if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();setRatio(r=>e.key==='Home'?45:e.key==='End'?75:Math.max(45,Math.min(75,r+(e.key==='ArrowUp'?-3:3))))}}}
 onPointerDown={e=>{if(e.button!==0)return;drag.current=true;e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault()}} onPointerMove={move} onPointerUp={e=>{drag.current=false;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}} onPointerCancel={()=>{drag.current=false}} title="Drag or use arrow keys to resize"><span/></div>
 <section id="market-trades-view" className="trading-transactions-slot" aria-label="Transactions workspace">{transactions}</section>
 </div>;
}
