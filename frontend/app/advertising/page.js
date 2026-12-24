"use client";

import Shell from "../shared/Shell";
import Link from "next/link";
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
export default function Advertising(){
 const orderLink=(code)=>"/advertising/order?product="+encodeURIComponent(code);
 const premiumLink=(tier)=>"/advertising/order?product=premium_info_"+tier;
 return <Shell active="advertising"><div className="page-wrap cdex-advertising-page">
  <style jsx global>{`
   .cdex-advertising-page{width:min(1380px,100%);padding:20px 24px 30px}
   .cdex-advertising-page .subtitle,.cdex-advertising-page .muted{color:#9aa8ba}
   .cdex-advertising-page .ad-banner{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:22px;border:1px solid #28364a;background:linear-gradient(110deg,#101b2c,#111725);border-radius:8px}
   .cdex-advertising-page .ad-banner h2{font-size:20px;margin:8px 0}.cdex-advertising-page .ad-banner p{font-size:12px;color:#a6b2c3;max-width:720px}
   .cdex-advertising-page .pricing-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0}
   .cdex-advertising-page .price-card{padding:14px;border:1px solid #28364a;background:#0d1522;border-radius:7px}
   .cdex-advertising-page a.price-card{display:block;color:inherit;text-decoration:none;transition:border-color .15s,background .15s}
   .cdex-advertising-page a.price-card:hover{border-color:#65c9e8;background:#122033}
   .cdex-advertising-page .price-card .card-cta{display:inline-block;margin-top:8px;color:#7dd3fc;font-size:11px;font-weight:700}
   .cdex-advertising-page .price-card strong{display:block;font-size:25px;margin:8px 0}.cdex-advertising-page .price-card small{font-size:11px}
   .cdex-advertising-page .price-card p,.cdex-advertising-page .muted{font-size:11px}
   @media(max-width:850px){.cdex-advertising-page .pricing-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
   @media(max-width:620px){.cdex-advertising-page{padding:16px 12px}.cdex-advertising-page .pricing-grid{grid-template-columns:1fr}}
  `}</style>
  <div className="eyebrow">PROJECT SERVICES / ADVERTISING</div>
  <h1>Advertising &amp; Token Information Updates</h1>
  <p className="subtitle">Choose a service below. Every package opens its own order form.</p>
  <div className="ad-banner"><div><span className="ad-tag">GLOBAL TOKEN DISCOVERY</span><h2>Promote or update your token on THE CDEX.</h2><p>Choose Featured Token promotion or update your token information. Each token profile has its own links, description, logo and background image.</p></div><Star size={42} color="#d7b45f"/></div>
  <section className="panel" style={{padding:14,marginTop:12}}>
   <h2>Update Your Token Information with THE CDEX</h2>
   <p className="muted">Refresh your token's official profile on THE CDEX. Each token has its own website, social links, description, logo and background image.</p>
   <div className="pricing-grid">{[["1","Single Token",299],["2","Two Tokens",499],["3","Three Tokens",699]].map(([tier,name,price])=><Link href={premiumLink(tier)} className="price-card" key={tier}><span className="tier-label">{name}</span><strong>{price.toLocaleString("en-US")} <small>USDT</small></strong><p>Independent token profile and official information update.</p><span className="card-cta">Continue to order form →</span></Link>)}</div>
  </section>
  <section className="panel" style={{padding:14,marginTop:12}}>
   <h2>Featured Front Display · 14 positions</h2><p className="muted">High-visibility positions in the main bar. Timed packages expire automatically.</p>
   <div className="pricing-grid">{featuredPlans.filter(plan=>plan.tier==="front").map(plan=><Link href={orderLink(plan.code)} className="price-card" key={plan.code}><span className="tier-label">{plan.name}</span><strong>{plan.price.toLocaleString("en-US")} <small>USDT</small></strong><p>{plan.detail}</p><span className="card-cta">Continue to order form →</span></Link>)}</div>
   <h2 style={{marginTop:18}}>Featured Extended List · Unlimited positions</h2><p className="muted">Displayed in the arrow dropdown. No fixed position cap.</p>
   <div className="pricing-grid">{featuredPlans.filter(plan=>plan.tier==="extended").map(plan=><Link href={orderLink(plan.code)} className="price-card" key={plan.code}><span className="tier-label">{plan.name}</span><strong>{plan.price.toLocaleString("en-US")} <small>USDT</small></strong><p>{plan.detail}</p><span className="card-cta">Continue to order form →</span></Link>)}</div>
   <h2 style={{marginTop:18}}>Lifetime Featured · Permanent placement</h2>
   <div className="pricing-grid" style={{gridTemplateColumns:"minmax(0,1fr)"}}><Link href={orderLink("lifetime_featured")} className="price-card"><span className="tier-label">Lifetime Featured</span><strong>5,999 <small>USDT</small></strong><p>Your token will be shown at the top of the Extended List, above other extended placements. Lifetime placement with no expiry; remains until an administrator removes it.</p><span className="card-cta">Continue to order form →</span></Link></div>
  </section>
  <section className="panel" style={{padding:14,marginTop:12}}><h2>How approval works</h2><p className="muted">Payment verification and administrator approval are both required before publication. Lifetime Featured does not expire; timed packages expire automatically.</p></section>
  <div className="bottom-grid" style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10,marginTop:12}}><div className="panel service-card"><ShieldCheck/><h3>Admin review before activation</h3><p className="muted">Payment does not automatically publish a Featured Token. Admin approval is required.</p></div><div className="panel service-card"><TrendingUp/><h3>Clear promotional placement</h3><p className="muted">Featured visibility is labelled and does not alter organic rankings, prices or trading volume.</p></div></div>
 </div></Shell>;
}
