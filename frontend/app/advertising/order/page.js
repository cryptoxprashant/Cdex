"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Shell from "../../shared/Shell";
import CommerceOrderButton from "../../shared/CommerceOrderButton";
import ProjectInformationFields, { PaymentNetworkSelector } from "../../shared/ProjectInformationFields";
import Link from "next/link";

const featuredPlans = [
 {tier:"front",code:"front_featured_1d",name:"Front Display · 1 Day",price:199,detail:"One of 14 high-visibility positions · 24 hours"},
 {tier:"front",code:"front_featured_3d",name:"Front Display · 3 Days",price:399,detail:"One of 14 high-visibility positions · 3 days"},
 {tier:"front",code:"front_featured_7d",name:"Front Display · 7 Days",price:799,detail:"One of 14 high-visibility positions · 7 days"},
 {tier:"extended",code:"extended_featured_1d",name:"Extended List · 1 Day",price:49,detail:"Unlimited dropdown placement · 24 hours"},
 {tier:"extended",code:"extended_featured_3d",name:"Extended List · 3 Days",price:99,detail:"Unlimited dropdown placement · 3 days"},
 {tier:"extended",code:"extended_featured_7d",name:"Extended List · 7 Days",price:199,detail:"Unlimited dropdown placement · 7 days"},
 {tier:"lifetime",code:"lifetime_featured",name:"Lifetime Featured",price:5999,detail:"Top of Extended List · lifetime placement · no expiry"}
];
const API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||process.env.NEXT_PUBLIC_CDEX_API_URL||"https://cdex-backend-staging.onrender.com").replace(/\/$/,"");

function OrderForm(){
 const params=useSearchParams();
 const requested=params.get("product")||"front_featured_1d";
 const isPremium=requested.startsWith("premium_info_");
 const [kind,setKind]=useState(isPremium?"premium":"featured");
 const [featuredCode,setFeaturedCode]=useState(featuredPlans.some(p=>p.code===requested)?requested:"front_featured_1d");
 const [premiumTier,setPremiumTier]=useState(isPremium&&["1","2","3"].includes(requested.slice(-1))?requested.slice(-1):"1");
 const [paymentNetwork,setPaymentNetwork]=useState("ethereum");
 const [capacity,setCapacity]=useState(null);
 const [waitlistState,setWaitlistState]=useState({busy:false,message:"",error:false});
 const [waitlistForm,setWaitlistForm]=useState({project_name:"",token_symbol:"",contact_email:""});
 useEffect(()=>{
  const code=params.get("product")||"front_featured_1d";
  if(code.startsWith("premium_info_")&&["1","2","3"].includes(code.slice(-1))){setKind("premium");setPremiumTier(code.slice(-1));}
  else if(featuredPlans.some(p=>p.code===code)){setKind("featured");setFeaturedCode(code);}
 },[params]);
 useEffect(()=>{
  let live=true;
  const check=()=>fetch(API+"/api/commerce/featured-capacity",{cache:"no-store"}).then(r=>{if(!r.ok)throw new Error();return r.json();}).then(d=>{if(live)setCapacity(d);}).catch(()=>{if(live)setCapacity(null);});
  check();const timer=setInterval(check,30000);return()=>{live=false;clearInterval(timer);};
 },[]);
 const selected=featuredPlans.find(p=>p.code===featuredCode)||featuredPlans[0];
 const capacityKey=selected.tier==="front"?"front":"extended";
 const selectedCapacity=capacity?.[capacityKey];
 const selectedTierFull=selected.tier!=="lifetime"&&Boolean(selectedCapacity?.full);
 const premiumPrice=({"1":299,"2":499,"3":699})[premiumTier];
 const productCode=kind==="featured"?featuredCode:`premium_info_${premiumTier}`;
 const price=kind==="featured"?selected.price:premiumPrice;
 const productLabel=kind==="featured"?(selected.name):"Update Your Token Information with THE CDEX";
 const joinWaitlist=async()=>{
  setWaitlistState({busy:true,message:"",error:false});
  try{
   const response=await fetch(API+"/api/commerce/banner-waitlist",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...waitlistForm,product_code:featuredCode})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to join waiting list");
   setWaitlistState({busy:false,message:data.already_joined?"This email and token are already listed.":"You are on the waiting list. No payment has been taken.",error:false});
  }catch(e){setWaitlistState({busy:false,message:e.message||"Unable to join waiting list.",error:true});}
 };
 return <Shell active="advertising"><div className="page-wrap cdex-order-page">
  <style jsx global>{`
   .cdex-order-page{width:min(1100px,100%);padding:20px 24px 30px}
   .cdex-order-page .muted,.cdex-order-page .subtitle{color:#9aa8ba;font-size:11px}
   .cdex-order-page .form-panel{margin-top:14px;padding:16px}
   .cdex-order-page .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
   .cdex-order-page label{display:flex;flex-direction:column;gap:6px;font-size:11px;color:#b9c5d4}
   .cdex-order-page input,.cdex-order-page select,.cdex-order-page textarea{width:100%;padding:9px;background:#0a111c;color:#eef3fa;border:1px solid #2b394d;border-radius:5px;font-size:12px}
   .cdex-order-page input[type=file]{padding:7px;color:#aebbd0}
   .cdex-order-page .cdex-token-information{grid-column:1/-1}
   .cdex-order-page .payment-panel{margin:14px 0;padding:14px;background:#101a29;border:1px solid #28364a;border-radius:7px}
   .cdex-order-page .payment-network-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
   .cdex-order-page .payment-network{padding:10px;border:1px solid #2b394d;background:#0b1421;color:#eaf0f7;border-radius:5px;text-align:left;cursor:pointer}
   .cdex-order-page .payment-network.selected{border-color:#d3ad58;background:#172438}
   .cdex-order-page .payment-network span{display:block;font-size:10px;color:#94a3b8;margin-top:4px}
   .cdex-order-page .payment-warning{font-size:10px;color:#a4b2c4;margin-top:12px}
   .cdex-order-page .order-total{display:flex;justify-content:space-between;align-items:center;padding:12px;background:#0b1421;border-radius:5px;margin:12px 0;font-size:12px}
   .cdex-order-page .waitlist-panel{margin:14px 0;padding:14px;border:1px solid #8b6b32;background:#171a20;border-radius:7px}
   @media(max-width:620px){.cdex-order-page{padding:16px 12px}.cdex-order-page .form-grid,.cdex-order-page .payment-network-grid,.cdex-order-page .cdex-token-information{grid-template-columns:1fr!important}}
  `}</style>
  <div className="eyebrow">PROJECT SERVICES / ORDER FORM</div>
  <h1>{kind==="premium"?"Update Your Token Information with THE CDEX":"Featured Token Order"}</h1>
  <p className="subtitle">Complete the details below for your selected package. Each token requires its own information and artwork.</p>
  <p><Link href="/advertising" className="muted">← Back to packages</Link></p>
  <section className="panel form-panel" id="order">
   <h2>{kind==="premium"?"Token information update order":"Featured Token advertising order"}</h2>
   <p className="muted">{kind==="premium"?"Submit accurate official information for each token. Only the owner or an authorized representative may request publication.":"Provide the token's correct network and contract address. The token must already be approved for CDEX listing."}</p>
   <form id="cdex-ad-order-form" onSubmit={e=>e.preventDefault()}>
    <div className="form-grid">
     {kind==="featured"?<label>Featured Token package<select value={featuredCode} onChange={e=>setFeaturedCode(e.target.value)}>{featuredPlans.map(plan=><option key={plan.code} value={plan.code}>{plan.name} — {plan.price.toLocaleString("en-US")} USDT</option>)}</select></label>:<label>Token information update package<select value={premiumTier} onChange={e=>setPremiumTier(e.target.value)}><option value="1">1 token — 299 USDT</option><option value="2">2 tokens — 499 USDT</option><option value="3">3 tokens — 699 USDT</option></select></label>}
     <ProjectInformationFields tier={kind==="premium"?premiumTier:1}/>
    </div>
    <div className="payment-panel"><div className="eyebrow">PAYMENT METHOD</div><h3>Pay with supported stablecoin</h3><p className="muted">Select one of the four enabled payment networks.</p>
     <PaymentNetworkSelector value={paymentNetwork} onChange={setPaymentNetwork}/>
     <p className="payment-warning">Payment verification is followed by separate administrator approval. Check the selected network before paying.</p>
    </div>
    {kind==="featured"&&selectedTierFull&&<div className="waitlist-panel"><h3>{selected.tier==="front"?"Front Display":"Extended List"} is currently full</h3><p className="muted">All {selectedCapacity?.capacity} positions are occupied. Join the waiting list; no payment is taken.</p>
     <div className="form-grid"><label>Project / token name<input required value={waitlistForm.project_name} onChange={e=>setWaitlistForm(v=>({...v,project_name:e.target.value}))}/></label><label>Token symbol<input required value={waitlistForm.token_symbol} onChange={e=>setWaitlistForm(v=>({...v,token_symbol:e.target.value.toUpperCase()}))}/></label><label>Contact email<input required type="email" value={waitlistForm.contact_email} onChange={e=>setWaitlistForm(v=>({...v,contact_email:e.target.value}))}/></label></div>
     <button type="button" className="payment-network" disabled={waitlistState.busy} onClick={joinWaitlist}>{waitlistState.busy?"Joining…":"Join waiting list"}</button>{waitlistState.message&&<p className="muted">{waitlistState.message}</p>}
    </div>}
    <div className="order-total"><span>{productLabel}</span><strong>{price.toLocaleString("en-US")} USDT</strong></div>
    {kind==="featured"&&selectedTierFull?<p className="payment-warning">Checkout is paused for this full tier. Join the waiting list above.</p>:<CommerceOrderButton productCode={productCode} formId="cdex-ad-order-form" paymentNetwork={paymentNetwork} label="Connect wallet and submit order"/>}
   </form>
  </section>
 </div></Shell>;
}
export default function AdvertisingOrderPage(){return <Suspense fallback={<Shell active="advertising"><div className="page-wrap">Loading order form…</div></Shell>}><OrderForm/></Suspense>;}
