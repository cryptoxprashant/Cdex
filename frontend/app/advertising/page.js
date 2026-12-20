"use client";
import Shell from "../shared/Shell";
import { ArrowUpRight, ShieldCheck, UploadCloud, MessageCircle, Megaphone, Clock3 } from "lucide-react";

const networks = ["Ethereum", "BNB Chain", "Polygon", "Solana", "Tron"];

export default function Advertising() {
  return <Shell active="advertising"><div className="page-wrap">
    <div className="eyebrow">PROJECT SERVICES / PAYMENTS</div>
    <h1>Community & Token Advertising</h1>
    <p className="subtitle">Choose a CDEX service and review its payment terms before checkout.</p>
    <div className="pricing-grid">
      <section className="panel price-card">
        <div className="tier-label"><MessageCircle size={15}/> COMMUNITY MEMBERSHIP</div>
        <strong>200<small> USDT</small></strong>
        <p>30 days of private CDEX Community access.</p>
        <ul>
          <li><ShieldCheck size={15}/> Read member-only discussions</li>
          <li><ShieldCheck size={15}/> Post and reply while membership is active</li>
          <li><ShieldCheck size={15}/> Access token-specific community rooms</li>
        </ul>
        <button className="outline-btn" disabled>Checkout integration pending</button>
      </section>
      <section className="panel price-card featured-price">
        <div className="tier-label"><Megaphone size={15}/> TOKEN ADVERTISING</div>
        <strong>299<small> USDT</small></strong>
        <p>One-time payment for one token's approved advertising placement.</p>
        <ul>
          <li><ShieldCheck size={15}/> One token / project placement</li>
          <li><ShieldCheck size={15}/> Approved information shown on its Coin Details page</li>
          <li><Clock3 size={15}/> No monthly or annual renewal</li>
          <li><ShieldCheck size={15}/> Remains displayed until the token is dissolved, subject to CDEX listing and content rules</li>
        </ul>
        <button className="outline-btn" disabled>Checkout integration pending</button>
      </section>
    </div>
    <section className="panel form-panel">
      <h2>Submit token advertising details</h2>
      <p className="muted">Prepare your project information for review. Payment and submission processing are not active in this preview.</p>
      <form onSubmit={e=>{e.preventDefault();alert("Advertising submission is not connected yet. No details or payment were submitted.");}}>
        <div className="form-grid">
          <label>Project / token name<input required placeholder="Project name"/></label>
          <label>Network<select required defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
          <label>Token contract address<input required placeholder="Token contract address"/></label>
          <label>Official website<input type="url" placeholder="https://"/></label>
          <label>Contact email<input type="email" required placeholder="you@project.com"/></label>
          <label>Official social links<input placeholder="X, Telegram, Discord…"/></label>
        </div>
        <label>Project description<textarea rows="4" placeholder="Describe the project and what should appear on the Coin Details page"/></label>
        <div className="notice warning"><ShieldCheck size={17}/> Project ownership or representative authorization will be checked before advertising is approved and displayed.</div>
        <button className="wallet-btn" type="submit">Submit for review <ArrowUpRight size={15}/></button>
      </form>
    </section>
    <div className="bottom-grid">
      <div className="panel service-card"><ShieldCheck/><h3>Five payment networks planned</h3><p>Ethereum, BNB Chain, Polygon, Solana and Tron. Checkout will show the supported USDT option for the selected network.</p></div>
      <div className="panel service-card"><UploadCloud/><h3>Approval before display</h3><p>Advertising is not published automatically after payment. CDEX reviews token details, links and authorization first.</p></div>
    </div>
  </div></Shell>;
}
