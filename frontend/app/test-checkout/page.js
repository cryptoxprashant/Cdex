"use client";

import { useState } from "react";
import Shell from "../shared/Shell";
import CommerceOrderButton from "../shared/CommerceOrderButton";

export default function TestCheckoutPage() {
  const [confirmed, setConfirmed] = useState(false);
  return <Shell active="advertising"><main className="page-wrap">
    <div className="eyebrow">THE CDEX · STAGING PAYMENT TEST</div>
    <h1>Temporary $10 USDT checkout</h1>
    <p className="subtitle">Solana mainnet · USDT SPL · one-time test invoice. This is a payment-verification test only; it does not purchase advertising or activate a paid placement.</p>
    <section className="panel form-panel">
      <div className="order-total"><span>Test amount · Solana</span><strong>10.00 USDT</strong></div>
      <p className="muted">Connect the same Solana wallet that holds your USDT. Your wallet signs a login message only; it will not automatically transfer funds.</p>
      <form id="cdex-test-checkout-form" onSubmit={e=>e.preventDefault()}>
        <div className="form-grid">
          <label>Project / token name<input required defaultValue="CDEX payment test" placeholder="Project or token name"/></label>
          <label>Contact email<input type="email" required placeholder="you@example.com"/></label>
        </div>
        <label style={{display:"flex",gap:10,alignItems:"center",marginTop:14}}>
          <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required />
          I understand this is a real $10 USDT transfer on Solana mainnet, not a simulated payment.
        </label>
        <div style={{marginTop:14}}>
          {confirmed
            ? <CommerceOrderButton productCode="test_checkout_10" formId="cdex-test-checkout-form" paymentNetwork="solana" label="Connect Solana wallet and create 10 USDT invoice"/>
            : <button type="button" className="wallet-btn" disabled>Confirm the real 10 USDT test transfer to continue</button>}
        </div>
      </form>
      {!confirmed && <p className="payment-warning">Tick the confirmation box before creating the invoice.</p>}
    </section>
    <p className="muted" style={{marginTop:12}}>Only pay the exact amount and receiving address shown on the newly generated invoice. The invoice expires after 30 minutes. Never reuse an old transaction signature.</p>
  </main></Shell>;
}
