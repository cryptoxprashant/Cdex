"use client";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
import Shell from "../../../shared/Shell";
import CommunityMembershipButton from "../../../shared/CommunityMembershipButton";
import TokenCommunityChat from "../../../shared/TokenCommunityChat";
import PremiumTokenProfile from "../../../shared/PremiumTokenProfile";
import TokenBoosterBadge from "../../../shared/TokenBoosterBadge";
import MarketChart from "../../../shared/MarketChart";
import {Copy,ExternalLink} from "lucide-react";

const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-y3zs.onrender.com").replace(/\/$/,"");
const explorers={ethereum:"https://etherscan.io/address/",bsc:"https://bscscan.com/address/",solana:"https://solscan.io/account/",base:"https://basescan.org/address/",polygon:"https://polygonscan.com/address/",arbitrum:"https://arbiscan.io/address/",avalanche:"https://snowtrace.io/address/",optimism:"https://optimistic.etherscan.io/address/",fantom:"https://sonicscan.org/address/",tron:"https://tronscan.org/#/address/"};
const fmt=n=>n==null?"—":Number(n).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:8});

export default function Coin(){
  const {chain,address}=useParams();
  const [data,setData]=useState(null),[err,setErr]=useState(""),[copied,setCopied]=useState(false);
  useEffect(()=>{
    if(!chain||!address)return;
    fetch(API+"/api/pairs/"+encodeURIComponent(chain)+"/"+encodeURIComponent(address),{cache:"no-store"})
      .then(r=>{if(!r.ok)throw Error("Pair not found or API unavailable");return r.json()})
      .then(setData).catch(e=>setErr(e.message));
  },[chain,address]);
  const copy=async()=>{await navigator.clipboard.writeText(data?.pair_address||address);setCopied(true);setTimeout(()=>setCopied(false),1500);};
  return <Shell><div className="page-wrap coin-page">
    <div className="eyebrow">CDEX / COIN DETAILS</div>
    {err?<div className="notice warning">{err}. Return to <a href="/">All Pairs</a>.</div>:!data?<div className="panel empty">Loading pair details…</div>:<>
      <div className="coin-hero">
        <div className="coin-avatar">{data.token0_image_url?<img src={data.token0_image_url} alt=""/>:(data.token0_symbol||"T").slice(0,2)}</div>
        <div className="coin-name"><h1>{data.token0_symbol||"Token"} <span>/ {data.token1_symbol||"—"}</span> {data.token0_address&&<TokenBoosterBadge chain={chain} address={data.token0_address}/>}</h1><p>{data.dex_id||"Decentralized Exchange"} · {chain}</p></div>
        <a className="outline-btn" href={data.pair_url||"#"} target="_blank" rel="noreferrer">View market <ExternalLink size={14}/></a>
      </div>
      <div className="stats-grid">
        <div className="stat-card"><span>PRICE USD</span><strong>{fmt(data.price_usd)}</strong></div>
        <div className="stat-card"><span>LIQUIDITY</span><strong>{fmt(data.liquidity_usd)}</strong></div>
        <div className="stat-card"><span>24H VOLUME</span><strong>{fmt(data.volume_24h_usd)}</strong></div>
        <div className="stat-card"><span>24H CHANGE</span><strong className={Number(data.price_change_24h)>=0?"positive":"negative"}>{data.price_change_24h==null?"—":Number(data.price_change_24h).toFixed(2)+"%"}</strong></div>
      </div>
      <div className="coin-detail-layout">
        <aside className="coin-chat-column">
          <div className="coin-column-heading"><span className="eyebrow">TOKEN COMMUNITY</span><span className="private-chip">PRIVATE</span></div>
          <h2 className="coin-side-title">{data.token0_symbol||"Token"} Chat</h2>
          <p className="muted">A separate room for this token. Active paid members only.</p>
          {data.token0_address?<><CommunityMembershipButton tokenChain={chain} tokenAddress={data.token0_address}/><TokenCommunityChat tokenChain={chain} tokenAddress={data.token0_address}/></>:<div className="notice warning">Token contract address is not available. Community membership cannot be opened.</div>}
        </aside>
        <main className="coin-chart-column">
          <section className="panel coin-chart-panel"><div className="coin-column-heading"><div><span className="eyebrow">MARKET</span><h2 className="coin-side-title">Price chart</h2></div><span className="live-data-chip">PAIR DATA</span></div><MarketChart chain={chain} address={data.pair_address} pairSymbol={(data.token0_symbol||"TOKEN")+"/"+(data.token1_symbol||"—")}/></section>
          <section className="panel transaction-panel">
            <div className="coin-column-heading"><div><span className="eyebrow">ON-CHAIN ACTIVITY</span><h2 className="coin-side-title">Transaction history</h2></div><span className="live-data-chip">SWAPS</span></div>
            <div className="transaction-empty"><span className="transaction-empty-mark">↕</span><strong>Transaction feed connection pending</strong><p>Buy and sell swaps will be listed here with time, wallet, amount, USD value and an explorer link. No sample transactions are displayed as real activity.</p></div>
          </section>
          <section className="panel contract-panel"><h2>Pair & contract information</h2>
            <div className="contract-row"><span>Pair address</span><code>{data.pair_address}</code><button className="icon-btn" onClick={copy}><Copy size={15}/>{copied?"Copied":""}</button><a href={(explorers[chain]||"https://etherscan.io/address/")+data.pair_address} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Explorer</a></div>
            <div className="contract-row"><span>Token address</span><code>{data.token0_address||"Not provided"}</code></div>
            <div className="contract-row"><span>Quote token</span><code>{data.token1_address||"Not provided"}</code></div>
          </section>
        </main>
        <aside className="coin-info-column"><section className="panel coin-project-panel"><span className="eyebrow">PROJECT</span><h2 className="coin-side-title">Project information</h2>{data.token0_address?<PremiumTokenProfile chain={chain} address={data.token0_address}/>:<p className="muted">Token contract information is not available.</p>}</section></aside>
      </div>
    </>}
  </div></Shell>;
}
