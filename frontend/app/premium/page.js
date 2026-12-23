"use client";

import { useState } from "react";
import Shell from "../shared/Shell";
import CommerceOrderButton from "../shared/CommerceOrderButton";
import { Check, ShieldCheck } from "lucide-react";
import ProjectInformationFields from "../shared/ProjectInformationFields";
import { PAYMENT_NETWORKS } from "../shared/ProjectInformationFields";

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

    <section className="panel form-panel" style={{ marginTop: 16 }}>
      <h2>Submit Premium Token Information order</h2>
      <p className="muted">Only the token owner or a verified authorized representative may publish project information. Authorization is checked separately from payment, and payment alone does not guarantee publication.</p>
      <form id="cdex-premium-order-form" onSubmit={e=>e.preventDefault()}>
        <div className="form-grid">
          <label>Premium information package<select value={tier} onChange={e=>setTier(e.target.value)}>
            <option value="1">1 token — 299 USDT</option><option value="2">2 tokens — 499 USDT</option><option value="3">3 tokens — 699 USDT</option>
          </select></label>
          <ProjectInformationFields tier={tier}/>
        </div>
        <div className="panel" style={{ marginTop: 14 }}>
          <div className="eyebrow">PAYMENT NETWORK</div>
          <label>Wallet network<select value={paymentNetwork} onChange={e=>setPaymentNetwork(e.target.value)}>
            {PAYMENT_NETWORKS.map(method=><option key={method.id} value={method.id}>{method.name} · {method.standard}</option>)}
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
