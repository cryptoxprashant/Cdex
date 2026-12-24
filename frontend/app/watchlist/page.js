"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import Shell from "../shared/Shell";
import {TokenIcon,NetworkBadge} from "../shared/AssetIcons";
import {Star,Trash2,RefreshCw} from "lucide-react";
import {CDEX_API,useWalletSession,userApi} from "../shared/PersonalMarket";
const money=n=>n==null?"—":Number(n).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:Number(n)<1?8:2});
export default function Watchlist(){
 const {session,wallet}=useWalletSession();const [items,setItems]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState("");
 async function load(){if(!session){setItems([]);return}setLoading(true);setError("");try{setItems(await userApi("/api/user/watchlist",session))}catch(e){setError(e.message)}finally{setLoading(false)}}
 useEffect(()=>{load()},[session]);
 async function remove(id){try{await userApi("/api/user/watchlist/"+id,session,{method:"DELETE"});setItems(v=>v.filter(x=>x.id!==id))}catch(e){setError(e.message)}}
 return <Shell active="watchlist"><div className="page-wrap"><div className="eyebrow">PERSONAL WORKSPACE</div><div className="page-title-row"><div><h1>Watchlist</h1><p className="subtitle">Your saved markets, linked to your authenticated wallet.</p></div><button className="refresh-btn" onClick={load}><RefreshCw size={14}/> Refresh</button></div>
 {!session&&<div className="panel locked-panel"><Star size={26}/><h2>Connect your wallet</h2><p>Connect a wallet using the button in the top bar to load or save your personal Watchlist.</p></div>}
 {error&&<div className="notice warning">{error}</div>}
 {session&&<div className="panel market-panel"><div className="panel-heading"><div><h2>Saved Markets <span className="count-chip">{items.length}</span></h2><p>{wallet?wallet.slice(0,8)+"…"+wallet.slice(-6):"Wallet connected"}</p></div></div><div className="table-scroll"><table><thead><tr><th>PAIR</th><th>NETWORK</th><th>PRICE</th><th>24H CHANGE</th><th>LIQUIDITY</th><th/></tr></thead><tbody>{loading&&<tr><td colSpan="6">Loading your Watchlist…</td></tr>}{!loading&&items.map(p=><tr key={p.id}><td><Link className="pair-cell" href={`/coin/${p.chain}/${encodeURIComponent(p.pair_address)}`}><TokenIcon chain={p.chain} address={p.token0_address} pair={p} label={p.token0_symbol}/><span><b>{p.token0_symbol||"TOKEN"} <small>/ {p.token1_symbol||"—"}</small></b><small>{String(p.pair_address).slice(0,12)}…</small></span></Link></td><td><NetworkBadge chain={p.chain}/></td><td className="mono">{money(p.price_usd)}</td><td className={Number(p.price_change_24h)>=0?"positive":"negative"}>{p.price_change_24h==null?"—":Number(p.price_change_24h).toFixed(2)+"%"}</td><td className="mono">{money(p.liquidity_usd)}</td><td><button className="icon-btn" title="Remove from Watchlist" onClick={()=>remove(p.id)}><Trash2 size={15}/></button></td></tr>)}{!loading&&!items.length&&<tr><td colSpan="6" className="empty">Your Watchlist is empty. Add markets using the star button on Gainers or Losers.</td></tr>}</tbody></table></div></div>}</div></Shell>
}
