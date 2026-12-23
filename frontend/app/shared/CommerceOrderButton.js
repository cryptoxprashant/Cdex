"use client";

import { useState } from "react";
import { upload } from "@vercel/blob/client";
import { Wallet, ShieldCheck, AlertTriangle, CheckCircle2 } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const CHAINS = {
  ethereum: "0x1", bsc: "0x38", polygon: "0x89", avalanche: "0xa86a"
};

function base58Encode(input) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const bytes = Array.from(input);
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) + BigInt(byte);
  let output = "";
  while (value > 0n) {
    const remainder = Number(value % 58n);
    output = alphabet[remainder] + output;
    value /= 58n;
  }
  return "1".repeat(zeros) + output;
}

export async function post(path, body, session) {
  const response = await fetch(API + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(session ? { Authorization: `Bearer ${session}` } : {}) },
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.error || `Request failed (${response.status})`); error.code = data.code; throw error; }
  return data;
}

export async function connectAndAuthenticate(chain, selectedProvider = null) {
  let wallet, signature, signer;
  if (chain === "solana") {
    const provider = selectedProvider || window.phantom?.solana || window.solana;
    if (!provider?.isPhantom && !provider?.connect) throw new Error("Install or unlock a Solana wallet such as Phantom.");
    const existingKey = provider.publicKey?.toString();
    const connected = existingKey ? { publicKey: provider.publicKey } : await provider.connect();
    wallet = connected.publicKey?.toString() || provider.publicKey?.toString();
    signer = async message => {
      if (!provider.signMessage) throw new Error("This Solana wallet does not support message signing.");
      const signed = await provider.signMessage(new TextEncoder().encode(message), "utf8");
      return base58Encode(signed.signature || signed);
    };
  } else {
    const provider = selectedProvider || window.ethereum;
    if (!provider?.request) throw new Error("Install or unlock MetaMask or another EVM wallet.");
    let accounts = await provider.request({ method: "eth_accounts" });
    if (!accounts?.length) accounts = await provider.request({ method: "eth_requestAccounts" });
    wallet = accounts?.[0];
    const current = await provider.request({ method: "eth_chainId" });
    if (current?.toLowerCase() !== CHAINS[chain]) {
      await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAINS[chain] }] });
    }
    signer = message => provider.request({ method: "personal_sign", params: [message, wallet] });
  }
  if (!wallet) throw new Error("Wallet did not return an address.");
  const challenge = await post("/api/community/challenge", { chain, wallet });
  signature = await signer(challenge.message);
  const verified = await post("/api/community/verify-wallet", { chain, wallet, message: challenge.message, signature });
  if (typeof window !== "undefined") {
    window.localStorage.setItem("cdex_wallet_session", verified.session_token);
    window.localStorage.setItem("cdex_wallet_address", wallet);
    window.localStorage.setItem("cdex_wallet_chain", chain);
    window.dispatchEvent(new Event("cdex-wallet-authenticated"));
  }
  return { wallet, session: verified.session_token };
}

function collectFormDetails(form) {
  const values = {};
  for (const label of form.querySelectorAll("label")) {
    const control = label.querySelector("input, textarea, select");
    if (!control || control.type === "file") continue;
    const key = (label.childNodes[0]?.textContent || "").trim().toLowerCase();
    values[key] = control.value?.trim?.() ?? "";
  }
  const pick = (...parts) => {
    const entry = Object.entries(values).find(([key]) => parts.some(part => key.startsWith(part)));
    return entry?.[1] || "";
  };
  const chainCodes = {
    "ethereum": "ethereum", "bnb chain": "bsc", "solana": "solana", "base": "base",
    "polygon": "polygon", "arbitrum": "arbitrum", "avalanche": "avalanche",
    "optimism": "optimism", "sonic": "fantom", "tron": "tron",
    "robinhood chain": "robinhood", "sui": "sui", "ton": "ton", "aptos": "aptos",
    "sei": "sei", "zksync era": "zksync", "linea": "linea", "scroll": "scroll",
    "mantle": "mantle", "berachain": "berachain"
  };
  const tokenRefs = [];
  for (let index = 1; index <= 3; index++) {
    const networkLabel = index === 1 ? "blockchain network" : `token ${index} blockchain network`;
    const addressLabel = index === 1 ? "token contract address" : `token ${index} contract address`;
    const nameLabel = index === 1 ? "project / token name" : `token ${index} name`;
    const symbolLabel = index === 1 ? "token symbol" : `token ${index} symbol`;
    const networkName = pick(networkLabel).toLowerCase();
    const address = pick(addressLabel);
    const tokenName = pick(nameLabel);
    const tokenSymbol = pick(symbolLabel).toUpperCase();
    if (networkName && address) tokenRefs.push({ chain: chainCodes[networkName] || networkName.replaceAll(" ", "_"), address, token_name: tokenName, token_symbol: tokenSymbol });
  }
  return {
    tokens: tokenRefs,
    project_name: pick("project / token name"),
    token_name: pick("project / token name"),
    token_symbol: pick("token symbol").toUpperCase(),
    contact_email: pick("contact email"),
    token_chain: chainCodes[pick("blockchain network").toLowerCase()] || pick("blockchain network").toLowerCase().replaceAll(" ", "_"),
    token_address: pick("token contract address"),
    website_url: pick("website url"),
    destination_url: pick("destination url"),
    x_url: pick("x / twitter url"),
    telegram_url: pick("telegram url"),
    discord_url: pick("discord url"),
    instagram_url: pick("instagram url"),
    facebook_url: pick("facebook url"),
    youtube_url: pick("youtube url"),
    medium_url: pick("medium url"),
    github_url: pick("github url"),
    reddit_url: pick("reddit url"),
    tiktok_url: pick("tiktok url"),
    other_social_links: pick("other social links"),
    other_links: pick("other social links"),
    ad_text: pick("advertising message / banner text"),
    project_description: pick("project description")
  };
}

export default function CommerceOrderButton({ productCode, formId = "cdex-ad-order-form", label = "Create order", paymentNetwork = "ethereum" }) {
  const chain = paymentNetwork;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [session, setSession] = useState("");
  const [txHash, setTxHash] = useState("");
  const [paymentMessage, setPaymentMessage] = useState("");
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [capacityFull, setCapacityFull] = useState(false);
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [waitlistMessage, setWaitlistMessage] = useState("");

  async function createOrder() {
    setBusy(true); setError(""); setResult(null);
    try {
      const form = document.getElementById(formId);
      if (!form) throw new Error("Order form could not be found.");
      if (!form.reportValidity()) return;
      const details = collectFormDetails(form);
      if (!details.project_name || !details.contact_email) throw new Error("Enter your project name and contact email first.");
      if (productCode.startsWith("premium_info_") && details.tokens.length !== Number(productCode.slice(-1))) throw new Error("Enter a network and contract address for every token in this Premium package.");
      if (productCode.startsWith("booster_") && (!details.token_chain || !details.token_address)) throw new Error("Select the token network and enter its contract address for Token Booster.");
      const auth = await connectAndAuthenticate(chain);
      setSession(auth.session);
      // The isolated 10 USDT staging test must not upload or publish banner artwork.
      const artworkFile = productCode === "test_banner_10" ? null : form.querySelector('input[type="file"]')?.files?.[0];
      if (artworkFile) {
        const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
        if (!allowedTypes.includes(artworkFile.type)) throw new Error("Artwork must be PNG, JPG, WEBP or GIF.");
        if (artworkFile.size > 5 * 1024 * 1024) throw new Error("Artwork must be 5 MB or smaller.");
        const safeName = artworkFile.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-100);
        const blob = await upload(`cdex-advertising-assets/${auth.wallet}/${Date.now()}-${safeName}`, artworkFile, {
          access: "public",
          handleUploadUrl: "/api/blob/upload",
          clientPayload: JSON.stringify({ session: auth.session }),
          contentType: artworkFile.type
        });
        details.artwork_url = blob.url;
      }
      setCapacityFull(false);
      const created = await post("/api/commerce/orders", { product_code: productCode, details }, auth.session);
      setResult({ ...created, wallet: auth.wallet, chain });
      if (created.payment_enabled) {
        const invoiceData = await post(`/api/commerce/orders/${created.order.id}/invoice`, {}, auth.session);
        setResult(previous => ({ ...previous, invoice: invoiceData.invoice }));
      }
    } catch (e) {
      if (e.code === "BANNER_CAPACITY_FULL") setCapacityFull(true);
      setError(e.message || "Unable to create order.");
    } finally {
      setBusy(false);
    }
  }

  async function joinBannerWaitlist() {
    setWaitlistBusy(true); setWaitlistMessage("");
    try {
      const form = document.getElementById(formId);
      if (!form) throw new Error("Order form could not be found.");
      const details = collectFormDetails(form);
      const joined = await post("/api/commerce/banner-waitlist", {
        contact_email: details.contact_email,
        project_name: details.project_name,
        token_symbol: details.token_symbol,
        product_code: productCode
      });
      setWaitlistMessage(joined.already_joined
        ? "This email is already on the waiting list for this package."
        : `You’re on the waiting list. Current position: ${joined.position}. No payment has been taken.`);
    } catch (e) { setWaitlistMessage(e.message || "Unable to join the waiting list."); }
    finally { setWaitlistBusy(false); }
  }

  async function verifyPayment() {
    if (!result?.order?.id || !txHash.trim() || !session) return;
    setPaymentBusy(true); setPaymentMessage(""); setError("");
    try {
      const verified = await post(`/api/commerce/orders/${result.order.id}/verify`, { tx_hash: txHash.trim() }, session);
      setPaymentMessage(verified.status === "paid" ? "Payment verified. Your Featured Token submission is pending review. Approval usually takes a few minutes and may take up to 12 hours. Your token will appear in Featured Tokens once approved." : "Payment is still pending.");
    } catch (e) { setError(e.message); }
    finally { setPaymentBusy(false); }
  }

  return <div className="panel" style={{ marginTop: 14 }}>
    <div className="eyebrow">SECURE ORDER SUBMISSION</div>
    <p className="muted">Selected wallet network: <b>{chain}</b></p>
    <button type="button" className="wallet-btn" disabled={busy || !productCode} onClick={createOrder}>
      <Wallet size={15}/> {busy ? "Signing in and creating order…" : label}
    </button>
    <p className="muted" style={{ marginTop: 8 }}>Your wallet signs a login message only. This does not authorize a token transfer.</p>
    {error && <div className="notice warning" role="alert"><AlertTriangle size={15}/> {error}</div>}
    {capacityFull && productCode.startsWith("banner_") && <div className="payment-panel" style={{marginTop:12}}>
      <b>All 3 banner slots are reserved</b>
      <p className="muted">Join the queue for this banner package. No payment is required to join.</p>
      <button type="button" className="outline-btn" disabled={waitlistBusy} onClick={joinBannerWaitlist}>{waitlistBusy ? "Joining…" : "Join banner waiting list"}</button>
      {waitlistMessage && <p className="muted" role="status">{waitlistMessage}</p>}
    </div>}
    {result && <div className="notice" role="status">
      <CheckCircle2 size={16}/> Order created: <b>{result.order?.id}</b>.
      {result.payment_enabled
        ? " Payment invoice created. Check the network, amount and receiving address below before paying."
        : " Order draft created, but no payment invoice was issued because staging payments are disabled."}
      <div className="muted">Wallet login: {result.wallet} · Selected network: {result.chain}</div>
    </div>}
    {result && !result.payment_enabled && <div className="payment-panel" style={{ marginTop: 12 }}>
      <b>Invoice not issued</b>
      <p className="muted">Your wallet connection only verified your identity. It did not create a USDT invoice or send funds.</p>
      <p className="muted">CDEX staging payments are switched off while verification tests are completed. Do not transfer USDT to an old or manually copied address.</p>
      <span className="notice warning">Status: order draft saved · payment not requested · no funds due</span>
    </div>}
    {result?.invoice && <div className="payment-panel" style={{ marginTop: 12 }}>
      <b>Payment invoice</b>
      <div className="order-total"><span>Amount · {result.invoice.chain}</span><strong>{result.invoice.amount_display} {result.invoice.token_symbol}</strong></div>
      <p className="muted">Invoice expires: {new Date(result.invoice.expires_at).toLocaleString()}</p>
      <p className="muted">Stablecoin contract: <code>{result.invoice.token_contract}</code></p>
      <div className="wallet-address"><code>{result.invoice.receiver_address}</code></div>
      <label>Transaction hash / signature<input value={txHash} onChange={e=>setTxHash(e.target.value)} placeholder="Paste payment transaction hash or signature"/></label>
      <button type="button" className="wallet-btn" disabled={paymentBusy || !txHash.trim()} onClick={verifyPayment}>{paymentBusy ? "Verifying…" : "Verify payment"}</button>
      {paymentMessage && <p className="muted">{paymentMessage}</p>}
    </div>}
  </div>;
}
