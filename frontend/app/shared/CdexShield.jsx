"use client";
import {useEffect,useMemo,useState} from "react";

const labels={
  honeypot:"Honeypot detected",cannot_buy:"Buying restricted",cannot_sell_all:"Cannot sell full balance",
  mintable:"Owner can mint tokens",proxy:"Upgradeable proxy",hidden_owner:"Hidden owner mechanism",
  ownership_reclaimable:"Ownership may be reclaimed",owner_can_change_balances:"Owner can alter holder balances",
  blacklist_function:"Blacklist capability",transfer_pausable:"Transfers can be paused",
  slippage_modifiable:"Buy/sell tax can be changed",selfdestruct:"Self-destruct capability",
  freeze_authority:"Freeze authority active",close_authority:"Close authority active",
  mutable_metadata:"Metadata can be changed",transfer_fee:"Transfer fee enabled",
  transfer_hook:"Transfer hook enabled",non_transferable:"Non-transferable token",
  default_frozen:"Default account state",upgradeable:"Upgrade capability active"
};
const enabled=v=>v==="1"||v===1||v===true;
const disabled=v=>v==="0"||v===0||v===false;
const known=v=>v!==null&&v!==undefined&&v!=="";
const chainChecks={
  solana:["mintable","freeze_authority","close_authority","mutable_metadata","transfer_fee","transfer_hook","non_transferable","default_frozen"],
  sui:["mintable","upgradeable","mutable_metadata","blacklist_function"],
  ethereum:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  bsc:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  base:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  polygon:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  arbitrum:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  avalanche:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  optimism:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  fantom:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  sonic:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  robinhood:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  zksync:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  linea:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  scroll:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  mantle:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  berachain:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"],
  tron:["open_source","honeypot","cannot_buy","cannot_sell_all","buy_tax","sell_tax","mintable","proxy","hidden_owner","ownership_reclaimable","owner_can_change_balances","blacklist_function","transfer_pausable","slippage_modifiable","selfdestruct"]
};
const checkKeysFor=chain=>chainChecks[String(chain||"").toLowerCase()]||[];
const percent=v=>{if(!known(v))return null;const n=Number(v);if(!Number.isFinite(n)||n<0)return null;return n<=1?n*100:n;};
const showPercent=v=>{const n=percent(v);return n===null?"Unavailable":n.toFixed(2)+"%";};

export default function CdexShield({apiBase,chain,address,liquidity,volume,buys,sells,checkedAt}){
  const [report,setReport]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError("");setReport(null);
    fetch(apiBase+"/api/security/"+encodeURIComponent(chain)+"/"+encodeURIComponent(address),{cache:"no-store"})
      .then(async r=>{const body=await r.json().catch(()=>({}));if(!r.ok)throw new Error(body.error||"Security report unavailable");return body;})
      .then(v=>{if(active)setReport(v);})
      .catch(e=>{if(active)setError(e.message);})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[apiBase,chain,address]);

  const analysis=useMemo(()=>{
    if(!report)return null;
    const c=report.checks||{},findings=[];
    const add=(key,severity)=>{if(enabled(c[key]))findings.push({key,label:labels[key],severity});};
    add("honeypot","critical");add("cannot_buy","critical");add("cannot_sell_all","high");
    add("hidden_owner","high");add("ownership_reclaimable","high");add("owner_can_change_balances","high");add("selfdestruct","high");
    add("mintable","medium");add("proxy","medium");add("blacklist_function","medium");add("transfer_pausable","medium");add("slippage_modifiable","medium");
    for(const key of ["buy_tax","sell_tax"]){
      if(!known(c[key]))continue;
      const n=Number(c[key]);
      if(Number.isFinite(n)&&n>=0.10)findings.push({key,label:(key==="buy_tax"?"High buy tax":"High sell tax")+" ("+(n*100).toFixed(2)+"%)",severity:"high"});
      else if(Number.isFinite(n)&&n>0.05)findings.push({key,label:(key==="buy_tax"?"Buy tax":"Sell tax")+" ("+(n*100).toFixed(2)+"%)",severity:"medium"});
    }
    const checkKeys=checkKeysFor(chain);
    const unknown=checkKeys.filter(k=>!known(c[k]));
    const sourceUnverified=disabled(c.open_source);
    const critical=findings.some(x=>x.severity==="critical"),high=findings.some(x=>x.severity==="high");
    let status,tone;
    if(critical){status="Critical risk";tone="danger";}
    else if(high){status="High risk";tone="danger";}
    else if(findings.length){status="Risk indicators found";tone="warning";}
    else if(sourceUnverified){status="Unverified contract · caution";tone="warning";}
    else if(unknown.length){status="Partially verified";tone="warning";}
    else{status="No listed flags detected";tone="success";}
    const holders=Array.isArray(report.holders)?report.holders:[];
    const topFive=holders.slice(0,5).map(h=>percent(h.percent)).filter(v=>v!==null);
    const topFiveShare=topFive.length?topFive.reduce((a,b)=>a+b,0):null;
    const lpHolders=Array.isArray(report.lp_holders)?report.lp_holders:[];
    const lockedLp=lpHolders.filter(h=>enabled(h.is_locked));
    const unlockedLp=lpHolders.filter(h=>disabled(h.is_locked));
    const lockedLpShare=lockedLp.map(h=>percent(h.percent)).filter(v=>v!==null);
    const lockedShare=lockedLpShare.length?lockedLpShare.reduce((a,b)=>a+b,0):null;
    const dex=Array.isArray(report.dex)?report.dex:[];
    const sellability=enabled(c.honeypot)||enabled(c.cannot_buy)||enabled(c.cannot_sell_all)
      ? "Provider flagged a buy/sell restriction"
      : disabled(c.honeypot)&&disabled(c.cannot_buy)&&disabled(c.cannot_sell_all)
        ? "No restriction flagged by provider"
        : "Sellability checks incomplete";
    return {findings,unknown,sourceUnverified,status,tone,topFiveShare,holders,lpHolders,lockedLp,unlockedLp,lockedShare,dex,sellability};
  },[report]);

  const value=key=>{
    const v=report?.checks?.[key];
    if(!known(v))return "Unavailable";
    if(key.endsWith("_tax")){const n=Number(v);return Number.isFinite(n)?(n*100).toFixed(2)+"%":"Unavailable";}
    return enabled(v)?"Yes":disabled(v)?"No":String(v);
  };
  const flagColor=severity=>severity==="critical"||severity==="high"?"#ff8b83": "#e8bd70";

  return <section className="coin-audit-panel" aria-label="CDEX Shield automated token risk checks">
    <h2>CDEX Shield · Automated Risk Checks</h2>
    {loading?<p className="coin-data-note">Checking contract security with GoPlus…</p>:error?<><div className="coin-audit-status"><strong>Security report unavailable</strong></div><p className="coin-data-note">{error}. CDEX will not treat missing data as a clean result.</p></>:report&&analysis&&<>
      <div className="coin-audit-status"><strong>{analysis.status}</strong><span className="live-data-chip">{analysis.findings.length} confirmed flag{analysis.findings.length===1?"":"s"}</span></div>
      <p className="coin-data-note">Network: {String(report.chain||chain).toUpperCase()} · Provider: {report.provider} · Checked {report.checked_at?new Date(report.checked_at).toLocaleString():"time unavailable"}</p>
      {analysis.findings.length>0?<ul style={{margin:"8px 0 12px",paddingLeft:18}}>{analysis.findings.map((f,i)=><li key={f.key+"-"+i} style={{margin:"5px 0",color:flagColor(f.severity)}}>{f.label}</li>)}</ul>:<p className="coin-data-note">No confirmed risk flags were returned by the checks completed. This does not guarantee the token is safe.</p>}
      {analysis.sourceUnverified&&<p className="coin-data-note">Caution: the provider reports that verified source code is unavailable. This alone does not prove malicious behavior, but it limits independent review.</p>}
      <div className="coin-detail-facts">
        <div><span>Honeypot</span><strong>{value("honeypot")}</strong></div>
        <div><span>Source verified</span><strong>{value("open_source")}</strong></div>
        <div><span>Mintable</span><strong>{value("mintable")}</strong></div>
        <div><span>Upgradeable proxy</span><strong>{value("proxy")}</strong></div>
        <div><span>Buy tax</span><strong>{value("buy_tax")}</strong></div>
        <div><span>Sell tax</span><strong>{value("sell_tax")}</strong></div>
        <div><span>Blacklist function</span><strong>{value("blacklist_function")}</strong></div>
        <div><span>Transfers pausable</span><strong>{value("transfer_pausable")}</strong></div>
        <div><span>Holder count</span><strong>{report.holder_count??"Unavailable"}</strong></div>
        <div><span>LP holder count</span><strong>{report.lp_holder_count??"Unavailable"}</strong></div>
        {["freeze_authority","close_authority","mutable_metadata","transfer_fee","transfer_hook","non_transferable","default_frozen","upgradeable"].filter(k=>known(report.checks?.[k])).map(k=><div key={k}><span>{labels[k]}</span><strong>{value(k)}</strong></div>)}
      </div>
      <div className="coin-data-note">
        <strong>Sellability screen · provider-reported</strong>
        <p>{analysis.sellability}. This uses GoPlus honeypot and buy/sell restriction flags; it is not a simulated swap or a guarantee that a real sale will execute.</p>
      </div>
      <div className="coin-data-note">
        <strong>Liquidity pool &amp; lock analysis · provider-reported</strong>
        {analysis.dex.length>0?analysis.dex.map((pool,i)=><div key={pool.pair||i} style={{marginTop:6}}>
          <div>{pool.name||"DEX pool"} · {pool.liquidity_type||"pool type unavailable"}</div>
          <div>Pool: <code>{pool.pair?String(pool.pair).slice(0,9)+"…"+String(pool.pair).slice(-7):"Unavailable"}</code> · Reported liquidity: {known(pool.liquidity)?"$"+Number(pool.liquidity).toLocaleString("en-US"):"Unavailable"}</div>
        </div>):<p>No DEX pool details were returned by the security provider.</p>}
        {analysis.lpHolders.length>0?<>
          <p>LP holders returned: {analysis.lpHolders.length}. Flagged locked: {analysis.lockedLp.length}; flagged unlocked: {analysis.unlockedLp.length}.</p>
          <p>Combined share of reported locked LP holders: {analysis.lockedShare===null?"Unavailable":analysis.lockedShare.toFixed(2)+"%"} of the LP supply represented by these returned holders.</p>
          {analysis.lpHolders.slice(0,5).map((h,i)=><div key={h.address||i} style={{marginTop:5}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8}}><code>{h.address?String(h.address).slice(0,8)+"…"+String(h.address).slice(-6):"LP holder "+(i+1)}</code><span>{enabled(h.is_locked)?"Locked":disabled(h.is_locked)?"Not locked":"Lock status unavailable"} · {showPercent(h.percent)}</span></div>
            {h.tag?<div>{h.tag}</div>:null}
            {Array.isArray(h.locked_detail)&&h.locked_detail.map((d,j)=><div key={j}>Unlock: {d.end_time?new Date(Number(d.end_time)*1000).toLocaleString():"date unavailable"}</div>)}
          </div>)}
          <p>These are only the LP holders returned by the provider; this is not proof that all pool liquidity is locked. Concentrated-liquidity NFT positions may require separate verification.</p>
        </>:<p>LP holder or lock details were not returned. Liquidity lock status is unverified, not unlocked.</p>}
      </div>
      <div className="coin-data-note">
        <strong>Holder concentration · provider-reported</strong>
        {analysis.holders.length>0?<>
          <p>Top {Math.min(5,analysis.holders.length)} reported holders: {analysis.topFiveShare===null?"share unavailable":analysis.topFiveShare.toFixed(2)+"% combined"}.</p>
          {analysis.holders.slice(0,5).map((h,i)=><div key={h.address||i} style={{marginTop:5}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8}}><code>{h.address?String(h.address).slice(0,8)+"…"+String(h.address).slice(-6):"Holder "+(i+1)}</code><span>{showPercent(h.percent)}</span></div>
            {h.tag?<div>{h.tag}</div>:null}
            {enabled(h.is_contract)?<div>Contract wallet</div>:null}
            {enabled(h.is_locked)?<div>Provider marks this holder as locked</div>:null}
          </div>)}
          <p>These are the largest holders returned by the provider, not necessarily beneficial owners. LP, burn, exchange and bridge wallets may affect interpretation.</p>
        </>:<p>No holder breakdown was returned. Concentration is unverified, not zero.</p>}
      </div>
      {analysis.unknown.length>0&&<p className="coin-data-note">Unverified checks ({analysis.unknown.length}): {analysis.unknown.map(k=>k.replaceAll("_"," ")).join(", ")}. Missing data is not counted as a clean result.</p>}
      <p className="coin-data-note">Market context: liquidity {liquidity==null?"unavailable":"$"+Number(liquidity).toLocaleString("en-US")} · 24H volume {volume==null?"unavailable":"$"+Number(volume).toLocaleString("en-US")} · buys/sells {buys==null&&sells==null?"unavailable":Number(buys||0)+" / "+Number(sells||0)}. Last market update: {checkedAt?new Date(checkedAt).toLocaleString():"unavailable"}.</p>
      <p className="coin-data-note">Automated screening is informational, not a full audit or guarantee. Checks vary by network and provider endpoint; unavailable fields are not treated as clean. Provider-reported LP lock details are displayed when available. Independent on-chain locker verification, a live DEX sell simulation and related-wallet clustering are not included yet.</p>
    </>}
  </section>;
}
