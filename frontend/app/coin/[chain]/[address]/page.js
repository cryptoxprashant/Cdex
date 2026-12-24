"use client";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
import Shell from "../../../shared/Shell";
import PremiumTokenProfile from "../../../shared/PremiumTokenProfile";
import TokenBoosterBadge from "../../../shared/TokenBoosterBadge";
import MarketChart from "../../../shared/MarketChart";
import TransactionHistory from "../../../shared/TransactionHistory";
import CdexShield from "../../../shared/CdexShield";
import {Copy,ExternalLink,ChevronDown} from "lucide-react";

const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");
const explorers={ethereum:"https://etherscan.io/address/",bsc:"https://bscscan.com/address/",solana:"https://solscan.io/account/",base:"https://basescan.org/address/",polygon:"https://polygonscan.com/address/",arbitrum:"https://arbiscan.io/address/",avalanche:"https://snowtrace.io/address/",optimism:"https://optimistic.etherscan.io/address/",fantom:"https://sonicscan.org/address/",tron:"https://tronscan.org/#/address/"};
const fmt=n=>n==null?"—":Number(n).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:8});
const pairAge=value=>{if(!value)return "—";const ms=Date.now()-new Date(value).getTime();if(!Number.isFinite(ms)||ms<0)return "—";const days=Math.floor(ms/86400000);if(days<1)return Math.max(1,Math.floor(ms/3600000))+"h";const years=Math.floor(days/365),months=Math.floor((days%365)/30),rest=days%30;return years?`${years}y ${months}mo`:months?`${months}mo ${rest}d`:`${days}d`;};

export default function Coin(){
  const {chain,address}=useParams();
  return <CoinPage key={chain+":"+address} chain={chain} address={address}/>;
}

function CoinPage({chain,address}){
  const [data,setData]=useState(null),[err,setErr]=useState(""),[copied,setCopied]=useState(false),[featured,setFeatured]=useState([]),[featuredOpen,setFeaturedOpen]=useState(false);
  useEffect(()=>{
    fetch(API+"/api/promotions/featured-tokens",{cache:"no-store"}).then(r=>r.ok?r.json():[]).then(rows=>setFeatured(Array.isArray(rows)?rows:[])).catch(()=>setFeatured([]));
  },[]);
  useEffect(()=>{
    if(!chain||!address)return;
    const controller=new AbortController();let live=true;
    setData(null);setErr("");
    fetch(API+"/api/pairs/"+encodeURIComponent(chain)+"/"+encodeURIComponent(address),{cache:"no-store",signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error("Pair not found or API unavailable");return r.json()})
      .then(value=>{if(live&&!controller.signal.aborted)setData(value);})
      .catch(e=>{if(live&&!controller.signal.aborted)setErr(e.message);});
    return()=>{live=false;controller.abort();};
  },[chain,address]);
  // Keep the selected base-token USD quote aligned with the shared backend
  // price service. Pair-specific liquidity remains sourced from pair data.
  useEffect(()=>{
    const tokenAddress=data?.token0_address;
    if(!chain||!tokenAddress)return;
    let live=true,controller=null;
    const refresh=async()=>{
      if(!live||document.visibilityState==="hidden")return;
      controller?.abort();
      const next=new AbortController();controller=next;
      try{
        const response=await fetch(API+"/api/market/price/"+encodeURIComponent(chain)+"/"+encodeURIComponent(tokenAddress),{cache:"no-store",signal:next.signal});
        if(!response.ok)return;
        const quote=await response.json();
        if(!live||next.signal.aborted||!Number.isFinite(Number(quote.price_usd)))return;
        setData(current=>current?{
          ...current,
          price_usd:Number(quote.price_usd),
          ...(quote.volume_24h_usd!=null?{volume_24h_usd:Number(quote.volume_24h_usd)}:{}),
          ...(quote.price_change_24h!=null?{price_change_24h:Number(quote.price_change_24h)}:{}),
          ...(quote.market_cap_usd!=null?{market_cap_usd:Number(quote.market_cap_usd)}:{}),
          market_price_fetched_at:quote.fetched_at||null,
          market_price_stale:Boolean(quote.stale)
        }:current);
      }catch(error){if(error.name!=="AbortError")console.warn("CDEX shared market price refresh failed",error.message)}
    };
    refresh();
    const timer=setInterval(refresh,30000);
    const onVisibility=()=>{if(document.visibilityState==="visible")refresh()};
    document.addEventListener("visibilitychange",onVisibility);
    return()=>{live=false;clearInterval(timer);document.removeEventListener("visibilitychange",onVisibility);controller?.abort()};
  },[chain,data?.token0_address]);
  const copy=async(value)=>{if(!value)return;await navigator.clipboard.writeText(String(value));setCopied(true);setTimeout(()=>setCopied(false),1500);};
  return <Shell chatChain={chain} chatAddress={data?.token0_address||address} hidePromotion><div className="page-wrap coin-page coin-detail-page">
    <div className="eyebrow">CDEX / COIN DETAILS</div>
    <section aria-label="Featured tokens" className="coin-featured-strip">
      <div style={{display:"flex",alignItems:"center",gap:7,flex:"0 0 auto",fontSize:9,fontWeight:700,letterSpacing:".06em",color:"#8fa4b9"}}>
        <span style={{width:6,height:6,borderRadius:99,background:"#31c99a"}}/> FEATURED
      </div>
      <div style={{display:"flex",alignItems:"center",gap:18,flex:"1 1 auto",minWidth:0,overflow:"hidden",whiteSpace:"nowrap",fontSize:10}}>
        {(featured.length?featured.slice(0,5):[{chain:"solana",token_name:"Sample Project",sample:true},{chain:"ethereum",token_name:"Example Token",sample:true},{chain:"bsc",token_name:"Demo Coin",sample:true}]).map((item,index)=><span key={(item.chain||"sample")+":"+(item.token_address||index)} style={{display:"inline-flex",alignItems:"center",gap:6,color:"#d5deea",flex:"0 0 auto"}}>
          <b style={{fontWeight:650}}>{item.token_name||item.project_name||"Featured token"}</b><span style={{fontSize:8,color:item.sample?"#d5a85b":"#55d6aa"}}>{item.sample?"SAMPLE":(item.chain||"").toUpperCase()}</span>
        </span>)}
      </div>
      <button type="button" className="outline-btn" onClick={()=>setFeaturedOpen(true)} aria-label="Show more featured tokens" title="Show more featured tokens" style={{flex:"0 0 auto",padding:"3px 7px",display:"inline-flex",alignItems:"center",gap:4,fontSize:9}}>
        More <ChevronDown size={13}/>
      </button>
    </section>
    {featuredOpen&&<div role="dialog" aria-modal="true" aria-label="Featured paid tokens" onClick={()=>setFeaturedOpen(false)} style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(0,0,0,.72)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
      <div onClick={e=>e.stopPropagation()} style={{width:"min(480px,96vw)",maxHeight:"82vh",background:"#171a22",border:"1px solid #39404d",borderRadius:10,boxShadow:"0 20px 70px rgba(0,0,0,.6)",display:"flex",flexDirection:"column",overflow:"hidden"}}>
        <div style={{padding:"12px 14px",display:"flex",alignItems:"center",justifyContent:"space-between",borderBottom:"1px solid #343a46"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}><span style={{color:"#f28b45"}}>◆</span><strong style={{fontSize:13}}>Featured on THE CDEX</strong><span className="tier-label">PAID & VERIFIED</span></div>
          <button className="outline-btn" type="button" onClick={()=>setFeaturedOpen(false)} aria-label="Close featured tokens" style={{padding:"3px 8px"}}>×</button>
        </div>
        <div style={{padding:"7px 12px",overflowY:"auto"}}>
          {(featured.length?featured:[{chain:"solana",token_address:"",project_name:"Sample Project",token_name:"Sample Project",sample:true},{chain:"ethereum",token_address:"",project_name:"Example Token",token_name:"Example Token",sample:true},{chain:"bsc",token_address:"",project_name:"Demo Coin",token_name:"Demo Coin",sample:true}]).map((item,index)=>{
            const label=item.token_name||item.project_name||"Featured token";
            const row=<div key={item.chain+":"+item.token_address+":"+index} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"10px 8px",borderBottom:"1px solid #2b303a",fontSize:12}}>
              <div style={{display:"flex",alignItems:"center",gap:9,minWidth:0}}><span style={{width:26,height:26,flex:"0 0 26px",borderRadius:99,background:"#263345",display:"grid",placeItems:"center",fontSize:10,fontWeight:700}}>{label.slice(0,2).toUpperCase()}</span><div style={{minWidth:0}}><strong style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{label}</strong><span style={{fontSize:10,color:"#9aa6b7"}}>{item.chain?.toUpperCase()} · {item.sample?"SAMPLE PREVIEW":"Admin approved listing"}</span></div></div>
              <span style={{fontSize:10,color:item.sample?"#d5a85b":"#55d6aa",whiteSpace:"nowrap"}}>{item.sample?"SAMPLE":"VERIFIED"} {!item.sample&&<ExternalLink size={11}/>}</span>
            </div>;
            return item.sample?<div key={item.chain+":"+index}>{row}</div>:<a key={item.chain+":"+item.token_address} href={"/coin/"+encodeURIComponent(item.chain)+"/"+encodeURIComponent(item.token_address)} style={{display:"block",color:"inherit",textDecoration:"none"}}>{row}</a>;
          })}
        </div>
        <div style={{padding:"9px 14px",borderTop:"1px solid #343a46",fontSize:10,color:"#9aa6b7"}}>Only paid listings approved by CDEX admins appear as verified.</div>
      </div>
    </div>}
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
      <section className="panel transaction-panel coin-full-transactions coin-transactions-wide">
        <div className="coin-column-heading"><div><span className="eyebrow">ON-CHAIN ACTIVITY</span><h2 className="coin-side-title">Transactions</h2></div><span className="live-data-chip">SWAPS</span></div>
        <TransactionHistory apiBase={API} chain={chain} address={data.pair_address}/>
      </section>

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
            <div className="market-stat"><span>24H CHANGE</span><strong className={Number(data.price_change_24h)>=0?"positive":"negative"}>{data.price_change_24h==null?"—":Number(data.price_change_24h).toFixed(2)+"%"}</strong></div>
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
