"use client";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
import Shell from "../../../shared/Shell";
import PremiumTokenProfile from "../../../shared/PremiumTokenProfile";
import TokenBoosterBadge from "../../../shared/TokenBoosterBadge";
import MarketChart from "../../../shared/MarketChart";
import TransactionHistory from "../../../shared/TransactionHistory";
import {Copy,ExternalLink,ChevronDown} from "lucide-react";

const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");
const explorers={ethereum:"https://etherscan.io/address/",bsc:"https://bscscan.com/address/",solana:"https://solscan.io/account/",base:"https://basescan.org/address/",polygon:"https://polygonscan.com/address/",arbitrum:"https://arbiscan.io/address/",avalanche:"https://snowtrace.io/address/",optimism:"https://optimistic.etherscan.io/address/",fantom:"https://sonicscan.org/address/",tron:"https://tronscan.org/#/address/"};
const fmt=n=>n==null?"—":Number(n).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:8});
const pairAge=value=>{if(!value)return "—";const ms=Date.now()-new Date(value).getTime();if(!Number.isFinite(ms)||ms<0)return "—";const days=Math.floor(ms/86400000);if(days<1)return Math.max(1,Math.floor(ms/3600000))+"h";const years=Math.floor(days/365),months=Math.floor((days%365)/30),rest=days%30;return years?`${years}y ${months}mo`:months?`${months}mo ${rest}d`:`${days}d`;};

export default function Coin(){
  const {chain,address}=useParams();
  const [data,setData]=useState(null),[err,setErr]=useState(""),[copied,setCopied]=useState(false),[featured,setFeatured]=useState([]),[featuredOpen,setFeaturedOpen]=useState(true);
  useEffect(()=>{
    fetch(API+"/api/promotions/featured-tokens",{cache:"no-store"}).then(r=>r.ok?r.json():[]).then(rows=>setFeatured(Array.isArray(rows)?rows:[])).catch(()=>setFeatured([]));
  },[]);
  useEffect(()=>{
    if(!chain||!address)return;
    fetch(API+"/api/pairs/"+encodeURIComponent(chain)+"/"+encodeURIComponent(address),{cache:"no-store"})
      .then(r=>{if(!r.ok)throw Error("Pair not found or API unavailable");return r.json()})
      .then(setData).catch(e=>setErr(e.message));
  },[chain,address]);
  const copy=async()=>{await navigator.clipboard.writeText(data?.pair_address||address);setCopied(true);setTimeout(()=>setCopied(false),1500);};
  return <Shell chatChain={chain} chatAddress={data?.token0_address||address} hidePromotion><div className="page-wrap coin-page coin-detail-page">
    <div className="eyebrow">CDEX / COIN DETAILS</div>
    <section className="panel" style={{marginBottom:14,padding:"10px 14px"}}><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}><div><span className="eyebrow">PAID & VERIFIED</span><strong style={{display:"block",fontSize:13}}>Featured Tokens</strong></div><button className="outline-btn" type="button" onClick={()=>setFeaturedOpen(v=>!v)} aria-expanded={featuredOpen}>{featuredOpen?"Hide":"View"} <ChevronDown size={14}/></button></div><div style={{display:"flex",gap:8,overflowX:"auto",paddingTop:9}}>{featured.length ? featured.slice(0,8).map(item=><a key={item.chain+":"+item.token_address} href={"/coin/"+encodeURIComponent(item.chain)+"/"+encodeURIComponent(item.token_address)} className="outline-btn" style={{whiteSpace:"nowrap",textDecoration:"none",display:"inline-flex",alignItems:"center",gap:6}}>{item.token_name||item.project_name||"Featured token"} <ExternalLink size={12}/></a>) : [["Sample Project","SOL"],["Example Token","ETH"],["Demo Coin","BNB"]].map(([name,network])=><span key={network} className="outline-btn" style={{whiteSpace:"nowrap",display:"inline-flex",alignItems:"center",gap:8,opacity:.85}}><span>{name} · {network}</span><span className="tier-label">SAMPLE</span></span>)}</div>{featuredOpen&&<p className="muted" style={{marginTop:8}}>{featured.length ? "Approved paid token information. Select a token to open its details." : "Sample preview only. These are placeholders, not paid or verified listings. Real tokens appear automatically after payment and admin approval."}</p>}</section>
    {err?<div className="notice warning">{err}. Return to <a href="/">All Pairs</a>.</div>:!data?<div className="panel empty">Loading pair details…</div>:<>
      <div className="coin-hero concept-two-hero">
        <div className="coin-identity">
          <div className="coin-avatar">{data.token0_image_url?<img src={data.token0_image_url} alt=""/>:(data.token0_symbol||"T").slice(0,2)}</div>
          <div className="coin-name"><h1>{data.token0_symbol||"Token"} <span>/ {data.token1_symbol||"—"}</span> {data.token0_address&&<TokenBoosterBadge chain={chain} address={data.token0_address}/>}</h1><p>{data.dex_id||"Decentralized Exchange"} <span className="coin-chain-dot">●</span> {chain}</p></div>
        </div>
        <div className="coin-hero-price"><strong>{fmt(data.price_usd)}</strong><span className={Number(data.price_change_24h)>=0?"positive":"negative"}>{data.price_change_24h==null?"—":(Number(data.price_change_24h)>=0?"+":"")+Number(data.price_change_24h).toFixed(2)+"%"} <small>24H</small></span></div>
        <div className="coin-hero-actions"><a className="outline-btn" href={data.pair_url||"#"} target="_blank" rel="noreferrer">View market <ExternalLink size={13}/></a></div>
      </div>
      <div className="coin-detail-layout">
        <main className="coin-chart-column">
          <section className="panel coin-chart-panel"><div className="coin-column-heading"><div><span className="eyebrow">MARKET</span><h2 className="coin-side-title">Price chart</h2></div><span className="live-data-chip">PAIR DATA</span></div><MarketChart apiBase={API} chain={chain} address={data.pair_address} pairSymbol={(data.token0_symbol||"TOKEN")+"/"+(data.token1_symbol||"—")}/></section>
        </main>
        <aside className="coin-info-column">
          <section className="panel coin-market-stats">
            <div className="market-stat"><span>PRICE USD</span><strong>{fmt(data.price_usd)}</strong></div>
            <div className="market-stat"><span>LIQUIDITY</span><strong>{fmt(data.liquidity_usd)}</strong></div>
            <div className="market-stat"><span>24H VOLUME</span><strong>{fmt(data.volume_24h_usd)}</strong></div>
            <div className="market-stat"><span>24H CHANGE</span><strong className={Number(data.price_change_24h)>=0?"positive":"negative"}>{data.price_change_24h==null?"—":Number(data.price_change_24h).toFixed(2)+"%"}</strong></div>
            <div className="market-stat"><span>PAIR AGE</span><strong title={data.pair_created_at?new Date(data.pair_created_at).toLocaleString():"Creation date unavailable"}>{pairAge(data.pair_created_at)}</strong></div>
          </section>
          <section className="panel coin-project-panel"><span className="eyebrow">PROJECT</span><h2 className="coin-side-title">Project information</h2>{data.token0_address?<PremiumTokenProfile chain={chain} address={data.token0_address}/>:<p className="muted">Token contract information is not available.</p>}</section>
          <section className="panel coin-contract-panel"><h2>Pair information</h2>
            <div className="contract-row"><span>Pair</span><code>{data.pair_address}</code><button className="icon-btn" onClick={copy}><Copy size={13}/>{copied?"Copied":""}</button><a href={(explorers[chain]||"https://etherscan.io/address/")+data.pair_address} target="_blank" rel="noreferrer"><ExternalLink size={13}/></a></div>
            <div className="contract-row"><span>Token</span><code>{data.token0_address||"—"}</code></div>
            <div className="contract-row"><span>Quote</span><code>{data.token1_address||"—"}</code></div>
          </section>
        </aside>
      </div>
      <section className="panel transaction-panel coin-full-transactions coin-transactions-wide">
        <div className="coin-column-heading"><div><span className="eyebrow">ON-CHAIN ACTIVITY</span><h2 className="coin-side-title">Transactions</h2></div><span className="live-data-chip">SWAPS</span></div>
        <TransactionHistory apiBase={API} chain={chain} address={data.pair_address}/>
      </section>
    </>}
  </div></Shell>;
}
