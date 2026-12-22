"use client";
import {useEffect,useMemo,useState} from "react";

const labels={
  honeypot:"Honeypot detected",cannot_buy:"Buying restricted",cannot_sell_all:"Cannot sell full balance",
  mintable:"Owner can mint tokens",proxy:"Upgradeable proxy",hidden_owner:"Hidden owner mechanism",
  ownership_reclaimable:"Ownership may be reclaimed",owner_can_change_balances:"Owner can alter holder balances",
  blacklist_function:"Blacklist capability",transfer_pausable:"Transfers can be paused",
  slippage_modifiable:"Buy/sell tax can be changed",selfdestruct:"Self-destruct capability"
};
const enabled=v=>v==="1"||v===1||v===true;
const disabled=v=>v==="0"||v===0||v===false;
const known=v=>v!==null&&v!==undefined&&v!=="";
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
    const checkKeys=[...Object.keys(labels),"buy_tax","sell_tax"];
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
    return {findings,unknown,sourceUnverified,status,tone,topFiveShare,holders};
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
      <p className="coin-data-note">Provider: {report.provider} · Checked {report.checked_at?new Date(report.checked_at).toLocaleString():"time unavailable"}</p>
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
      </div>
      <div className="coin-data-note">
        <strong>Holder concentration · provider-reported</strong>
        {analysis.holders.length>0?<>
          <p>Top {Math.min(5,analysis.holders.length)} reported holders: {analysis.topFiveShare===null?"share unavailable":analysis.topFiveShare.toFixed(2)+"% combined"}.</p>
          {analysis.holders.slice(0,5).map((h,i)=><div key={h.address||i} style={{display:"flex",justifyContent:"space-between",gap:8,marginTop:4}}><code>{h.address?String(h.address).slice(0,8)+"…"+String(h.address).slice(-6):"Holder "+(i+1)}</code><span>{showPercent(h.percent)}</span></div>)}
          <p>These are the largest holders returned by the provider, not necessarily beneficial owners. LP, burn, exchange and bridge wallets may affect interpretation.</p>
        </>:<p>No holder breakdown was returned. Concentration is unverified, not zero.</p>}
      </div>
      {analysis.unknown.length>0&&<p className="coin-data-note">Unverified checks ({analysis.unknown.length}): {analysis.unknown.map(k=>k.replaceAll("_"," ")).join(", ")}. Missing data is not counted as a clean result.</p>}
      <p className="coin-data-note">Market context: liquidity {liquidity==null?"unavailable":"$"+Number(liquidity).toLocaleString("en-US")} · 24H volume {volume==null?"unavailable":"$"+Number(volume).toLocaleString("en-US")} · buys/sells {buys==null&&sells==null?"unavailable":Number(buys||0)+" / "+Number(sells||0)}. Last market update: {checkedAt?new Date(checkedAt).toLocaleString():"unavailable"}.</p>
      <p className="coin-data-note">Automated screening is informational, not a full audit or guarantee. LP lock verification, independent sell simulation and related-wallet clustering are not included yet.</p>
    </>}
  </section>;
}
