"use client";
import Shell from "../shared/Shell";
import CommerceOrderButton from "../shared/CommerceOrderButton";
import {useState,useEffect} from "react";
import {ArrowUpRight,ShieldCheck,UploadCloud,Megaphone,Clock3,Image as ImageIcon,Copy,Wallet,CheckCircle2} from "lucide-react";

const networks=["Ethereum","BNB Chain","Solana","Base","Polygon","Arbitrum","Avalanche","Optimism","Sonic","Tron","Robinhood Chain","Sui","TON","Aptos","Sei","zkSync Era","Linea","Scroll","Mantle","Berachain"];
const paymentMethods=[
 {id:"ethereum",name:"Ethereum",standard:"USDT · ERC-20",asset:"USDT",address:"0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E"},
 {id:"bsc",name:"BNB Smart Chain",standard:"BSC-USD · BEP-20",asset:"BSC-USD",address:"0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E"},
 {id:"polygon",name:"Polygon",standard:"USDT0 · Polygon",asset:"USDT0",address:"0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E"},
 {id:"solana",name:"Solana",standard:"USDT · SPL",asset:"USDT",address:"A8jr1iTkWxXTdN6WYv1Unt3J7se27K2FoLGw8JUfg7un"},

];
const bannerPlans=[{name:"24 hours",price:99,days:1},{name:"3 days",price:199,days:3}];
const premiumBanner={name:"15 days",price:599,days:15};
const boosts=[{name:"24 hours",price:20},{name:"3 days",price:50},{name:"7 days",price:100},{name:"30 days",price:250}];

export default function Advertising(){
 const [kind,setKind]=useState("scrolling");
 const [bannerPlan,setBannerPlan]=useState("0");
 const [boostPlan,setBoostPlan]=useState("24 hours");
 const [paymentNetwork,setPaymentNetwork]=useState("ethereum");
 const [premiumTier,setPremiumTier]=useState("1");
 const [fileName,setFileName]=useState("");
 const [txHash,setTxHash]=useState("");
 const [bannerCapacity,setBannerCapacity]=useState(null);
 const [waitEmail,setWaitEmail]=useState("");
 const [waitProject,setWaitProject]=useState("");
 const [waitSymbol,setWaitSymbol]=useState("");
 const [waitBusy,setWaitBusy]=useState(false);
 const [waitMessage,setWaitMessage]=useState("");
 useEffect(()=>{let live=true; fetch((process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com")+"/api/commerce/banner-capacity",{cache:"no-store"}).then(r=>{if(!r.ok)throw new Error("Availability check failed");return r.json()}).then(data=>{if(live)setBannerCapacity(data)}).catch(()=>{if(live)setBannerCapacity({unavailable:true})});return()=>{live=false}},[]);
 async function joinWaitlist(e){e.preventDefault();setWaitBusy(true);setWaitMessage("");try{const response=await fetch((process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-staging.onrender.com")+"/api/commerce/banner-waitlist",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contact_email:waitEmail,project_name:waitProject,token_symbol:waitSymbol,product_code:kind==="premium_banner"?"banner_premium_15d":bannerPlan==="1"?"banner_standard_3d":"banner_standard_1d"})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Unable to join the waiting list");setWaitMessage(data.already_joined?"This email is already on the waiting list.":`You’re on the waiting list. Position: ${data.position||"confirmed"}. No payment has been taken.`)}catch(error){setWaitMessage(error.message)}finally{setWaitBusy(false)}}
 const [submitted,setSubmitted]=useState(false);
 const selectedBanner=bannerPlans[Number(bannerPlan)];
 const selectedBoost=boosts.find(x=>x.name===boostPlan);
 const selectedPayment=paymentMethods.find(x=>x.id===paymentNetwork);
 const premiumPrice=({"1":299,"2":499,"3":699})[premiumTier];
 const price=kind==="test"?10:kind==="scrolling"?selectedBanner.price:kind==="premium_banner"?premiumBanner.price:kind==="booster"?selectedBoost.price:premiumPrice;
 const productLabel=kind==="test"?"STAGING TEST ONLY · Scrolling banner":kind==="scrolling"?"Scrolling banner":kind==="premium_banner"?"Premium scrolling banner":kind==="booster"?"Token Booster":"Premium Token Information";
 const productCode=kind==="test"?"test_banner_10":kind==="scrolling"?(bannerPlan==="0"?"banner_standard_1d":"banner_standard_3d"):kind==="premium_banner"?"banner_premium_15d":kind==="booster"?(boostPlan==="24 hours"?"booster_1d":boostPlan==="3 days"?"booster_3d":boostPlan==="7 days"?"booster_7d":"booster_30d"):`premium_info_${premiumTier}`;
 async function copyAddress(){
  try{await navigator.clipboard.writeText(selectedPayment.address);window.alert("Wallet address copied");}
  catch{window.alert("Copy is unavailable. Please select and copy the wallet address.");}
 }
 function submit(e){e.preventDefault();setSubmitted(true);}
 return <Shell active="advertising"><div className="page-wrap cdex-advertising-page">
  <style jsx global>{`
   .cdex-advertising-page{width:min(1380px,100%);padding:20px 24px 30px}
   .cdex-advertising-page .subtitle{margin-bottom:14px}
   .cdex-advertising-page .ad-banner{min-height:142px;padding:17px 22px;border-radius:7px}
   .cdex-advertising-page .ad-banner>div:first-child{max-width:620px}
   .cdex-advertising-page .ad-banner h2{font-size:19px;line-height:1.2;margin:7px 0}
   .cdex-advertising-page .ad-banner p{font-size:10px;line-height:1.45;margin:0 0 10px}
   .cdex-advertising-page .ad-banner .wallet-btn{padding:7px 10px;font-size:10px}
   .cdex-advertising-page .ad-art{width:150px;height:100px;font-size:27px}
   .cdex-advertising-page .ad-orbit.one{width:145px;height:58px}
   .cdex-advertising-page .ad-orbit.two{width:110px;height:90px}
   .cdex-advertising-page .pricing-grid{gap:10px;margin:14px 0}
   .cdex-advertising-page .price-card{padding:13px 15px;border-radius:6px}
   .cdex-advertising-page .price-card>strong{font-size:25px;margin:8px 0 2px}
   .cdex-advertising-page .price-card>p{font-size:10px;margin:3px 0}
   .cdex-advertising-page .price-card ul{padding:6px 0 0;margin:7px 0 0}
   .cdex-advertising-page .price-card li{font-size:9px;margin:6px 0;gap:6px}
   .cdex-advertising-page>.panel{padding:14px 16px;margin-top:10px!important}
   .cdex-advertising-page>.panel h2,.cdex-advertising-page .form-panel h2{font-size:13px}
   .cdex-advertising-page .form-panel{margin-top:10px}
   .cdex-advertising-page .form-panel form{margin-top:12px}
   .cdex-advertising-page .form-grid{gap:9px 12px}
   .cdex-advertising-page .form-panel label{gap:5px;margin-bottom:9px}
   .cdex-advertising-page .form-panel input,.cdex-advertising-page .form-panel select,.cdex-advertising-page .form-panel textarea{padding:8px;font-size:10px}
   .cdex-advertising-page .payment-panel{margin:12px 0;padding:13px}
   .cdex-advertising-page .bottom-grid{gap:10px;margin-top:10px}
   .cdex-advertising-page .service-card{padding:14px}
   @media(max-width:1050px){.cdex-advertising-page{padding:18px 16px 26px}.cdex-advertising-page .ad-art{width:120px}}
   @media(max-width:720px){.cdex-advertising-page{padding:18px 12px 24px}.cdex-advertising-page .ad-banner{min-height:0;padding:16px}.cdex-advertising-page .ad-banner h2{font-size:17px}.cdex-advertising-page .pricing-grid{grid-template-columns:1fr;gap:8px}.cdex-advertising-page .price-card{padding:12px 14px}.cdex-advertising-page .bottom-grid{grid-template-columns:1fr}.cdex-advertising-page .form-grid{grid-template-columns:1fr}}
  `}</style>
  <div className="eyebrow">PROJECT SERVICES / ADVERTISING</div><h1>Advertise on THE CDEX</h1>
  <p className="subtitle">Promote your project to users discovering on-chain markets across our 20-network target ecosystem.</p>
  <div className="ad-banner"><div><span className="ad-tag">THE CDEX PROMOTIONS</span><h2>Put your project in front of active market explorers.</h2><p>Choose a scrolling banner, Premium Token Information listing or Token Booster. All paid promotional placements are clearly identified.</p><a href="#order" className="wallet-btn">Create advertising order <ArrowUpRight size={15}/></a></div><div className="ad-art"><div className="ad-orbit one"/><div className="ad-orbit two"/><span>CDEX</span></div></div>
  <div className="pricing-grid">
   <div className="panel price-card"><span className="tier-label">SCROLLING BANNER</span><strong>99<small> USDT</small></strong><p>24-hour banner placement</p><ul><li><Clock3 size={15}/>One day</li><li><ImageIcon size={15}/>Banner artwork and destination link</li></ul></div>
   <div className="panel price-card"><span className="tier-label">SCROLLING BANNER</span><strong>199<small> USDT</small></strong><p>Three-day banner placement</p><ul><li><Clock3 size={15}/>Three days</li><li><ImageIcon size={15}/>Banner artwork and destination link</li></ul></div>
   <div className="panel price-card"><span className="tier-label">PREMIUM SCROLLING BANNER</span><strong>599<small> USDT</small></strong><p>15-day premium banner placement</p><ul><li><Clock3 size={15}/>Fifteen days</li><li><ImageIcon size={15}/>Premium banner placement and destination link</li></ul></div>
   <div className="panel price-card"><span className="tier-label">PREMIUM TOKEN INFORMATION</span><strong>299<small> USDT</small></strong><p>One token information space</p><ul><li><ShieldCheck size={15}/>Verified project information and official links</li><li><ImageIcon size={15}/>Displayed on the relevant Coin Details page</li></ul></div>
  </div>
  <section className="panel" style={{marginTop:14}}><h2>Premium Token Information packages</h2><p className="muted">A dedicated information space on each token's Coin Details page. Only the token owner or a verified authorized representative may submit or update project details. Approval is separate from payment.</p><div className="boost-grid"><div className="boost-option"><b>299 USDT</b><span>1 token</span></div><div className="boost-option"><b>499 USDT</b><span>2 tokens</span></div><div className="boost-option"><b>699 USDT</b><span>3 tokens</span></div></div></section>
  <section className="panel" style={{marginTop:14}}><h2>Token Booster</h2><p className="muted">Paid featured visibility, visibly labelled BOOSTED. Boosts do not change organic market rankings, prices or trading volume.</p><div className="boost-grid">{boosts.map(x=><button type="button" key={x.name} className={boostPlan===x.name?"boost-option selected":"boost-option"} onClick={()=>{setBoostPlan(x.name);setKind("booster")}}><b>{x.price} USDT</b><span>{x.name}</span></button>)}</div></section>
  {bannerCapacity?.full&&<section className="panel" style={{marginTop:14,border:"1px solid #d49b3d"}}><h2>All 3 banner slots are currently reserved</h2><p className="muted">Join the banner waiting list. No wallet connection or payment is required. We’ll contact you when a slot becomes available.</p><form onSubmit={joinWaitlist} className="form-grid"><label>Project name<input required value={waitProject} onChange={e=>setWaitProject(e.target.value)} placeholder="Project or token name"/></label><label>Token symbol<input required value={waitSymbol} onChange={e=>setWaitSymbol(e.target.value.toUpperCase())} placeholder="e.g. CDEX"/></label><label>Contact email<input required type="email" value={waitEmail} onChange={e=>setWaitEmail(e.target.value)} placeholder="you@project.com"/></label><button className="wallet-btn" type="submit" disabled={waitBusy}>{waitBusy?"Joining…":"Join Waiting List"}</button></form>{waitMessage&&<p className="muted" role="status">{waitMessage}</p>}</section>}
  {bannerCapacity?.unavailable&&<p className="muted" role="status">Banner availability could not be checked right now. Please try again shortly.</p>}
  <section className="panel form-panel" id="order"><h2>Advertising order form</h2><p className="muted">Enter your project details and choose the service.</p>
   <form id="cdex-ad-order-form" onSubmit={e=>e.preventDefault()}>
    <div className="form-grid">
     <label>Advertising product<select value={kind} onChange={e=>setKind(e.target.value)}><option value="scrolling">Scrolling banner advertising</option><option value="premium_banner">Premium scrolling banner — 15 days / 599 USDT</option><option value="premium">Premium Token Information</option><option value="booster">Token Booster</option></select></label>
     {kind==="test"?<label>Test package<input value="STAGING TEST ONLY — 10 USDT — Ethereum" readOnly/></label>:kind==="scrolling"?<label>Banner duration<select value={bannerPlan} onChange={e=>setBannerPlan(e.target.value)}><option value="0">24 hours — 99 USDT</option><option value="1">3 days — 199 USDT</option></select></label>:kind==="premium_banner"?<label>Premium banner duration<input value="15 days — 599 USDT" readOnly/></label>:kind==="booster"?<label>Booster duration<select value={boostPlan} onChange={e=>setBoostPlan(e.target.value)}>{boosts.map(x=><option key={x.name} value={x.name}>{x.name} — {x.price} USDT</option>)}</select></label>:<label>Premium information package<select value={premiumTier} onChange={e=>setPremiumTier(e.target.value)}><option value="1">1 token — 299 USDT</option><option value="2">2 tokens — 499 USDT</option><option value="3">3 tokens — 699 USDT</option></select></label>}
     <label>Project / token name<input required placeholder="Project or token name"/></label>
     <label>Token symbol<input required name="token_symbol" placeholder="e.g. CDEX" maxLength={20}/></label>
     <label>Blockchain network<select required defaultValue=""><option value="" disabled>Select token network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
     <label>Token contract address<input placeholder="Token contract address"/></label>
     {kind==="premium"&&Number(premiumTier)>=2&&<label>Additional token 2 network<select defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>}
     {kind==="premium"&&Number(premiumTier)>=2&&<label>Additional token 2 contract address<input placeholder="Second token contract address"/></label>}
     {kind==="premium"&&Number(premiumTier)>=3&&<label>Additional token 3 network<select defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>}
     {kind==="premium"&&Number(premiumTier)>=3&&<label>Additional token 3 contract address<input placeholder="Third token contract address"/></label>}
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
    <label className="upload-control"><span>Upload banner image / project artwork</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>setFileName(e.target.files?.[0]?.name||"")}/><small>{fileName||"PNG, JPG, WEBP or GIF · maximum 5 MB. Upload begins after wallet verification."}</small></label>
    <div className="payment-panel">
     <div className="eyebrow">PAYMENT METHOD</div><h3>Pay with the supported stablecoin</h3><p className="muted">Choose the network your wallet will use to sign in and receive a payment invoice.</p>
     <div className="payment-network-grid">{paymentMethods.map(method=><button type="button" key={method.id} className={paymentNetwork===method.id?"payment-network selected":"payment-network"} onClick={()=>setPaymentNetwork(method.id)}><b>{method.name}</b><span>{method.standard}</span></button>)}</div>
     <p className="payment-warning">A payment invoice is issued only after your wallet is authenticated. Check the network, token, amount, receiver address and expiry before sending funds. Payment verification is followed by separate admin approval.</p>
    </div>
    <div className="order-total"><span>{productLabel} · {kind==="test"?"Ethereum":selectedPayment.name}</span><strong>{price} {selectedPayment.asset}</strong></div>
    <CommerceOrderButton productCode={productCode} formId="cdex-ad-order-form" paymentNetwork={paymentNetwork} label="Connect wallet and submit order"/> 
    {submitted&&<div className="notice warning" role="status">Order preview only. Payment checkout remains disabled until verification is complete.</div>}
   </form>
  </section>
  <div className="bottom-grid"><div className="panel service-card"><ShieldCheck/><h3>Verification before publication</h3><p>Project ownership or authorized representative checks are required before token information and links are approved.</p></div><div className="panel service-card"><UploadCloud/><h3>Artwork and social links</h3><p>Provide banner artwork, project description, website, destination URL, X, Telegram, Discord and other official links.</p></div></div>
 </div></Shell>
}
