"use client";

import { useEffect, useMemo, useState } from "react";
import { Wallet, X, ShieldCheck, LoaderCircle } from "lucide-react";
import { connectAndAuthenticate } from "./CommerceOrderButton";

function detectInjected() {
  if (typeof window === "undefined") return [];
  const found = [];
  const add = (name, provider, icon = "") => {
    if (!provider?.request || found.some(item => item.provider === provider)) return;
    found.push({ name, provider, icon, kind: "evm" });
  };
  const eth = window.ethereum;
  if (Array.isArray(eth?.providers)) {
    for (const provider of eth.providers) {
      const name = provider.isMetaMask ? "MetaMask" : provider.isTrust ? "Trust Wallet" : provider.isCoinbaseWallet ? "Coinbase Wallet" : provider.isRabby ? "Rabby" : provider.isOkxWallet ? "OKX Wallet" : "EVM Wallet";
      add(name, provider);
    }
  } else if (eth) {
    const name = eth.isMetaMask ? "MetaMask" : eth.isTrust ? "Trust Wallet" : eth.isCoinbaseWallet ? "Coinbase Wallet" : eth.isRabby ? "Rabby" : eth.isOkxWallet ? "OKX Wallet" : "Browser EVM Wallet";
    add(name, eth);
  }
  add("Trust Wallet", window.trustwallet?.ethereum || window.trustwallet);
  add("Phantom", window.phantom?.ethereum);
  add("Coinbase Wallet", window.coinbaseWalletExtension);
  add("Rabby", window.rabby);
  add("OKX Wallet", window.okxwallet);
  const phantom = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
  if (phantom?.connect) found.push({ name: "Phantom", provider: phantom, kind: "solana" });
  return found;
}

export default function WalletConnectButton() {
  const [open, setOpen] = useState(false);
  const [providers, setProviders] = useState([]);
  const [chain, setChain] = useState("ethereum");
  const [busy, setBusy] = useState("");
  const [connected, setConnected] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const update = event => {
      const detail = event?.detail;
      if (!detail?.provider) return;
      setProviders(current => {
        if (current.some(item => item.info?.uuid === detail.info?.uuid)) return current;
        return [...current, { name: detail.info?.name || "EVM Wallet", icon: detail.info?.icon || "", provider: detail.provider, kind: "evm", info: detail.info }];
      });
    };
    window.addEventListener("eip6963:announceProvider", update);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setProviders(current => {
      const detected = detectInjected();
      const merged = [...current];
      for (const item of detected) if (!merged.some(old => old.provider === item.provider)) merged.push(item);
      return merged;
    });
    return () => window.removeEventListener("eip6963:announceProvider", update);
  }, [open]);

  const available = useMemo(() => providers.filter(item => chain === "solana" ? item.kind === "solana" : item.kind === "evm"), [providers, chain]);

  async function connect(item) {
    setBusy(item.name);
    setError("");
    try {
      const auth = await connectAndAuthenticate(chain, item.provider);
      setConnected({ wallet: auth.wallet, name: item.name, chain });
      setOpen(false);
    } catch (e) {
      setError(e?.message || "Wallet connection failed.");
    } finally {
      setBusy("");
    }
  }

  return <>
    <button type="button" className="wallet-btn" onClick={() => { setOpen(true); setError(""); }}>
      <Wallet size={15}/> {connected ? connected.wallet.slice(0, 6) + "…" + connected.wallet.slice(-4) : "Connect Wallet"}
    </button>
    {open && <div role="presentation" onClick={e => { if (e.target === e.currentTarget) setOpen(false); }} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(0,0,0,.72)", display: "grid", placeItems: "center", padding: 18 }}>
      <section role="dialog" aria-modal="true" aria-label="Connect a wallet" style={{ width: "min(440px,100%)", background: "#111821", color: "#eef2f7", border: "1px solid #2b3948", borderRadius: 16, padding: 22, boxShadow: "0 24px 80px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div><div style={{ fontSize: 11, letterSpacing: 2, color: "#9aaabd" }}>THE CDEX</div><h2 style={{ margin: "5px 0 0", fontSize: 22 }}>Connect a wallet</h2></div>
          <button type="button" aria-label="Close wallet dialog" onClick={() => setOpen(false)} style={{ background: "transparent", border: 0, color: "inherit", cursor: "pointer" }}><X size={20}/></button>
        </div>
        <p style={{ color: "#aab6c5", fontSize: 13, lineHeight: 1.5 }}>Choose your wallet and network. You will only be asked to sign a login message; this does not authorize a token transfer.</p>
        <label style={{ display: "block", margin: "16px 0 12px", fontSize: 12, color: "#b7c3d1" }}>Wallet network
          <select value={chain} onChange={e => setChain(e.target.value)} style={{ display: "block", width: "100%", marginTop: 7, padding: 11, color: "#eef2f7", background: "#0b1118", border: "1px solid #344456", borderRadius: 9 }}>
            <option value="ethereum">Ethereum / EVM wallets</option>
            <option value="bsc">BNB Chain / EVM wallets</option>
            <option value="polygon">Polygon / EVM wallets</option>
            <option value="avalanche">Avalanche / EVM wallets</option>
            <option value="solana">Solana / Phantom</option>
          </select>
        </label>
        <div style={{ display: "grid", gap: 9 }}>
          {available.map((item, index) => <button key={item.info?.uuid || item.name + index} type="button" disabled={!!busy} onClick={() => connect(item)} style={{ display: "flex", alignItems: "center", gap: 12, padding: 12, textAlign: "left", border: "1px solid #344456", borderRadius: 10, background: "#182330", color: "inherit", cursor: busy ? "wait" : "pointer" }}>
            {item.icon ? <img src={item.icon} alt="" style={{ width: 26, height: 26, objectFit: "contain" }}/> : <Wallet size={24}/>}
            <span style={{ flex: 1, fontWeight: 600 }}>{item.name}</span>
            {busy === item.name ? <LoaderCircle size={17}/> : <span style={{ color: "#7f91a5", fontSize: 12 }}>Connect</span>}
          </button>)}
          {!available.length && <div style={{ padding: 14, border: "1px dashed #425267", borderRadius: 10, color: "#aab6c5", fontSize: 13 }}>
            No compatible {chain === "solana" ? "Solana" : "EVM"} wallet was detected. Unlock or install MetaMask, Trust Wallet, Coinbase Wallet, Rabby, OKX Wallet or Phantom, then reopen this window.
          </div>}
        </div>
        {error && <p role="alert" style={{ color: "#ff9b91", fontSize: 13, marginTop: 12 }}>{error}</p>}
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 16, color: "#8fa0b2", fontSize: 11 }}><ShieldCheck size={14}/> Secure wallet login · No token transfer or allowance request</div>
      </section>
    </div>}
  </>;
}
