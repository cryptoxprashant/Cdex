"use client";
import Shell from "../shared/Shell";
import {useState} from "react";
import {ArrowUpRight,ShieldCheck,UploadCloud,Megaphone,Clock3,Image as ImageIcon} from "lucide-react";
const networks=["Ethereum","BNB Chain","Solana","Base","Polygon","Arbitrum","Avalanche","Optimism","Sonic","Tron","Robinhood Chain","Sui","TON","Aptos","Sei","zkSync Era","Linea","Scroll","Mantle","Berachain"];
const bannerPlans=[{name:"24 hours",price:99,days:1},{name:"3 days",price:199,days:3}];
const boosts=[{name:"24 hours",price:20},{name:"3 days",price:50},{name:"7 days",price:100},{name:"30 days",price:250}];
export default function Advertising(){
 const [kind,setKind]=useState("scrolling");
 const [bannerPlan,setBannerPlan]=useState("1");
 const [boostPlan,setBoostPlan]=useState("24 hours");
 const [artwork,setArtwork]=useState("");
 const [submitted,setSubmitted]=useState(false);
 const [fileName,setFileName]=useState("");
 const selectedBanner=bannerPlans[Number(bannerPlan)];
 const selectedBoost=boosts.find(x=>x.name===boostPlan);
 function submit(e){e.preventDefault();setSubmitted(true);}
 return <Shell active="advertising"><div className="page-wrap">
  <div className="eyebrow">PROJECT SERVICES / ADVERTISING</div><h1>Advertise on THE CDEX</h1>
  <p className="subtitle">Promote your project to users discovering on-chain markets across our 20-network target ecosystem.</p>
  <div className="ad-banner"><div><span className="ad-tag">THE CDEX PROMOTIONS</span><h2>Put your project in front of active market explorers.</h2><p>Choose a scrolling banner, lifetime token placement or Token Booster. All paid placements are clearly identified.</p><a href="#order" className="wallet-btn">Create advertising order <ArrowUpRight size={15}/></a></div><div className="ad-art"><div className="ad-orbit one"/><div className="ad-orbit two"/><span>CDEX</span></div></div>
  <div className="pricing-grid">
   <div className="panel price-card"><span className="tier-label">SCROLLING BANNER</span><strong>99<small> USDT</small></strong><p>24-hour banner placement</p><ul><li><Clock3 size={15}/>One day</li><li><ImageIcon size={15}/>Banner artwork and destination link</li></ul></div>
   <div className="panel price-card"><span className="tier-label">SCROLLING BANNER</span><strong>199<small> USDT</small></strong><p>Three-day banner placement</p><ul><li><Clock3 size={15}/>Three days</li><li><ImageIcon size={15}/>Banner artwork and destination link</li></ul></div>
   <div className="panel price-card"><span className="tier-label">LIFETIME TOKEN AD</span><strong>299<small> USDT</small></strong><p>Per token, one-time payment</p><ul><li><ShieldCheck size={15}/>Approved project profile</li><li><Clock3 size={15}/>Displayed until token is dissolved or removed under CDEX rules</li></ul></div>
  </div>
  <section className="panel" style={{marginTop:14}}><h2>Token Booster</h2><p className="muted">Paid featured visibility, visibly labelled BOOSTED. Boosts do not change organic market rankings, prices or trading volume.</p><div className="boost-grid">{boosts.map(x=><button type="button" key={x.name} className={boostPlan===x.name?"boost-option selected":"boost-option"} onClick={()=>{setBoostPlan(x.name);setKind("booster")}}><b>{x.price} USDT</b><span>{x.name}</span></button>)}</div></section>
  <section className="panel form-panel" id="order"><h2>Advertising order form</h2><p className="muted">Submit the project details, artwork and official links for review. Payment checkout and file submission require backend activation; this preview does not collect or process payment.</p>
   <form onSubmit={submit}>
    <div className="form-grid">
     <label>Advertising product<select value={kind} onChange={e=>setKind(e.target.value)}><option value="scrolling">Scrolling banner advertising</option><option value="lifetime">Lifetime token advertising</option><option value="booster">Token Booster</option></select></label>
     {kind==="scrolling"?<label>Banner duration<select value={bannerPlan} onChange={e=>setBannerPlan(e.target.value)}><option value="0">24 hours — 99 USDT</option><option value="1">3 days — 199 USDT</option></select></label>:kind==="booster"?<label>Booster duration<select value={boostPlan} onChange={e=>setBoostPlan(e.target.value)}>{boosts.map(x=><option key={x.name} value={x.name}>{x.name} — {x.price} USDT</option>)}</select></label>:<label>Lifetime token placement<strong className="form-price">299 USDT per token</strong></label>}
     <label>Project / token name<input required placeholder="Project or token name"/></label>
     <label>Blockchain network<select required defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
     <label>Token contract address<input placeholder="Token contract address"/></label>
     <label>Contact email<input type="email" required placeholder="you@project.com"/></label>
     <label>Website URL<input type="url" placeholder="https://project.com"/></label>
     <label>Destination URL<input type="url" placeholder="https:// — where the banner should link"/></label>
     <label>X / Twitter URL<input type="url" placeholder="https://x.com/..."/></label>
     <label>Telegram URL<input type="url" placeholder="https://t.me/..."/></label>
     <label>Discord URL<input type="url" placeholder="https://discord.gg/..."/></label>
     <label>Other social links<input placeholder="YouTube, Medium, GitHub, Instagram…"/></label>
    </div>
    <label>Advertising message / banner text<input required placeholder="Write the message you want displayed"/></label>
    <label>Project description<textarea rows="4" placeholder="Describe your project and the information users should know"/></label>
    <label className="upload-control"><span>Upload banner image / project artwork</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{setFileName(e.target.files?.[0]?.name||"");setArtwork(e.target.files?.[0]?"selected":"")}}/><small>{fileName||"PNG, JPG, WEBP or GIF — upload will be enabled when backend storage is connected."}</small></label>
    {kind==="scrolling"?<div className="order-total">Selected advertising price <strong>{selectedBanner.price} USDT</strong></div>:kind==="booster"?<div className="order-total">Selected Booster price <strong>{selectedBoost.price} USDT</strong></div>:<div className="order-total">Selected lifetime listing price <strong>299 USDT per token</strong></div>}
    <button className="wallet-btn" type="submit"><Megaphone size={15}/> Submit advertising request <ArrowUpRight size={15}/></button>
    {submitted&&<div className="notice warning" role="status">Preview only: your form is filled locally but has not been submitted or paid. The secure upload, review and checkout backend still needs to be connected.</div>}
   </form>
  </section>
  <div className="bottom-grid"><div className="panel service-card"><ShieldCheck/><h3>Verification before publication</h3><p>Project ownership or authorized representative checks are required before token information and links are approved.</p></div><div className="panel service-card"><UploadCloud/><h3>Artwork and social links</h3><p>Upload banner artwork and provide website, destination URL, X, Telegram, Discord and other official links.</p></div></div>
 </div></Shell>
}