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
  const get = name => String(form.elements.namedItem(name)?.value || "").trim();
  const chainCodes = {
    "ethereum": "ethereum", "bnb chain": "bsc", "solana": "solana", "base": "base",
    "polygon": "polygon", "arbitrum": "arbitrum", "avalanche": "avalanche",
    "optimism": "optimism", "sonic": "fantom", "tron": "tron",
    "robinhood chain": "robinhood", "sui": "sui", "ton": "ton", "aptos": "aptos",
    "sei": "sei", "zksync era": "zksync", "linea": "linea", "scroll": "scroll",
    "mantle": "mantle", "berachain": "berachain"
  };
  const socialFields = ["website_url","x_url","telegram_url","discord_url","instagram_url","facebook_url","youtube_url","medium_url","github_url","reddit_url","tiktok_url","other_social_links"];
  const tokens = [];
  for (let n=1;n<=3;n++) {
    const name=get(`token_${n}_name`), symbol=get(`token_${n}_symbol`).toUpperCase();
    const network=get(`token_${n}_network`).toLowerCase(), address=get(`token_${n}_address`);
    if (!name && !network && !address) continue;
    const token={chain:chainCodes[network]||network.replaceAll(" ","_"),address,token_name:name,token_symbol:symbol,
      project_name:name,project_description:get(`token_${n}_description`)};
    for (const field of socialFields) token[field]=get(`token_${n}_${field}`);
    tokens.push(token);
  }
  const first=tokens[0]||{};
  return {
    tokens, project_name:first.project_name||"", token_name:first.token_name||"", token_symbol:first.token_symbol||"",
    contact_email:get("contact_email"), token_chain:first.chain||"", token_address:first.address||"",
    website_url:first.website_url||"", x_url:first.x_url||"", telegram_url:first.telegram_url||"",
    discord_url:first.discord_url||"", instagram_url:first.instagram_url||"", facebook_url:first.facebook_url||"",
    youtube_url:first.youtube_url||"", medium_url:first.medium_url||"", github_url:first.github_url||"",
    reddit_url:first.reddit_url||"", tiktok_url:first.tiktok_url||"",
    other_social_links:first.other_social_links||"", other_links:first.other_social_links||"",
    project_description:first.project_description||"", ad_text:get("advertising message / banner text"),
    destination_url:get("destination url")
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
      // Upload each token's logo/background independently. Test-only checkout never publishes artwork.
      const uploadArtwork = async (file, assetName) => {
        if (!file || productCode === "test_banner_10") return "";
        const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
        if (!allowedTypes.includes(file.type)) throw new Error("Artwork must be PNG, JPG, WEBP or GIF.");
        if (file.size > 5 * 1024 * 1024) throw new Error("Each image must be 5 MB or smaller.");
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-100);
        const blob = await upload(`cdex-advertising-assets/${auth.wallet}/${Date.now()}-${assetName}-${safeName}`, file, {
          access: "public", handleUploadUrl: "/api/blob/upload",
          clientPayload: JSON.stringify({ session: auth.session }), contentType: file.type
        });
        return blob.url;
      };
      if (productCode !== "test_banner_10") {
        for (let index=0; index<details.tokens.length; index++) {
          const n=index+1, token=details.tokens[index];
          token.project_logo_url = await uploadArtwork(form.elements.namedItem(`token_${n}_logo_file`)?.files?.[0], `token-${n}-logo`);
          token.token_background_url = await uploadArtwork(form.elements.namedItem(`token_${n}_background_file`)?.files?.[0], `token-${n}-background`);
        }
        const bannerArtwork = form.querySelector('input[name="artwork_file"], input[name="banner_file"]')?.files?.[0];
        if (bannerArtwork) details.artwork_url = await uploadArtwork(bannerArtwork, "banner");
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
