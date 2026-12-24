"use client";
import {useEffect,useMemo,useState} from "react";
import {MessageCircle,RefreshCw,ChevronLeft,ChevronRight} from "lucide-react";
import CommunityMembershipButton from "./CommunityMembershipButton";
import TokenCommunityChat from "./TokenCommunityChat";

const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");
const MEMBERSHIP_USD=process.env.NEXT_PUBLIC_CDEX_COMMUNITY_MEMBERSHIP_USD==="10"?"10":"200";

export default function GlobalCommunityDock({activeChain="",activeAddress=""}){
  const [pairs,setPairs]=useState([]);
  const [selected,setSelected]=useState("");
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [collapsed,setCollapsed]=useState(false);
  const [memberActive,setMemberActive]=useState(false);
  useEffect(()=>{const reset=()=>setMemberActive(false);window.addEventListener("cdex-wallet-disconnected",reset);return()=>window.removeEventListener("cdex-wallet-disconnected",reset);},[]);
  useEffect(()=>{
    let alive=true;
    fetch(API+"/api/pairs/all",{cache:"no-store"})
      .then(r=>{if(!r.ok)throw Error("Market list unavailable");return r.json()})
      .then(rows=>{
        if(!alive)return;
        const list=Array.isArray(rows)?rows.filter(p=>p.chain&&p.token0_address):[];
        setPairs(list);
        const match=list.find(p=>activeChain&&activeAddress&&p.chain===activeChain&&String(p.token0_address).toLowerCase()===String(activeAddress).toLowerCase());
        setSelected(match?(match.chain+":"+match.token0_address):(list[0]?list[0].chain+":"+list[0].token0_address:""));
      })
      .catch(e=>{if(alive)setError(e.message)})
      .finally(()=>{if(alive)setLoading(false)});
    return()=>{alive=false};
  },[activeChain,activeAddress]);
  const options=useMemo(()=>{
    const seen=new Set();
    return pairs.filter(p=>{const k=p.chain+":"+p.token0_address;if(seen.has(k))return false;seen.add(k);return true});
  },[pairs]);
  const current=options.find(p=>p.chain+":"+p.token0_address===selected);
  return <aside className={`community-dock ${collapsed?"is-collapsed":""}`} aria-label="Token community chat">
    <div className="community-dock-head"><div className="community-dock-title"><span className="eyebrow">CDEX COMMUNITY</span><h2><MessageCircle size={17}/> Token Chat</h2></div><div className="community-dock-actions"><span className="private-chip">PRIVATE</span><button type="button" className="community-dock-toggle" aria-label={collapsed?"Open Community Chat":"Hide Community Chat"} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<ChevronRight size={15}/>:<ChevronLeft size={15}/>}<span>{collapsed?"Open":"Hide"}</span></button></div></div>
    {!collapsed&&<>
    <p className="muted">Separate private rooms for each token. Active paid members only.</p>
    <label className="community-token-picker">SELECT TOKEN
      <select value={selected} onChange={e=>setSelected(e.target.value)} disabled={loading||!options.length}>
        {!options.length&&<option value="">{loading?"Loading tokens…":"No token rooms available"}</option>}
        {options.map(p=><option key={p.chain+":"+p.token0_address} value={p.chain+":"+p.token0_address}>{p.token0_symbol||"Token"} · {p.chain}</option>)}
      </select>
    </label>
    {error&&<div className="notice warning">{error}</div>}
    {current?<div key={selected} className="community-dock-room">
      <div className="community-room-title"><strong>{current.token0_symbol||"Token"} Room</strong><span>{current.chain}</span></div>
      {!memberActive&&<CommunityMembershipButton tokenChain={current.chain} tokenAddress={current.token0_address} onMembershipActive={()=>setMemberActive(true)}/>}
      <TokenCommunityChat key={selected} tokenChain={current.chain} tokenAddress={current.token0_address} tokenName={current.token0_symbol||"Token"} onAccessGranted={()=>setMemberActive(true)}/>
    </div>:<div className="community-dock-empty"><RefreshCw size={17}/><span>{loading?"Loading token rooms…":"Token rooms will appear when market pairs are available."}</span></div>}
    <p className="community-dock-foot">{MEMBERSHIP_USD} USDT / 30 days · Membership checked by the backend for every room request.</p>
    </>}
  </aside>;
}
