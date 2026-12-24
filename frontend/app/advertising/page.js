"use client";

import Shell from "../shared/Shell";
import CommerceOrderButton from "../shared/CommerceOrderButton";
import ProjectInformationFields, { PaymentNetworkSelector } from "../shared/ProjectInformationFields";
import { useEffect, useState } from "react";
import { Star, ShieldCheck, TrendingUp } from "lucide-react";

const featuredPlans = [
  {tier:"front",code:"front_featured_1d",name:"Front Display · 1 Day",price:199,detail:"One of 14 high-visibility positions · 24 hours"},
  {tier:"front",code:"front_featured_3d",name:"Front Display · 3 Days",price:399,detail:"One of 14 high-visibility positions · 3 days"},
  {tier:"front",code:"front_featured_7d",name:"Front Display · 7 Days",price:799,detail:"One of 14 high-visibility positions · 7 days"},
  {tier:"extended",code:"extended_featured_1d",name:"Extended List · 1 Day",price:49,detail:"Unlimited dropdown placement · 24 hours"},
  {tier:"extended",code:"extended_featured_3d",name:"Extended List · 3 Days",price:99,detail:"Unlimited dropdown placement · 3 days"},
  {tier:"extended",code:"extended_featured_7d",name:"Extended List · 7 Days",price:199,detail:"Unlimited dropdown placement · 7 days"},
  {tier:"lifetime",code:"lifetime_featured",name:"Lifetime Featured",price:5999,detail:"Pinned at the very top · lifetime placement · no expiry"}
];
const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||process.env.NEXT_PUBLIC_CDEX_API_URL||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");

export default function Advertising(){
 const [kind,setKind]=useState("featured");
 const [featuredCode,setFeaturedCode]=useState("front_featured_1d");
 const [premiumTier,setPremiumTier]=useState("1");
 const [paymentNetwork,setPaymentNetwork]=useState("ethereum");
 const [capacity,setCapacity]=useState(null);
 const [waitlistState,setWaitlistState]=useState({busy:false,message:"",error:false});
 const [waitlistForm,setWaitlistForm]=useState({project_name:"",token_symbol:"",contact_email:""});
 useEffect(()=>{
  let live=true;
  const check=()=>fetch(API+"/api/commerce/featured-capacity",{cache:"no-store"})
   .then(res=>{if(!res.ok)throw new Error("capacity check failed");return res.json();})
   .then(data=>{if(live)setCapacity(data);}).catch(()=>{if(live)setCapacity(null);});
  check();const timer=setInterval(check,30000);
  return()=>{live=false;clearInterval(timer);};
 },[]);
 const selected=featuredPlans.find(x=>x.code===featuredCode)||featuredPlans[0];
 const selectedTier=selected.tier==="front"?"front":"extended";
 const selectedCapacity=capacity?.[selectedTier];
 const selectedTierFull=selected.tier!=="lifetime"&&Boolean(selectedCapacity?.full);
 const openOrder=()=>document.getElementById("order")?.scrollIntoView({behavior:"smooth",block:"start"});
 const chooseFeatured=(code)=>{setKind("featured");setFeaturedCode(code);openOrder();};
 const choosePremium=(tier)=>{setKind("premium");setPremiumTier(String(tier));openOrder();};
 const submitWaitlist=async(e)=>{
  e.preventDefault();setWaitlistState({busy:true,message:"",error:false});
  try{
   const response=await fetch(API+"/api/commerce/banner-waitlist",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...waitlistForm,product_code:featuredCode})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to join the waiting list");
   setWaitlistState({busy:false,message:data.already_joined?"This email and token are already on this package's waiting list.":"You're on the waiting list. No payment has been taken.",error:false});
  }catch(error){setWaitlistState({busy:false,message:error.message||"Unable to join the waiting list.",error:true});}
 };
 const premiumPrice=({"1":299,"2":499,"3":699})[premiumTier];
 const productCode=kind==="featured"?featuredCode:`premium_info_${premiumTier}`;
 const price=kind==="featured"?selected.price:premiumPrice;
 const productLabel=kind==="featured"?"Featured Token": "Update Your Token Information with THE CDEX";
 return <Shell active="advertising"><div className="page-wrap cdex-advertising-page">
  <style jsx global>{`
   .cdex-advertising-page{width:min(1380px,100%);padding:20px 24px 30px}
   .cdex-advertising-page .subtitle,.cdex-advertising-page .muted{color:#9aa8ba}
   .cdex-advertising-page .ad-banner{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:22px;border:1px solid #28364a;background:linear-gradient(110deg,#101b2c,#111725);border-radius:8px}
   .cdex-advertising-page .ad-banner h2{font-size:20px;margin:8px 0}.cdex-advertising-page .ad-banner p{font-size:12px;color:#a6b2c3;max-width:720px}
   .cdex-advertising-page .pricing-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0}
   .cdex-advertising-page .price-card{padding:14px;border:1px solid #28364a;background:#0d1522;border-radius:7px}
   .cdex-advertising-page button.price-card{display:block;width:100%;text-align:left;color:inherit;cursor:pointer;font:inherit;transition:border-color .15s,background .15s}
   .cdex-advertising-page button.price-card:hover{border-color:#65c9e8;background:#122033}
   .cdex-advertising-page .price-card .card-cta{display:inline-block;margin-top:8px;color:#7dd3fc;font-size:11px;font-weight:700}
   .cdex-advertising-page .price-card strong{display:block;font-size:25px;margin:8px 0}.cdex-advertising-page .price-card small{font-size:11px}
   .cdex-advertising-page .price-card p,.cdex-advertising-page .muted{font-size:11px}
   .cdex-advertising-page .form-panel{margin-top:14px;padding:16px}.cdex-advertising-page .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
   .cdex-advertising-page label{display:flex;flex-direction:column;gap:6px;font-size:11px;color:#b9c5d4}
   .cdex-advertising-page input,.cdex-advertising-page select,.cdex-advertising-page textarea{width:100%;padding:9px;background:#0a111c;color:#eef3fa;border:1px solid #2b394d;border-radius:5px;font-size:12px}
   .cdex-advertising-page input[type=file]{padding:7px;color:#aebbd0}
   .cdex-advertising-page .cdex-token-information{grid-column:1/-1}
   .cdex-advertising-page .payment-panel{margin:14px 0;padding:14px;background:#101a29;border:1px solid #28364a;border-radius:7px}
   .cdex-advertising-page .payment-network-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
   .cdex-advertising-page .payment-network{padding:10px;border:1px solid #2b394d;background:#0b1421;color:#eaf0f7;border-radius:5px;text-align:left;cursor:pointer}
   .cdex-advertising-page .payment-network.selected{border-color:#d3ad58;background:#172438}
   .cdex-advertising-page .payment-network span{display:block;font-size:10px;color:#94a3b8;margin-top:4px}
   .cdex-advertising-page .payment-warning{font-size:10px;color:#a4b2c4;margin-top:12px}
   .cdex-advertising-page .waitlist-panel{margin:14px 0;padding:14px;border:1px solid #8b6b32;background:#171a20;border-radius:7px}.cdex-advertising-page .waitlist-panel h3{margin:0 0 7px;color:#f1d28a}.cdex-advertising-page .waitlist-status{font-size:11px;color:#b7c4d5;margin-top:9px}.cdex-advertising-page .waitlist-status.error{color:#ff9b9b}
   .cdex-advertising-page .order-total{display:flex;justify-content:space-between;align-items:center;padding:12px;background:#0b1421;border-radius:5px;margin:12px 0;font-size:12px}
   @media(max-width:850px){.cdex-advertising-page .pricing-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
   @media(max-width:620px){.cdex-advertising-page{padding:16px 12px}.cdex-advertising-page .pricing-grid,.cdex-advertising-page .form-grid,.cdex-advertising-page .payment-network-grid,.cdex-advertising-page .cdex-token-information{grid-template-columns:1fr!important}.cdex-advertising-page .ad-banner{padding:16px}}
  `}</style>
  <div className="eyebrow">PROJECT SERVICES / ADVERTISING</div>
  <h1>Featured Tokens on THE CDEX</h1>
  <p className="subtitle">Promote your token in the global Featured Tokens selector, visible across public pages.</p>
  <div className="ad-banner"><div><span className="ad-tag">GLOBAL TOKEN DISCOVERY</span><h2>Put your token in front of market explorers.</h2><p>Approved tokens appear in the Featured Tokens bar. Lifetime Featured is pinned first; timed Front Display follows, while Extended List appears in the dropdown.</p></div><Star size={42} color="#d7b45f"/></div>
  <section className="panel" style={{padding:14,marginTop:12}}>
   <h2>Update Your Token Information with THE CDEX</h2>
   <p className="muted">Refresh your token's official profile on THE CDEX. Each token has its own website, social links, description, logo and background image.</p>
   <div className="pricing-grid">{[["1","Single Token",299],["2","Two Tokens",499],["3","Three Tokens",699]].map(([tier,name,price])=><button type="button" className="price-card" key={tier} onClick={()=>choosePremium(tier)}><span className="tier-label">{name}</span><strong>{price.toLocaleString("en-US")} <small>USDT</small></strong><p>Independent token profile and official information update.</p><span className="card-cta">Choose package &amp; open form →</span></button>)}</div>
  </section>
  <section className="panel" style={{padding:14,marginTop:12}}>
   <h2>Featured Front Display · 14 positions</h2><p className="muted">High-visibility positions in the main bar. Timed packages expire automatically.</p>
   <div className="pricing-grid">{featuredPlans.filter(plan=>plan.tier==="front").map(plan=><button type="button" className="price-card" key={plan.code} onClick={()=>chooseFeatured(plan.code)}><span className="tier-label">{plan.name}</span><strong>{plan.price.toLocaleString("en-US")} <small>USDT</small></strong><p>{plan.detail}</p><span className="card-cta">Choose package &amp; open form →</span></button>)}</div>
   <h2 style={{marginTop:18}}>Featured Extended List · Unlimited positions</h2><p className="muted">Displayed in the arrow dropdown. No fixed position cap.</p>
   <div className="pricing-grid">{featuredPlans.filter(plan=>plan.tier==="extended").map(plan=><button type="button" className="price-card" key={plan.code} onClick={()=>chooseFeatured(plan.code)}><span className="tier-label">{plan.name}</span><strong>{plan.price.toLocaleString("en-US")} <small>USDT</small></strong><p>{plan.detail}</p><span className="card-cta">Choose package &amp; open form →</span></button>)}</div>
   <h2 style={{marginTop:18}}>Lifetime Featured · Permanent top position</h2>
   <div className="pricing-grid" style={{gridTemplateColumns:"minmax(0,1fr)"}}><button type="button" className="price-card" onClick={()=>chooseFeatured("lifetime_featured")}><span className="tier-label">Lifetime Featured</span><strong>5,999 <small>USDT</small></strong><p>Pinned above all timed Featured Tokens. No expiry; remains visible until an administrator removes it.</p><span className="card-cta">Choose package &amp; open form →</span></button></div>
  </section>
  <section className="panel" style={{padding:14,marginTop:12}}><h2>How Featured Token approval works</h2><p className="muted">Payment verification and administrator approval are both required before publication. Lifetime Featured does not expire; timed packages expire automatically.</p></section>
  <section className="panel form-panel" id="order"><h2>Advertising &amp; Token Information Order</h2><p className="muted">Choose Featured Token promotion or update your token information with THE CDEX. Each token has its own profile, links, logo and background image.</p>
   <form id="cdex-ad-order-form" onSubmit={e=>e.preventDefault()}>
    <div className="form-grid">
     <label>Product<select value={kind} onChange={e=>setKind(e.target.value)}><option value="featured">Featured Token placement</option><option value="premium">Update Your Token Information with THE CDEX</option></select></label>
     {kind==="featured"?<label>Featured Token package<select value={featuredCode} onChange={e=>setFeaturedCode(e.target.value)}>{featuredPlans.map(plan=><option key={plan.code} value={plan.code}>{plan.name} — {plan.price.toLocaleString("en-US")} USDT</option>)}</select></label>:<label>Token information update package<select value={premiumTier} onChange={e=>setPremiumTier(e.target.value)}><option value="1">1 token — 299 USDT</option><option value="2">2 tokens — 499 USDT</option><option value="3">3 tokens — 699 USDT</option></select></label>}
     <ProjectInformationFields tier={kind==="premium"?premiumTier:1}/>
    </div>
    <div className="payment-panel"><div className="eyebrow">PAYMENT METHOD</div><h3>Pay with supported stablecoin</h3><p className="muted">Select one of the four enabled payment networks.</p>
     <PaymentNetworkSelector value={paymentNetwork} onChange={setPaymentNetwork}/>
     <p className="payment-warning">Payment verification is followed by separate administrator approval. Check the selected network before paying.</p>
    </div>
    {kind==="featured"&&selectedTierFull&&<div className="waitlist-panel"><h3>{selected.tier==="front"?"Front Display":"Extended List"} is currently full</h3><p className="muted">All {selectedCapacity?.capacity} positions are occupied. Join the waiting list; no payment is taken.</p>
      <div className="form-grid">
       <label>Project / token name<input required value={waitlistForm.project_name} onChange={e=>setWaitlistForm(v=>({...v,project_name:e.target.value}))}/></label>
       <label>Token symbol<input required maxLength={20} value={waitlistForm.token_symbol} onChange={e=>setWaitlistForm(v=>({...v,token_symbol:e.target.value.toUpperCase()}))}/></label>
       <label>Contact email<input required type="email" value={waitlistForm.contact_email} onChange={e=>setWaitlistForm(v=>({...v,contact_email:e.target.value}))}/></label>
      </div>
      <button type="button" className="payment-network" disabled={waitlistState.busy} onClick={async()=>{setWaitlistState({busy:true,message:"",error:false});try{const response=await fetch(API+"/api/commerce/banner-waitlist",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...waitlistForm,product_code:featuredCode})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to join waiting list");setWaitlistState({busy:false,message:"You are on the waiting list. No payment has been taken.",error:false});}catch(error){setWaitlistState({busy:false,message:error.message,error:true});}}}>{waitlistState.busy?"Joining…":"Join waiting list"}</button>
      {waitlistState.message&&<p className={"waitlist-status"+(waitlistState.error?" error":"")}>{waitlistState.message}</p>}
    </div>}
    <div className="order-total"><span>{productLabel} · {price.toLocaleString("en-US")} USDT</span><strong>{price.toLocaleString("en-US")} USDT</strong></div>
    {kind==="featured"&&selectedTierFull?<p className="payment-warning">Checkout is paused for this full tier. Join the waiting list above.</p>:<CommerceOrderButton productCode={productCode} formId="cdex-ad-order-form" paymentNetwork={paymentNetwork} label="Connect wallet and submit order"/>}
   </form>
  </section>
  <div className="bottom-grid" style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10,marginTop:12}}><div className="panel service-card"><ShieldCheck/><h3>Admin review before activation</h3><p className="muted">Payment does not automatically publish a Featured Token. Admin approval is required.</p></div><div className="panel service-card"><TrendingUp/><h3>Clear promotional placement</h3><p className="muted">Featured visibility is labelled and does not alter organic rankings, prices or trading volume.</p></div></div>
 </div></Shell>;
}
