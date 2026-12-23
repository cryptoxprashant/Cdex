"use client";

import { useState } from "react";
import Shell from "../shared/Shell";
import CommerceOrderButton from "../shared/CommerceOrderButton";
import { Check, ShieldCheck } from "lucide-react";
import ProjectInformationFields, { PaymentNetworkSelector } from "../shared/ProjectInformationFields";

const tiers = [["Single Token","299","1 token"],["Dual Token","499","2 tokens"],["Triple Token","699","3 tokens"]];

export default function Premium() {
  const [tier, setTier] = useState("1");
  const [paymentNetwork, setPaymentNetwork] = useState("ethereum");
  return <Shell active="premium"><div className="page-wrap cdex-premium-page">
    <style jsx global>{`
      .cdex-premium-page .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
      .cdex-premium-page label{display:flex;flex-direction:column;gap:6px;font-size:11px;color:#b9c5d4}
      .cdex-premium-page input,.cdex-premium-page select,.cdex-premium-page textarea{width:100%;padding:9px;background:#0a111c;color:#eef3fa;border:1px solid #2b394d;border-radius:5px;font-size:12px}
      .cdex-premium-page input[type=file]{padding:7px;color:#aebbd0}
      .cdex-premium-page .cdex-token-information{grid-column:1/-1}
      .cdex-premium-page .payment-panel{padding:14px;background:#101a29;border:1px solid #28364a;border-radius:7px}
      .cdex-premium-page .payment-network-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
      .cdex-premium-page .payment-network{padding:10px;border:1px solid #2b394d;background:#0b1421;color:#eaf0f7;border-radius:5px;text-align:left;cursor:pointer}
      .cdex-premium-page .payment-network.selected{border-color:#d3ad58;background:#172438}
      .cdex-premium-page .payment-network span{display:block;font-size:10px;color:#94a3b8;margin-top:4px}
      @media(max-width:620px){.cdex-premium-page .form-grid,.cdex-premium-page .payment-network-grid,.cdex-premium-page .cdex-token-information{grid-template-columns:1fr!important}}
    `}</style>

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
        <div className="panel payment-panel" style={{ marginTop: 14 }}>
          <div className="eyebrow">PAYMENT METHOD</div>
          <h3>Pay with supported stablecoin</h3>
          <p className="muted">Select one of the four enabled payment networks.</p>
          <PaymentNetworkSelector value={paymentNetwork} onChange={setPaymentNetwork}/>
          <p className="payment-warning">Checkout is disabled while transaction verification is tested. Do not send funds. You can submit the project order for review without payment.</p>
        </div>
        <div className="order-total"><span>Premium Token Information · {tier} token(s)</span><strong>{({"1":299,"2":499,"3":699})[tier]} USDT</strong></div>
        <CommerceOrderButton productCode={`premium_info_${tier}`} formId="cdex-premium-order-form" paymentNetwork={paymentNetwork} label="Connect wallet and submit Premium order"/>
      </form>
    </section>
    <div className="notice warning" style={{ marginTop: 14 }}><ShieldCheck size={18}/> Orders require independent ownership or authorization verification and admin approval. No live payment is accepted yet.</div>
  </div></Shell>;
}
