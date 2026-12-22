"use client";
import {useEffect,useMemo,useState} from "react";

const labels={
  honeypot:"Honeypot detected",cannot_buy:"Buying restricted",cannot_sell_all:"Cannot sell full balance",
  open_source:"Contract source not verified",mintable:"Owner can mint tokens",proxy:"Upgradeable proxy",
  hidden_owner:"Hidden owner mechanism",ownership_reclaimable:"Ownership may be reclaimed",
  owner_can_change_balances:"Owner can alter holder balances",blacklist_function:"Blacklist capability",
  transfer_pausable:"Transfers can be paused",slippage_modifiable:"Buy/sell tax can be changed",
  selfdestruct:"Self-destruct capability"
};
const enabled=v=>v==="1"||v===1||v===true;
const disabled=v=>v==="0"||v===0||v===false;
const pct=v=>{if(v===null||v===undefined||v==="")return "Unavailable";const n=Number(v);return Number.isFinite(n)?(n*100).toFixed(2)+"%":"Unavailable";};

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

  const findings=useMemo(()=>{
    if(!report)return [];
    const c=report.checks||{},out=[];
    const add=(key,severity)=>{if(enabled(c[key]))out.push({key,label:labels[key]||key,severity});};
    add("honeypot","critical");add("cannot_buy","critical");add("cannot_sell_all","high");
    add("hidden_owner","high");add("ownership_reclaimable","high");add("owner_can_change_balances","high");add("selfdestruct","high");
    if(disabled(c.open_source))out.push({key:"open_source",label:labels.open_source,severity:"high"});add("mintable","medium");add("proxy","medium");add("blacklist_function","medium");add("transfer_pausable","medium");add("slippage_modifiable","medium");
    for(const key of ["buy_tax","sell_tax"]){const n=Number(c[key]);if(c[key]!==null&&c[key]!==""&&Number.isFinite(n)&&n>=0.10)out.push({key,label:(key==="buy_tax"?"High buy tax":"High sell tax")+" ("+(n*100).toFixed(2)+"%)",severity:"high"});else if(c[key]!==null&&c[key]!==""&&Number.isFinite(n)&&n>0.05)out.push({key,label:(key==="buy_tax"?"Buy tax":"Sell tax")+" ("+(n*100).toFixed(2)+"%)",severity:"medium"});}
    return out;
  },[report]);
  const unknown=report?Object.keys(labels).filter(k=>report.checks?.[k]===null||report.checks?.[k]===undefined):[];
  const critical=findings.some(x=>x.severity==="critical"),high=findings.some(x=>x.severity==="high");
  const status=critical?["Critical risk","danger"]:high?["High risk","danger"]:findings.length?["Risk indicators found","warning"]:unknown.length?["Partially verified","warning"]:["No listed flags detected","success"];
  const value=(key)=>{const v=report?.checks?.[key];if(v===null||v===undefined||v==="")return "Unavailable";if(key.endsWith("_tax")){const n=Number(v);return Number.isFinite(n)?(n*100).toFixed(2)+"%":"Unavailable";}return enabled(v)?"Yes":disabled(v)?"No":String(v);};
  return <section className="coin-audit-panel" aria-label="CDEX Shield automated token risk checks">
    <h2>CDEX Shield · Automated Risk Checks</h2>
    {loading?<p className="coin-data-note">Checking contract security with GoPlus…</p>:error?<><div className="coin-audit-status"><strong>Security report unavailable</strong></div><p className="coin-data-note">{error}. CDEX will not treat missing data as a clean result.</p></>:report&&<>
      <div className="coin-audit-status"><strong>{status[0]}</strong><span className="live-data-chip">{findings.length} flag{findings.length===1?"":"s"}</span></div>
      <p className="coin-data-note">Provider: {report.provider} · Checked {new Date(report.checked_at).toLocaleString()}</p>
      {findings.length>0?<ul style={{margin:"8px 0 12px",paddingLeft:18}}>{findings.map(f=><li key={f.key} style={{margin:"5px 0",color:f.severity==="critical"||f.severity==="high"?"#ff8b83":f.severity==="medium"?"#e8bd70":"#b9c7d8"}}>{f.label}</li>)}</ul>:<p className="coin-data-note">No listed risk flags were returned. This is not a guarantee that the token is safe.</p>}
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
      {report.holders?.length>0&&<div className="coin-data-note"><strong>Largest reported holders</strong>{report.holders.slice(0,5).map((h,i)=><div key={h.address||i} style={{display:"flex",justifyContent:"space-between",gap:8,marginTop:4}}><code>{h.address?String(h.address).slice(0,8)+"…"+String(h.address).slice(-6):"Holder "+(i+1)}</code><span>{pct(h.percent)}</span></div>)}</div>}
      {unknown.length>0&&<p className="coin-data-note">Some checks were not returned by the provider ({unknown.map(k=>labels[k]).join(", ")}). Missing checks remain unverified.</p>}
      <p className="coin-data-note">Market context: liquidity {liquidity==null?"unavailable":"$"+Number(liquidity).toLocaleString("en-US")} · 24H volume {volume==null?"unavailable":"$"+Number(volume).toLocaleString("en-US")} · buys/sells {buys==null&&sells==null?"unavailable":Number(buys||0)+" / "+Number(sells||0)}. Last market update: {checkedAt?new Date(checkedAt).toLocaleString():"unavailable"}.</p>
      <p className="coin-data-note">Risk screening is automated and informational, not an audit or guarantee. LP lock status, sell simulation, and related-wallet clustering are not certified by this report.</p>
    </>}
  </section>;
}
