"use client";

import { useState } from "react";
import Shell from "../shared/Shell";
import CommerceOrderButton from "../shared/CommerceOrderButton";
import { Check, ShieldCheck } from "lucide-react";

const networks = ["Ethereum","BNB Chain","Solana","Base","Polygon","Arbitrum","Avalanche","Optimism","Sonic","Tron","Robinhood Chain","Sui","TON","Aptos","Sei","zkSync Era","Linea","Scroll","Mantle","Berachain"];
const tiers = [["Single Token","299","1 token"],["Dual Token","499","2 tokens"],["Triple Token","699","3 tokens"]];

export default function Premium() {
  const [tier, setTier] = useState("1");
  const [paymentNetwork, setPaymentNetwork] = useState("ethereum");
  return <Shell active="premium"><div className="page-wrap">
    <div className="eyebrow">PROJECT SERVICES / PREMIUM</div>
    <h1>Premium Project Membership</h1>
    <p className="subtitle">Submit verified token information and official project links for the selected number of tokens.</p>
    <div className="pricing-grid">{tiers.map(([name,price,desc])=><div className="panel price-card" key={name}>
      <span className="tier-label">{name}</span><strong>{price}<small> USDT</small></strong><p>{desc} · one-time project update package</p>
      <ul>{["Project information submission","Website and social links","Owner / authorized representative verification","Approved links displayed on relevant Coin Details pages"].map(x=><li key={x}><Check size={15}/>{x}</li>)}</ul>
    </div>)}</div>

    <section className="panel form-panel" style={{ marginTop: 16, borderColor: "#d69b36" }}>
      <div className="eyebrow">STAGING ONLY · PAYMENT VERIFICATION</div>
      <h2>Temporary 10 USDT checkout test</h2>
      <p className="muted">Use this separate Solana checkout only for the current payment-verification test. It does not buy Premium membership or change the 299 / 499 / 699 USDT plans.</p>
      <a className="wallet-btn" href="/test-checkout" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Open 10 USDT Solana test checkout</a>
    </section>

    <section className="panel form-panel" style={{ marginTop: 16 }}>
      <h2>Submit Premium Token Information order</h2>
      <p className="muted">Only the token owner or a verified authorized representative may publish project information. Authorization is checked separately from payment, and payment alone does not guarantee publication.</p>
      <form id="cdex-premium-order-form" onSubmit={e=>e.preventDefault()}>
        <div className="form-grid">
          <label>Premium information package<select value={tier} onChange={e=>setTier(e.target.value)}>
            <option value="1">1 token — 299 USDT</option><option value="2">2 tokens — 499 USDT</option><option value="3">3 tokens — 699 USDT</option>
          </select></label>
          <label>Project / token name<input required placeholder="Project or token name"/></label>
          <label>Blockchain network<select required defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
          <label>Token contract address<input required placeholder="Token contract address"/></label>
          {Number(tier)>=2&&<>
            <label>Additional token 2 network<select required defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
            <label>Additional token 2 contract address<input required placeholder="Second token contract address"/></label>
          </>}
          {Number(tier)>=3&&<>
            <label>Additional token 3 network<select required defaultValue=""><option value="" disabled>Select network</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
            <label>Additional token 3 contract address<input required placeholder="Third token contract address"/></label>
          </>}
          <label>Contact email<input type="email" required placeholder="you@project.com"/></label>
          <label>Website URL<input type="url" placeholder="https://project.com"/></label>
          <label>X / Twitter URL<input type="url" placeholder="https://x.com/..."/></label>
          <label>Telegram URL<input type="url" placeholder="https://t.me/..."/></label>
          <label>Discord URL<input type="url" placeholder="https://discord.gg/..."/></label>
          <label>Other social links<input placeholder="YouTube, Medium, GitHub…"/></label>
        </div>
        <label>Project description<textarea rows="4" placeholder="Project overview and official information"/></label>
        <div className="panel" style={{ marginTop: 14 }}>
          <div className="eyebrow">PAYMENT NETWORK</div>
          <label>Wallet network<select value={paymentNetwork} onChange={e=>setPaymentNetwork(e.target.value)}>
            <option value="ethereum">Ethereum · USDT</option><option value="bsc">BNB Smart Chain · BSC-USD</option>
            <option value="polygon">Polygon · USDT0</option><option value="solana">Solana · USDT SPL</option>
            <option value="avalanche">Avalanche C-Chain · USDT</option>
          </select></label>
          <p className="payment-warning">Checkout is disabled while transaction verification is tested. Do not send funds. You can submit the project order for review without payment.</p>
        </div>
        <div className="order-total"><span>Premium Token Information · {tier} token(s)</span><strong>{({"1":299,"2":499,"3":699})[tier]} USDT</strong></div>
        <CommerceOrderButton productCode={`premium_info_${tier}`} formId="cdex-premium-order-form" paymentNetwork={paymentNetwork} label="Connect wallet and submit Premium order"/>
      </form>
    </section>
    <div className="notice warning" style={{ marginTop: 14 }}><ShieldCheck size={18}/> Orders require independent ownership or authorization verification and admin approval. No live payment is accepted yet.</div>
  </div></Shell>;
}
