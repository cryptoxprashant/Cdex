"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, ArrowDownUp, ArrowUpRight, BarChart3, Bell, ChevronDown, CircleHelp, Copy, ExternalLink, Globe2, LayoutDashboard, Menu, MessageCircle, Search, ShieldCheck, Sparkles, Trophy, X } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-y3zs.onrender.com").replace(/\/$/, "");
const NETWORKS = [{"id":"ethereum","name":"Ethereum","short":"ETH"},{"id":"bsc","name":"BNB Chain","short":"BNB"},{"id":"solana","name":"Solana","short":"SOL"},{"id":"base","name":"Base","short":"BASE"},{"id":"polygon","name":"Polygon","short":"POL"},{"id":"arbitrum","name":"Arbitrum","short":"ARB"},{"id":"avalanche","name":"Avalanche","short":"AVAX"},{"id":"optimism","name":"Optimism","short":"OP"},{"id":"fantom","name":"Sonic","short":"S"},{"id":"tron","name":"Tron","short":"TRX"},{"id":"robinhood","name":"Robinhood Chain","short":"HOOD"},{"id":"sui","name":"Sui","short":"SUI"},{"id":"ton","name":"TON","short":"TON"},{"id":"aptos","name":"Aptos","short":"APT"},{"id":"sei","name":"Sei","short":"SEI"},{"id":"zksync","name":"zkSync Era","short":"ZK"},{"id":"linea","name":"Linea","short":"LINEA"},{"id":"scroll","name":"Scroll","short":"SCR"},{"id":"mantle","name":"Mantle","short":"MNT"},{"id":"berachain","name":"Berachain","short":"BERA"}];
const money = n => n == null || n === "" ? "—" : Number(n).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:Number(n)<1?8:2});
const compact = n => n == null ? "—" : Number(n).toLocaleString("en-US",{notation:"compact",maximumFractionDigits:2});
const pct = n => n == null ? "—" : (Number(n)>=0?"+":"")+Number(n).toFixed(2)+"%";
function Logo({pair}) { const src=pair?.token0_image_url; return src ? <img className="coin-logo" src={src} alt="" onError={e=>{e.currentTarget.style.display="none"}}/> : <span className="coin-fallback">{(pair?.token0_symbol||"?").slice(0,2).toUpperCase()}</span>; }
function Shell({children,active="pairs"}) {
 const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false);
 return <div className="app-shell">
  <header className="topbar"><div className="brand"><button className="icon-btn mobile-menu" onClick={()=>setMobile(!mobile)}><Menu size={19}/></button><span className="brand-mark">C</span><span>THE <b>CDEX</b></span><span className="live-pill"><i/> LIVE MARKETS</span></div><div className="top-actions"><span className="network-status"><i/> API CONNECTION</span><button className="icon-btn"><Bell size={17}/></button><button className="wallet-btn" onClick={()=>alert("Wallet connection will be enabled after wallet authentication is integrated.")}>Connect Wallet <ArrowUpRight size={14}/></button></div></header>
  <div className="promo-strip"><Link href="/advertising"><span className="promo-live">THE CDEX</span><span className="promo-marquee">Multi-chain market discovery · Token promotion · Community — <b>Advertise on THE CDEX — CLICK HERE</b></span><span className="promo-arrow">↗</span></Link></div>
  <div className="layout">
   <aside className={`sidebar ${collapsed?"collapsed":""} ${mobile?"mobile-open":""}`}>
    <div className="side-head"><span>WORKSPACE</span><button className="icon-btn collapse-btn" onClick={()=>setCollapsed(!collapsed)} title="Collapse / expand menu">{collapsed?"›":"‹"}</button></div>
    <nav className="nav-list">
     <Link className={active==="pairs"?"active":""} href="/"><LayoutDashboard size={17}/><span>All Pairs</span></Link>
     <Link className={active==="liquidity"?"active":""} href="/liquidity"><BarChart3 size={17}/><span>Liquidity Markets</span></Link>
     <div className="nav-label">COMMUNITY</div>
     <Link className={active==="community"?"active":""} href="/community"><MessageCircle size={17}/><span>Community Chat</span><em>PRIVATE</em></Link>
     <Link className={active==="leaderboard"?"active":""} href="/leaderboard"><Trophy size={17}/><span>Leaderboard</span></Link>
     <div className="nav-label">PROJECT SERVICES</div>
     <Link className={active==="advertising"?"active":""} href="/advertising"><Sparkles size={17}/><span>Advertising</span></Link>
     <Link className={active==="premium"?"active":""} href="/premium"><ShieldCheck size={17}/><span>Premium Members</span></Link>
    </nav>
    <div className="side-networks"><div className="nav-label">NETWORKS <span>20</span></div>{NETWORKS.map(n=><button key={n.id} className="network-item" onClick={()=>{window.location.href="/?network="+n.id}}><span className={"chain-dot "+n.id}/><span>{n.name}</span></button>)}</div>
    <div className="sidebar-bottom"><CircleHelp size={15}/><span>Help & documentation</span></div>
   </aside>
   <main className="main-area">{children}<footer className="footer"><span>THE CDEX © 2026</span><span>Market data provided by connected on-chain sources · Not financial advice</span><span>20 NETWORKS</span></footer></main>
  </div>
 </div>
}
export default function Home(){
 const [pairs,setPairs]=useState([]),[network,setNetwork]=useState("all"),[query,setQuery]=useState(""),[loading,setLoading]=useState(true),[error,setError]=useState(""),[sort,setSort]=useState("first_seen"),[updated,setUpdated]=useState(null);
 useEffect(()=>{const n=new URLSearchParams(window.location.search).get("network");if(n&&NETWORKS.some(x=>x.id===n))setNetwork(n)},[]);
 useEffect(()=>{let alive=true;async function load(){try{setLoading(true);setError("");const url=network==="all"?API+"/api/pairs/all":API+"/api/pairs?network="+encodeURIComponent(network)+"&limit=500";const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw new Error("Market API returned "+r.status);const d=await r.json();if(alive){setPairs(Array.isArray(d)?d:[]);setUpdated(new Date());}}catch(e){if(alive)setError(e.message+" — check the Render API connection.");}finally{if(alive)setLoading(false)}}load();const timer=setInterval(load,60000);return()=>{alive=false;clearInterval(timer)}},[network]);
 const filtered=useMemo(()=>pairs.filter(p=>(p.token0_symbol+" "+p.token1_symbol+" "+p.chain+" "+p.pair_address).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==="liquidity"?Number(b.liquidity_usd||0)-Number(a.liquidity_usd||0):sort==="volume"?Number(b.volume_24h_usd||0)-Number(a.volume_24h_usd||0):new Date(b.first_seen||0)-new Date(a.first_seen||0)),[pairs,query,sort]);
 const totalLiquidity=pairs.reduce((s,p)=>s+Number(p.liquidity_usd||0),0),totalVolume=pairs.reduce((s,p)=>s+Number(p.volume_24h_usd||0),0);
 return <Shell active="pairs"><div className="page-wrap">
  <div className="eyebrow"><span className="eyebrow-line"/> ON-CHAIN MARKET INTELLIGENCE</div><div className="page-title-row"><div><h1>Market Overview</h1><p className="subtitle">Discover tokens and liquidity across our 20-network target list. Live pair data appears as each network is confirmed by the data provider.</p></div><button className="refresh-btn" onClick={()=>window.location.reload()}><Activity size={15}/> Refresh data</button></div>
  <div className="stats-grid"><div className="stat-card"><span>TRACKED PAIRS</span><strong>{loading?"—":compact(pairs.length)}</strong><small><i className="green-dot"/> Across selected networks</small></div><div className="stat-card"><span>TRACKED LIQUIDITY</span><strong>{loading?"—":money(totalLiquidity)}</strong><small>Available pool reserves</small></div><div className="stat-card"><span>24H VOLUME</span><strong>{loading?"—":money(totalVolume)}</strong><small>Reported pool volume</small></div><div className="stat-card"><span>NETWORKS</span><strong>20</strong><small><i className="green-dot"/> Configured network set</small></div></div>
  <section className="panel market-panel"><div className="panel-heading"><div><h2>All Pairs <span className="count-chip">{filtered.length}</span></h2><p>Recently discovered markets and token pairs</p></div><div className="market-tools"><div className="search-box"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search token or contract"/></div><select value={network} onChange={e=>setNetwork(e.target.value)}><option value="all">All networks</option>{NETWORKS.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select><select value={sort} onChange={e=>setSort(e.target.value)}><option value="first_seen">Newest</option><option value="liquidity">Liquidity</option><option value="volume">24h Volume</option></select></div></div>
   {error&&<div className="notice warning">{error} <button onClick={()=>window.location.reload()}>Retry</button></div>}
   <div className="table-scroll"><table><thead><tr><th>PAIR / DEX</th><th>NETWORK</th><th>PRICE</th><th>24H CHANGE</th><th>LIQUIDITY</th><th>24H VOLUME</th><th>FDV</th><th/></tr></thead><tbody>
    {loading&&Array.from({length:7},(_,i)=><tr key={i}><td colSpan="8"><div className="skeleton-row"/></td></tr>)}
    {!loading&&!error&&filtered.slice(0,100).map((p,i)=><tr key={p.id||p.chain+p.pair_address}><td><Link className="pair-cell" href={`/coin/${p.chain}/${encodeURIComponent(p.pair_address)}`}><Logo pair={p}/><span><b>{p.token0_symbol||"TOKEN"} <small>/ {p.token1_symbol||"—"}</small></b><small>{p.dex_id||"DEX"} · {String(p.pair_address||"").slice(0,7)}…{String(p.pair_address||"").slice(-5)}</small></span></Link></td><td><span className="chain-label"><i className={"chain-dot "+p.chain}/>{NETWORKS.find(n=>n.id===p.chain)?.name||p.chain}</span></td><td className="mono">{money(p.price_usd)}</td><td className={Number(p.price_change_24h)>=0?"positive":"negative"}>{pct(p.price_change_24h)}</td><td className="mono">{money(p.liquidity_usd)}</td><td className="mono">{money(p.volume_24h_usd)}</td><td className="mono">{money(p.fdv_usd)}</td><td><Link className="row-arrow" href={`/coin/${p.chain}/${encodeURIComponent(p.pair_address)}`}><ArrowUpRight size={16}/></Link></td></tr>)}
    {!loading&&!error&&filtered.length===0&&<tr><td colSpan="8" className="empty">No matching markets found.</td></tr>}
   </tbody></table></div><div className="table-foot"><span>Showing {Math.min(filtered.length,100)} of {filtered.length} markets</span><span>{updated?"Updated "+updated.toLocaleTimeString():"Waiting for market data"} · Auto refresh 60s</span></div>
  </section>
  <div className="bottom-grid"><div className="panel mini-panel"><div className="mini-icon"><Globe2 size={18}/></div><div><h3>Multi-chain discovery</h3><p>Browse new pairs across twenty configured blockchain networks.</p></div><Link href="/liquidity">Explore liquidity <ArrowUpRight size={14}/></Link></div><div className="panel mini-panel"><div className="mini-icon"><ShieldCheck size={18}/></div><div><h3>Project verification</h3><p>Project promotion and token information updates require authorization review.</p></div><Link href="/advertising">Project services <ArrowUpRight size={14}/></Link></div></div>
 </div></Shell>
}