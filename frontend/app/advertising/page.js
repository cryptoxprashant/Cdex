"use client";

import Shell from "../shared/Shell";
import CommerceOrderButton from "../shared/CommerceOrderButton";
import { useEffect, useState } from "react";
import { Star, ShieldCheck, Clock3, Infinity, TrendingUp } from "lucide-react";

const networks=["Ethereum","BNB Chain","Solana","Base","Polygon","Arbitrum","Avalanche","Optimism","Sonic","Tron","Robinhood Chain","Sui","TON","Aptos","Sei","zkSync Era","Linea","Scroll","Mantle","Berachain"];
const featuredPlans=[
 {tier:"front",code:"front_featured_1d",name:"Front Display · 1 Day",price:199,detail:"One of 14 high-visibility positions · 24 hours"},
 {tier:"front",code:"front_featured_3d",name:"Front Display · 3 Days",price:399,detail:"One of 14 high-visibility positions · 3 days"},
 {tier:"front",code:"front_featured_7d",name:"Front Display · 7 Days",price:799,detail:"One of 14 high-visibility positions · 7 days"},
 {tier:"extended",code:"extended_featured_1d",name:"Extended List · 1 Day",price:49,detail:"One of 16 arrow-menu positions · 24 hours"},
 {tier:"extended",code:"extended_featured_3d",name:"Extended List · 3 Days",price:99,detail:"One of 16 arrow-menu positions · 3 days"},
 {tier:"extended",code:"extended_featured_7d",name:"Extended List · 7 Days",price:199,detail:"One of 16 arrow-menu positions · 7 days"}
];
const boosts=[{name:"24 hours",price:20},{name:"3 days",price:50},{name:"7 days",price:100},{name:"30 days",price:250}];
const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||process.env.NEXT_PUBLIC_CDEX_API_URL||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");

export default function Advertising(){
 const [kind,setKind]=useState("featured");
 const [featuredCode,setFeaturedCode]=useState("front_featured_1d");
 const [boostPlan,setBoostPlan]=useState("24 hours");
 const [premiumTier,setPremiumTier]=useState("1");
 const [paymentNetwork,setPaymentNetwork]=useState("ethereum");
 const [capacity,setCapacity]=useState(null);
 const [waitlistState,setWaitlistState]=useState({busy:false,message:"",error:false});
 const [waitlistForm,setWaitlistForm]=useState({project_name:"",token_symbol:"",contact_email:""});
 useEffect(()=>{
  let live=true;
  const check=()=>fetch(API+"/api/commerce/featured-capacity",{cache:"no-store"})
   .then(res=>{if(!res.ok)throw new Error("capacity check failed");return res.json();})
   .then(data=>{if(live)setCapacity(data);})
   .catch(()=>{if(live)setCapacity(null);});
  check(); const timer=setInterval(check,30000);
  return()=>{live=false;clearInterval(timer);};
 },[]);
 const selected=featuredPlans.find(x=>x.code===featuredCode)||featuredPlans[0];
 const selectedTier=selected.tier==="front"?"front":"extended";
 const selectedCapacity=capacity?.[selectedTier];
 const selectedTierFull=Boolean(selectedCapacity?.full);
 const submitWaitlist=async(e)=>{
  e.preventDefault();setWaitlistState({busy:true,message:"",error:false});
  try{
   const response=await fetch(API+"/api/commerce/banner-waitlist",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...waitlistForm,product_code:featuredCode})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"Unable to join the waiting list");
   setWaitlistState({busy:false,message:data.already_joined?"This email and token are already on this package's waiting list.":"You're on the waiting list. No payment has been taken.",error:false});
  }catch(error){setWaitlistState({busy:false,message:error.message||"Unable to join the waiting list.",error:true});}
 };
 const selected=featuredPlans.find(x=>x.code===featuredCode)||featuredPlans[0];
 const selectedBoost=boosts.find(x=>x.name===boostPlan)||boosts[0];
 const premiumPrice=({"1":299,"2":499,"3":699})[premiumTier];
 const productCode=kind==="featured"?featuredCode:kind==="booster"?(boostPlan==="24 hours"?"booster_1d":boostPlan==="3 days"?"booster_3d":boostPlan==="7 days"?"booster_7d":"booster_30d"):`premium_info_${premiumTier}`;
 const price=kind==="featured"?selected.price:kind==="booster"?selectedBoost.price:premiumPrice;
 const productLabel=kind==="featured"?"Featured Token":kind==="booster"?"Token Booster":"Premium Token Information";
 return <Shell active="advertising"><div className="page-wrap cdex-advertising-page">
  <style jsx global>{`
   .cdex-advertising-page{width:min(1380px,100%);padding:20px 24px 30px}
   .cdex-advertising-page .subtitle{margin-bottom:14px;color:#9aa8ba}
   .cdex-advertising-page .ad-banner{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:22px;border:1px solid #28364a;background:linear-gradient(110deg,#101b2c,#111725);border-radius:8px}
   .cdex-advertising-page .ad-banner h2{font-size:20px;margin:8px 0}.cdex-advertising-page .ad-banner p{font-size:12px;color:#a6b2c3;max-width:720px}
   .cdex-advertising-page .pricing-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:14px 0}
   .cdex-advertising-page .price-card{padding:14px;border:1px solid #28364a;background:#0d1522;border-radius:7px}
   .cdex-advertising-page .price-card strong{display:block;font-size:25px;margin:8px 0}.cdex-advertising-page .price-card small{font-size:11px}
   .cdex-advertising-page .price-card p,.cdex-advertising-page .muted{font-size:11px;color:#9aa8ba}
   .cdex-advertising-page .form-panel{margin-top:14px;padding:16px}.cdex-advertising-page .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
   .cdex-advertising-page label{display:flex;flex-direction:column;gap:6px;font-size:11px;color:#b9c5d4}
   .cdex-advertising-page input,.cdex-advertising-page select,.cdex-advertising-page textarea{width:100%;padding:9px;background:#0a111c;color:#eef3fa;border:1px solid #2b394d;border-radius:5px;font-size:12px}
   .cdex-advertising-page .payment-panel{margin:14px 0;padding:14px;background:#101a29;border:1px solid #28364a;border-radius:7px}
   .cdex-advertising-page .payment-network-grid,.cdex-advertising-page .boost-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
   .cdex-advertising-page .payment-network,.cdex-advertising-page .boost-option{padding:10px;border:1px solid #2b394d;background:#0b1421;color:#eaf0f7;border-radius:5px;text-align:left;cursor:pointer}
   .cdex-advertising-page .payment-network.selected,.cdex-advertising-page .boost-option.selected{border-color:#d3ad58;background:#172438}
   .cdex-advertising-page .payment-network span,.cdex-advertising-page .boost-option span{display:block;font-size:10px;color:#94a3b8;margin-top:4px}
   .cdex-advertising-page .payment-warning{font-size:10px;color:#a4b2c4;margin-top:12px}
   .cdex-advertising-page .waitlist-panel{margin:14px 0;padding:14px;border:1px solid #8b6b32;background:#171a20;border-radius:7px}.cdex-advertising-page .waitlist-panel h3{margin:0 0 7px;color:#f1d28a}.cdex-advertising-page .waitlist-status{font-size:11px;color:#b7c4d5;margin-top:9px}.cdex-advertising-page .waitlist-status.error{color:#ff9b9b}
   .cdex-advertising-page .order-total{display:flex;justify-content:space-between;align-items:center;padding:12px;background:#0b1421;border-radius:5px;margin:12px 0;font-size:12px}
   @media(max-width:850px){.cdex-advertising-page .pricing-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
   @media(max-width:620px){.cdex-advertising-page{padding:16px 12px}.cdex-advertising-page .pricing-grid,.cdex-advertising-page .form-grid,.cdex-advertising-page .payment-network-grid,.cdex-advertising-page .boost-grid{grid-template-columns:1fr}.cdex-advertising-page .ad-banner{padding:16px}}
  `}</style>
  <div className="eyebrow">PROJECT SERVICES / FEATURED TOKENS</div>
  <h1>Featured Tokens on THE CDEX</h1>
  <p className="subtitle">Promote your token in the global Featured Tokens selector, visible across every public page, including All Pairs and Coin Details.</p>
  <div className="ad-banner"><div><span className="ad-tag">GLOBAL TOKEN DISCOVERY</span><h2>Put your token in front of market explorers.</h2><p>Approved tokens appear in the Featured Tokens bar across THE CDEX. Traders can select a token to open its existing Coin Details workspace.</p></div><Star size={42} color="#d7b45f"/></div>
  <section className="panel" style={{padding:14,marginTop:12}}><h2>Featured Front Display · 14 positions</h2><p className="muted">These tokens appear immediately in the main bar, without opening the arrow menu. Higher-visibility placement has separate premium pricing.</p><div className="pricing-grid" style={{gridTemplateColumns:"repeat(3,minmax(0,1fr))"}}>{featuredPlans.filter(plan=>plan.tier==="front").map(plan=><div className="price-card" key={plan.code}><span className="tier-label">{plan.name}</span><strong>{plan.price} <small>USDT</small></strong><p>{plan.detail}</p></div>)}</div><h2 style={{marginTop:18}}>Featured Extended List · 16 positions</h2><p className="muted">These tokens appear inside the dropdown after a visitor clicks the arrow. Lower-cost placement for positions 15–30.</p><div className="pricing-grid" style={{gridTemplateColumns:"repeat(3,minmax(0,1fr))"}}>{featuredPlans.filter(plan=>plan.tier==="extended").map(plan=><div className="price-card" key={plan.code}><span className="tier-label">{plan.name}</span><strong>{plan.price} <small>USDT</small></strong><p>{plan.detail}</p></div>)}</div></section>
  <section className="panel" style={{padding:14,marginTop:12}}><h2>How Featured Token approval works</h2><p className="muted">Submit your token details and complete payment. Every submission is reviewed by an administrator before publication. The system assigns the next available position in the selected tier after payment verification and admin approval. Timed placements automatically expire.</p></section>
  <section className="panel form-panel" id="order"><h2>Advertising order</h2><p className="muted">Provide the token's correct network and contract address. Token must already be approved for CDEX listing.</p>
   <form id="cdex-ad-order-form" onSubmit={e=>e.preventDefault()}>
    <div className="form-grid">
     <label>Product<select value={kind} onChange={e=>setKind(e.target.value)}><option value="featured">Featured Token placement</option><option value="booster">Token Booster</option><option value="premium">Premium Token Information</option></select></label>
     {kind==="featured"?<label>Featured Token package<select value={featuredCode} onChange={e=>setFeaturedCode(e.target.value)}>{featuredPlans.map(plan=><option key={plan.code} value={plan.code}>{plan.name} — {plan.price.toLocaleString("en-US")} USDT</option>)}</select></label>:kind==="booster"?<label>Booster duration<select value={boostPlan} onChange={e=>setBoostPlan(e.target.value)}>{boosts.map(x=><option key={x.name} value={x.name}>{x.name} — {x.price} USDT</option>)}</select></label>:<label>Premium information package<select value={premiumTier} onChange={e=>setPremiumTier(e.target.value)}><option value="1">1 token — 299 USDT</option><option value="2">2 tokens — 499 USDT</option><option value="3">3 tokens — 699 USDT</option></select></label>}
     <label>Project / token name<input required placeholder="Project or token name"/></label>
     <label>Token symbol<input required name="token_symbol" placeholder="e.g. CDEX" maxLength={20}/></label>
     <label>Blockchain network<select required defaultValue=""><option value="" disabled>Select token network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
     <label>Token contract address<input required placeholder="Token contract address"/></label>
     {kind==="premium"&&Number(premiumTier)>=2&&<label>Additional token 2 network<select defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>}
     {kind==="premium"&&Number(premiumTier)>=2&&<label>Additional token 2 contract address<input placeholder="Second token contract address"/></label>}
     {kind==="premium"&&Number(premiumTier)>=3&&<label>Additional token 3 network<select defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>}
     {kind==="premium"&&Number(premiumTier)>=3&&<label>Additional token 3 contract address<input placeholder="Third token contract address"/></label>}
     <label>Contact email<input type="email" required placeholder="you@project.com"/></label>
     <label>Website URL<input type="url" placeholder="https://project.com"/></label>
     <label>X / Twitter URL<input type="url" placeholder="https://x.com/..."/></label>
     <label>Telegram URL<input type="url" placeholder="https://t.me/..."/></label>
     <label>Discord URL<input type="url" placeholder="https://discord.gg/..."/></label>
    </div>
    <label style={{marginTop:10}}>Project description<textarea rows="3" placeholder="Briefly describe the project"/></label>
    <div className="payment-panel"><div className="eyebrow">PAYMENT METHOD</div><h3>Pay with supported stablecoin</h3><p className="muted">Choose the wallet network used to authenticate and receive the payment invoice.</p>
     <div className="payment-network-grid">{[{id:"ethereum",name:"Ethereum",standard:"USDT · ERC-20"},{id:"bsc",name:"BNB Chain",standard:"BSC-USD · BEP-20"},{id:"polygon",name:"Polygon",standard:"USDT0 · Polygon"},{id:"solana",name:"Solana",standard:"USDT · SPL"}].map(method=><button type="button" key={method.id} className={paymentNetwork===method.id?"payment-network selected":"payment-network"} onClick={()=>setPaymentNetwork(method.id)}><b>{method.name}</b><span>{method.standard}</span></button>)}</div>
     <p className="payment-warning">Check the network, token, amount, receiver address and invoice expiry before sending funds. Payment verification is followed by separate admin approval.</p>
    </div>
    {kind==="featured"&&selectedTierFull&&<div className="waitlist-panel">
      <h3>{selected.tier==="front"?"Front Display":"Extended List"} is currently full</h3>
      <p className="muted">All {selectedCapacity?.capacity} positions are occupied. Join the waiting list for this tier and package. Availability is checked automatically every 30 seconds. No payment is taken to join.</p>
      <form onSubmit={submitWaitlist}>
       <div className="form-grid">
        <label>Project / token name<input required value={waitlistForm.project_name} onChange={e=>setWaitlistForm(v=>({...v,project_name:e.target.value}))} placeholder="Project or token name"/></label>
        <label>Token symbol<input required maxLength={20} value={waitlistForm.token_symbol} onChange={e=>setWaitlistForm(v=>({...v,token_symbol:e.target.value.toUpperCase()}))} placeholder="e.g. CDEX"/></label>
        <label>Contact email<input required type="email" value={waitlistForm.contact_email} onChange={e=>setWaitlistForm(v=>({...v,contact_email:e.target.value}))} placeholder="you@project.com"/></label>
       </div>
       <button type="submit" disabled={waitlistState.busy} className="payment-network" style={{marginTop:10}}>{waitlistState.busy?"Joining…":"Join waiting list"}</button>
       {waitlistState.message&&<p className={"waitlist-status"+(waitlistState.error?" error":"")}>{waitlistState.message}</p>}
      </form>
     </div>}
    {kind==="featured"&&!selectedTierFull&&<p className="muted" style={{margin:"10px 0"}}>{selectedCapacity?selectedCapacity.available+" of "+selectedCapacity.capacity+" "+(selected.tier==="front"?"Front Display":"Extended List")+" positions available.":"Checking live Featured Token availability…"}</p>}
    <div className="order-total"><span>{productLabel} · {price.toLocaleString("en-US")} USDT</span><strong>{price.toLocaleString("en-US")} USDT</strong></div>
    {kind==="featured"&&selectedTierFull?<p className="payment-warning">Checkout is paused for this full tier. Join the waiting list above.</p>:<CommerceOrderButton productCode={productCode} formId="cdex-ad-order-form" paymentNetwork={paymentNetwork} label="Connect wallet and submit order"/>}
   </form>
  </section>
  <div className="bottom-grid" style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10,marginTop:12}}><div className="panel service-card"><ShieldCheck/><h3>Admin review before activation</h3><p className="muted">Payment does not automatically publish a Featured Token. Admin approval is required.</p></div><div className="panel service-card"><TrendingUp/><h3>Clear promotional placement</h3><p className="muted">Featured visibility is labelled and does not alter organic rankings, prices or trading volume.</p></div></div>
 </div></Shell>;
}
