"use client";

import Shell from "../shared/Shell";
import Link from "next/link";
import { Star, ShieldCheck, TrendingUp, Globe2, Zap, Crown, ArrowRight, CheckCircle2 } from "lucide-react";

const featuredPlans = [
  {tier:"front",code:"front_featured_1d",name:"Front Display · 1 Day",duration:"24 hours",price:199,detail:"One of 14 high-visibility positions",accent:"cyan"},
  {tier:"front",code:"front_featured_3d",name:"Front Display · 3 Days",duration:"3 days",price:399,detail:"One of 14 high-visibility positions",accent:"blue"},
  {tier:"front",code:"front_featured_7d",name:"Front Display · 7 Days",duration:"7 days",price:799,detail:"One of 14 high-visibility positions",accent:"violet"},
  {tier:"extended",code:"extended_featured_1d",name:"Extended List · 1 Day",duration:"24 hours",price:49,detail:"Unlimited dropdown placement",accent:"cyan"},
  {tier:"extended",code:"extended_featured_3d",name:"Extended List · 3 Days",duration:"3 days",price:99,detail:"Unlimited dropdown placement",accent:"blue"},
  {tier:"extended",code:"extended_featured_7d",name:"Extended List · 7 Days",duration:"7 days",price:199,detail:"Unlimited dropdown placement",accent:"violet"}
];
const tokenPackages=[["1","Single Token",299],["2","Two Tokens",499],["3","Three Tokens",699]];
export default function Advertising(){
 const orderLink=(code)=>"/advertising/order?product="+encodeURIComponent(code);
 const premiumLink=(tier)=>"/advertising/order?product=premium_info_"+tier;
 return <Shell active="advertising"><div className="page-wrap cdex-advertising-page">
  <style jsx global>{`
   .cdex-advertising-page{width:min(1320px,100%);padding:22px 24px 48px;color:#edf5ff}
   .cdex-advertising-page .muted{color:#a6b7cc}
   .cdex-advertising-page .ad-hero{position:relative;overflow:hidden;text-align:center;padding:64px 24px 48px;border:1px solid #164768;border-radius:16px;background:radial-gradient(ellipse at 10% 15%,rgba(0,177,255,.28),transparent 42%),radial-gradient(ellipse at 90% 5%,rgba(106,76,255,.22),transparent 38%),linear-gradient(125deg,#071b30 0%,#071321 52%,#080c19 100%);box-shadow:0 18px 55px rgba(0,0,0,.22)}
   .cdex-advertising-page .hero-kicker{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border:1px solid #286080;background:#09253b;border-radius:999px;color:#7ee4ff;font-size:10px;font-weight:800;letter-spacing:.14em}
   .cdex-advertising-page .ad-hero h1{font-size:clamp(30px,4vw,52px);line-height:1.08;letter-spacing:-.04em;margin:18px 0 12px;font-weight:850;background:linear-gradient(90deg,#fff 15%,#8be6ff 52%,#b8a8ff 88%);-webkit-background-clip:text;background-clip:text;color:transparent}
   .cdex-advertising-page .hero-copy{max-width:680px;margin:0 auto;color:#b9cce0;font-size:14px;line-height:1.7}
   .cdex-advertising-page .hero-cta{display:inline-flex;align-items:center;gap:9px;margin-top:22px;padding:12px 22px;border-radius:8px;background:linear-gradient(100deg,#05a9d9,#4268f5 58%,#8057ed);color:white;text-decoration:none;font-size:12px;font-weight:800;box-shadow:0 8px 25px rgba(29,135,229,.28)}
   .cdex-advertising-page .hero-cta:hover{filter:brightness(1.12);transform:translateY(-1px)}
   .cdex-advertising-page .hero-trust{display:flex;justify-content:center;gap:18px;flex-wrap:wrap;margin-top:20px;color:#8fa8c1;font-size:10px}
   .cdex-advertising-page .hero-trust span{display:inline-flex;align-items:center;gap:6px}
   .cdex-advertising-page .section-intro{text-align:center;max-width:740px;margin:42px auto 22px}
   .cdex-advertising-page .section-intro h2{font-size:23px;margin:0 0 8px;color:#f4f8ff}
   .cdex-advertising-page .section-intro p{font-size:12px;line-height:1.7;color:#9eb1c8}
   .cdex-advertising-page .package-section{margin-top:24px;padding:22px;border:1px solid #243d58;border-radius:13px;background:linear-gradient(145deg,rgba(14,29,48,.96),rgba(8,17,30,.96))}
   .cdex-advertising-page .section-heading{display:flex;align-items:center;gap:10px;margin-bottom:5px}
   .cdex-advertising-page .section-heading h2{font-size:17px;margin:0;color:#f4f8ff}
   .cdex-advertising-page .section-sub{font-size:11px;color:#9eb1c8;margin:4px 0 16px}
   .cdex-advertising-page .pricing-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:16px 0 2px}
   .cdex-advertising-page .price-card{position:relative;display:flex;flex-direction:column;min-height:176px;padding:17px;border:1px solid #29435f;border-radius:10px;background:linear-gradient(145deg,#10233a,#0a1626);color:inherit;text-decoration:none;transition:transform .18s,border-color .18s,box-shadow .18s}
   .cdex-advertising-page .price-card:hover{transform:translateY(-3px);border-color:#46c8f4;box-shadow:0 12px 28px rgba(0,155,220,.13)}
   .cdex-advertising-page .price-card .tier-label{font-size:11px;font-weight:800;color:#c5d7eb}
   .cdex-advertising-page .price-card strong{display:block;font-size:30px;letter-spacing:-.04em;margin:11px 0 7px;color:#fff}
   .cdex-advertising-page .price-card small{font-size:11px;letter-spacing:0;color:#9eb5cf}
   .cdex-advertising-page .price-card p{font-size:11px;line-height:1.6;color:#9fb2c8;margin:0 0 14px}
   .cdex-advertising-page .price-card .card-cta{display:inline-flex;align-items:center;gap:7px;margin-top:auto;color:#6edbff;font-size:11px;font-weight:800}
   .cdex-advertising-page .token-card{background:linear-gradient(145deg,#102d3b,#0c1b2b);border-color:#1d5969}
   .cdex-advertising-page .token-card:nth-child(2){background:linear-gradient(145deg,#17294a,#0c1b30);border-color:#344f87}
   .cdex-advertising-page .token-card:nth-child(3){background:linear-gradient(145deg,#2b234c,#151a32);border-color:#55438a}
   .cdex-advertising-page .front-card:nth-child(1){border-top:2px solid #36c9e9}
   .cdex-advertising-page .front-card:nth-child(2){border-top:2px solid #568cff}
   .cdex-advertising-page .front-card:nth-child(3){border-top:2px solid #a17cff}
   .cdex-advertising-page .extended-card{background:linear-gradient(145deg,#102d30,#0b1c28);border-color:#28615c}
   .cdex-advertising-page .lifetime-card{display:grid;grid-template-columns:1.3fr .7fr;align-items:center;gap:20px;padding:24px;border:1px solid #8b6b34;border-radius:12px;background:radial-gradient(ellipse at 85% 20%,rgba(246,185,73,.16),transparent 45%),linear-gradient(110deg,#302512,#171a25 72%);color:#fff;text-decoration:none;transition:transform .18s,border-color .18s}
   .cdex-advertising-page .lifetime-card:hover{transform:translateY(-2px);border-color:#ffd47c}
   .cdex-advertising-page .lifetime-price{font-size:36px;font-weight:900;color:#ffd47c;letter-spacing:-.04em}
   .cdex-advertising-page .lifetime-copy{font-size:12px;line-height:1.7;color:#e5d7b9}
   .cdex-advertising-page .lifetime-action{text-align:right;color:#ffda8c;font-size:12px;font-weight:800}
   .cdex-advertising-page .how-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:16px}
   .cdex-advertising-page .how-card{padding:18px;border:1px solid #253d56;border-radius:10px;background:#0d1a2a}
   .cdex-advertising-page .how-card b{display:block;margin:9px 0 5px;font-size:12px;color:#eaf4ff}
   .cdex-advertising-page .how-card p{font-size:11px;line-height:1.65;color:#9eb1c8;margin:0}
   .cdex-advertising-page .bottom-cta{text-align:center;margin:34px 0 10px;padding:30px 20px;border-radius:13px;border:1px solid #285070;background:radial-gradient(ellipse at 50% 0%,rgba(22,145,210,.18),transparent 68%),#0b1727}
   .cdex-advertising-page .bottom-cta h2{margin:0 0 8px;font-size:22px}
   .cdex-advertising-page .bottom-cta p{margin:0 auto;max-width:650px;color:#a7bad0;font-size:12px;line-height:1.7}
   @media(max-width:850px){.cdex-advertising-page .pricing-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
   @media(max-width:620px){.cdex-advertising-page{padding:14px 10px 30px}.cdex-advertising-page .ad-hero{padding:42px 16px 34px}.cdex-advertising-page .pricing-grid,.cdex-advertising-page .how-grid{grid-template-columns:1fr}.cdex-advertising-page .package-section{padding:15px}.cdex-advertising-page .lifetime-card{grid-template-columns:1fr}.cdex-advertising-page .lifetime-action{text-align:left}}
  `}</style>

  <section className="ad-hero">
   <div className="hero-kicker"><Globe2 size={13}/> THE CDEX TOKEN MARKETPLACE</div>
   <h1>Token Advertising</h1>
   <p className="hero-copy">Advertise your token on THE CDEX and give your project the visibility it deserves. Reach traders across multiple blockchain networks and put your project in front of the crypto community.</p>
   <a href="#packages" className="hero-cta">Explore packages <ArrowRight size={15}/></a>
   <div className="hero-trust"><span><ShieldCheck size={13}/> Admin-reviewed listings</span><span><Zap size={13}/> Quick crypto checkout</span><span><Globe2 size={13}/> Multi-chain discovery</span></div>
  </section>

  <div className="section-intro">
   <h2>Put your marketing budget to work</h2>
   <p>Showcase your token, highlight your official project information and help traders discover your community. Choose the service that fits your goals.</p>
  </div>

  <section className="package-section" id="packages">
   <div className="section-heading"><Globe2 color="#56d8f5" size={19}/><h2>Update Your Token Information with THE CDEX</h2></div>
   <p className="section-sub">Keep your official token profile accurate and complete. Each token has its own website, social links, description, logo and background image.</p>
   <div className="pricing-grid">{tokenPackages.map(([tier,name,price])=><Link href={premiumLink(tier)} className="price-card token-card" key={tier}><span className="tier-label">{name}</span><strong>{price.toLocaleString("en-US")} <small>USDT</small></strong><p>Independent token profile and official information update.</p><span className="card-cta">Click the link below to fill in the form for quick checkout <ArrowRight size={13}/></span></Link>)}</div>
  </section>

  <section className="package-section">
   <div className="section-heading"><Zap color="#51d9f4" size={19}/><h2>Featured Front Display</h2></div>
   <p className="section-sub">Get one of 14 limited high-visibility positions in the main Featured area. Timed packages expire automatically.</p>
   <div className="pricing-grid">{featuredPlans.filter(plan=>plan.tier==="front").map(plan=><Link href={orderLink(plan.code)} className="price-card front-card" key={plan.code}><span className="tier-label">{plan.name}</span><strong>{plan.price.toLocaleString("en-US")} <small>USDT</small></strong><p>{plan.detail} · {plan.duration}</p><span className="card-cta">Click the link below to fill in the form for quick checkout <ArrowRight size={13}/></span></Link>)}</div>
  </section>

  <section className="package-section">
   <div className="section-heading"><TrendingUp color="#62dfc1" size={19}/><h2>Featured Extended List</h2></div>
   <p className="section-sub">Appear in the Extended List dropdown. Positions are unlimited, with no fixed capacity cap.</p>
   <div className="pricing-grid">{featuredPlans.filter(plan=>plan.tier==="extended").map(plan=><Link href={orderLink(plan.code)} className="price-card extended-card" key={plan.code}><span className="tier-label">{plan.name}</span><strong>{plan.price.toLocaleString("en-US")} <small>USDT</small></strong><p>{plan.detail} · {plan.duration}</p><span className="card-cta">Click the link below to fill in the form for quick checkout <ArrowRight size={13}/></span></Link>)}</div>
  </section>

  <section className="package-section">
   <div className="section-heading"><Crown color="#ffd47c" size={19}/><h2>Lifetime Featured · Premium Placement</h2></div>
   <Link href={orderLink("lifetime_featured")} className="lifetime-card">
    <div><div className="lifetime-price">5,999 <small style={{fontSize:13}}>USDT</small></div><p className="lifetime-copy"><b>Your token will be displayed at the top of the Extended List</b>, above all regular Extended List placements. Lifetime placement with no expiry; it remains visible until an administrator removes it.</p></div>
    <div className="lifetime-action">Click below to fill in the form for quick checkout <ArrowRight size={15}/></div>
   </Link>
  </section>

  <div className="section-intro"><h2>How does it work?</h2><p>A simple process from package selection to publication.</p></div>
  <div className="how-grid">
   <div className="how-card"><Globe2 color="#5bd7f4" size={20}/><b>1. Choose your package</b><p>Select token information updates, Front Display, Extended List or Lifetime Featured.</p></div>
   <div className="how-card"><CheckCircle2 color="#8d9fff" size={20}/><b>2. Fill in the order form</b><p>Enter token details, official links and artwork. Select one of the supported payment networks.</p></div>
   <div className="how-card"><ShieldCheck color="#69dfb9" size={20}/><b>3. Verification &amp; approval</b><p>Payment verification and administrator approval are required before your listing is published.</p></div>
  </div>
  <section className="bottom-cta"><h2>Ready to put your token in the spotlight?</h2><p>Choose the package that matches your goals. Click the link below your selected package to complete your information and continue to quick checkout.</p><a href="#packages" className="hero-cta">Choose your package <ArrowRight size={15}/></a></section>
 </div></Shell>;
}
