"use client";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
import Shell from "../../../shared/Shell";
import {TokenIcon,NetworkBadge} from "../../../shared/AssetIcons";
import {movementClass} from "../../../shared/asset-identity.mjs";
import PremiumTokenProfile from "../../../shared/PremiumTokenProfile";
import TokenBoosterBadge from "../../../shared/TokenBoosterBadge";
import MarketChart from "../../../shared/MarketChart";
import MarketFreshness from "../../../shared/MarketFreshness";
import "../../../shared/TerminalReadability.css";
import TradingWorkspace from "../../../shared/TradingWorkspace";
import TransactionHistory from "../../../shared/TransactionHistory";
import CdexShield from "../../../shared/CdexShield";
import {Copy,ExternalLink} from "lucide-react";

const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");
const explorers={ethereum:"https://etherscan.io/address/",bsc:"https://bscscan.com/address/",solana:"https://solscan.io/account/",base:"https://basescan.org/address/",polygon:"https://polygonscan.com/address/",arbitrum:"https://arbiscan.io/address/",avalanche:"https://snowtrace.io/address/",optimism:"https://optimistic.etherscan.io/address/",fantom:"https://sonicscan.org/address/",tron:"https://tronscan.org/#/address/"};
const fmt=n=>n==null?"—":Number(n).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:8});
const pairAge=value=>{if(!value)return "—";const ms=Date.now()-new Date(value).getTime();if(!Number.isFinite(ms)||ms<0)return "—";const days=Math.floor(ms/86400000);if(days<1)return Math.max(1,Math.floor(ms/3600000))+"h";const years=Math.floor(days/365),months=Math.floor((days%365)/30),rest=days%30;return years?`${years}y ${months}mo`:months?`${months}mo ${rest}d`:`${days}d`;};

export default function Coin(){
  const {chain,address}=useParams();
  return <CoinPage key={chain+":"+address} chain={chain} address={address}/>;
}

function CoinPage({chain,address}){
  const [data,setData]=useState(null),[err,setErr]=useState(""),[copied,setCopied]=useState(false);
  useEffect(()=>{
    if(!chain||!address)return;
    const controller=new AbortController();
    setData(null);setErr("");
    fetch(API+"/api/pairs/"+encodeURIComponent(chain)+"/"+encodeURIComponent(address),{cache:"no-store",signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error("Pair not found or API unavailable");return r.json()})
      .then(value=>{if(!controller.signal.aborted)setData(value)}).catch(e=>{if(!controller.signal.aborted)setErr(e.message)});
    return()=>controller.abort();
  },[chain,address]);
  const copy=async(value)=>{if(!value)return;await navigator.clipboard.writeText(String(value));setCopied(true);setTimeout(()=>setCopied(false),1500);};
  return <Shell chatChain={chain} chatAddress={data?.token0_address||address} hidePromotion><div className="page-wrap coin-page coin-detail-page">
    <div className="eyebrow">CDEX / COIN DETAILS</div>
    {err?<div className="notice warning">{err}. Return to <a href="/">All Pairs</a>.</div>:!data?<div className="panel empty">Loading pair details…</div>:<>
      <div className="coin-hero concept-two-hero">
        <div className="coin-identity">
          <div className="coin-avatar"><TokenIcon chain={chain} address={data.token0_address} pair={data} label={data.token0_symbol} size={40}/></div>
          <div className="coin-name"><h1>{data.token0_symbol||"Token"} <span>/ {data.token1_symbol||"—"}</span> {data.token0_address&&<TokenBoosterBadge chain={chain} address={data.token0_address}/>}</h1><p>{data.dex_id||"Decentralized Exchange"} <NetworkBadge chain={chain}/></p></div>
        </div>
        <div className="coin-hero-price"><strong>{fmt(data.price_usd)}</strong><span className={movementClass(data.price_change_24h)}>{data.price_change_24h==null?"—":(Number(data.price_change_24h)>=0?"+":"")+Number(data.price_change_24h).toFixed(2)+"%"} <small>24H</small></span><MarketFreshness pair={data}/></div>
        <div className="coin-hero-actions"><a className="outline-btn" href={data.pair_url||"#"} target="_blank" rel="noreferrer">View market <ExternalLink size={13}/></a></div>
      </div>
      <div className="coin-detail-layout">
        <main className="coin-chart-column">
          <TradingWorkspace chart={<section className="panel coin-chart-panel"><div className="coin-column-heading"><div><span className="eyebrow">MARKET</span><h2 className="coin-side-title">Price chart</h2></div><span className="live-data-chip">PAIR DATA</span></div><MarketChart apiBase={API} chain={chain} address={data.pair_address} pairSymbol={(data.token0_symbol||"TOKEN")+"/"+(data.token1_symbol||"—")}/></section>} transactions={<section className="panel transaction-panel coin-full-transactions coin-transactions-wide">
        <div className="coin-column-heading"><div><span className="eyebrow">ON-CHAIN ACTIVITY</span><h2 className="coin-side-title">Transactions</h2></div><span className="live-data-chip">SWAPS</span></div>
        <TransactionHistory apiBase={API} chain={chain} address={data.pair_address}/>
      </section>}/>

        </main>
        <aside className="coin-info-column"><div className="coin-info-rail">
          <section className="coin-project-showcase" aria-label="Verified project information">
            <div className="coin-project-showcase-heading"><span className="eyebrow">PROJECT PROFILE</span><h2>Token information</h2></div>
            {data.token0_address?<PremiumTokenProfile chain={chain} address={data.token0_address}/>:<p className="muted">Project information is not available.</p>}
          </section>
          <section className="coin-market-stats">
            <div className="market-stat"><span>PRICE USD</span><strong>{fmt(data.price_usd)}</strong></div>
            <div className="market-stat"><span>LIQUIDITY</span><strong>{fmt(data.liquidity_usd)}</strong></div>
            <div className="market-stat"><span>24H VOLUME</span><strong>{fmt(data.volume_24h_usd)}</strong></div>
            <div className="market-stat"><span>24H CHANGE</span><strong className={movementClass(data.price_change_24h)}>{data.price_change_24h==null?"—":Number(data.price_change_24h).toFixed(2)+"%"}</strong></div>
            <div className="market-stat"><span>MARKET CAP</span><strong>{fmt(data.market_cap_usd)}</strong></div>
            <div className="market-stat"><span>FDV</span><strong>{fmt(data.fdv_usd)}</strong></div>
            <div className="market-stat"><span>24H BUYS / SELLS</span><strong>{data.buys_24h==null&&data.sells_24h==null?"—":Number(data.buys_24h||0).toLocaleString()+" / "+Number(data.sells_24h||0).toLocaleString()}</strong></div>
            <div className="market-stat"><span>PAIR AGE</span><strong title={data.pair_created_at?new Date(data.pair_created_at).toLocaleString():"Creation date unavailable"}>{pairAge(data.pair_created_at)}</strong></div>
          </section>
          <section className="coin-pool-panel">
            <h2>Pool & pair</h2>
            <div className="coin-detail-facts">
              <div><span>DEX</span><strong>{data.dex_id||"—"}</strong></div>
              <div><span>PAIR AGE</span><strong>{pairAge(data.pair_created_at)}</strong></div>
              <div><span>LIQUIDITY</span><strong>{fmt(data.liquidity_usd)}</strong></div>
              <div><span>24H VOLUME</span><strong>{fmt(data.volume_24h_usd)}</strong></div>
            </div>
            <p className="coin-data-note">Pool token quantities are not supplied by the current pair-data feed.</p>
          </section>
          <CdexShield apiBase={API} chain={chain} address={data.token0_address} liquidity={data.liquidity_usd} volume={data.volume_24h_usd} buys={data.buys_24h} sells={data.sells_24h} checkedAt={data.market_checked_at}/>
          <section className="coin-discovery-panel">
            <h2>Social & pair discovery</h2>
            <div className="coin-discovery-links">
              <a href={"https://x.com/search?q="+encodeURIComponent(data.token0_symbol||data.token0_address||"")} target="_blank" rel="noreferrer">Search on X <ExternalLink size={12}/></a>
              <a href={"https://dexscreener.com/search?q="+encodeURIComponent(data.token0_address||data.token0_symbol||"")} target="_blank" rel="noreferrer">Other pairs <ExternalLink size={12}/></a>
              {data.pair_url&&<a href={data.pair_url} target="_blank" rel="noreferrer">Open market source <ExternalLink size={12}/></a>}
            </div>
            <p className="coin-data-note">Official website and social links appear in the verified project profile above when submitted and approved.</p>
          </section>
          <section className="coin-boost-panel">
            <div><span className="eyebrow">PROJECT PROMOTION</span><h2>Boost this token</h2><p>Explore CDEX promotion options for this project.</p></div>
            <a href="/advertising" className="coin-boost-link">Explore promotion <ExternalLink size={12}/></a>
          </section>
          <section className="coin-contract-panel"><h2>Network & contract</h2>
            <div className="contract-row"><span>Network</span><code>{chain}</code><button className="icon-btn" type="button" onClick={()=>copy(chain)} title="Copy network"><Copy size={13}/>{copied?"Copied":""}</button></div>
            <div className="contract-row"><span>Pair</span><code>{data.pair_address||"—"}</code><button className="icon-btn" type="button" onClick={()=>copy(data.pair_address)} title="Copy pair address"><Copy size={13}/>{copied?"Copied":""}</button><a href={(explorers[chain]||"https://etherscan.io/address/")+data.pair_address} target="_blank" rel="noreferrer"><ExternalLink size={13}/></a></div>
            <div className="contract-row"><span>Token</span><code>{data.token0_address||"—"}</code><button className="icon-btn" type="button" onClick={()=>copy(data.token0_address)} title="Copy token address"><Copy size={13}/>{copied?"Copied":""}</button><a href={(explorers[chain]||"https://etherscan.io/address/")+data.token0_address} target="_blank" rel="noreferrer"><ExternalLink size={13}/></a></div>
            <div className="contract-row"><span>Quote</span><code>{data.token1_address||"—"}</code><button className="icon-btn" type="button" onClick={()=>copy(data.token1_address)} title="Copy quote address"><Copy size={13}/>{copied?"Copied":""}</button></div>
          </section>
          </div>
        </aside>
      </div>
    </>}
  </div></Shell>;
}
