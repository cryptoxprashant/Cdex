"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const EXPLORERS = {
  ethereum: "https://etherscan.io/tx/",
  bsc: "https://bscscan.com/tx/",
  solana: "https://solscan.io/tx/",
  base: "https://basescan.org/tx/",
  polygon: "https://polygonscan.com/tx/",
  arbitrum: "https://arbiscan.io/tx/",
  avalanche: "https://snowtrace.io/tx/",
  optimism: "https://optimistic.etherscan.io/tx/",
  fantom: "https://sonicscan.org/tx/",
  tron: "https://tronscan.org/#/transaction/",
  robinhood: "https://robinhoodchain.blockscout.com/tx/",
  sui: "https://suiscan.xyz/mainnet/tx/",
  ton: "https://tonviewer.com/transaction/",
  aptos: "https://explorer.aptoslabs.com/txn/",
  sei: "https://seitrace.com/tx/",
  zksync: "https://explorer.zksync.io/tx/",
  linea: "https://lineascan.build/tx/",
  scroll: "https://scrollscan.com/tx/",
  mantle: "https://mantlescan.xyz/tx/",
  berachain: "https://berascan.com/tx/"
};
const short = value => value ? value.slice(0, 6) + "…" + value.slice(-4) : "—";
const amount = value => value == null || !Number.isFinite(Number(value)) ? "—" : Number(value).toLocaleString("en-US", { maximumFractionDigits: 6 });
const usd = value => value == null || !Number.isFinite(Number(value)) ? "—" : "$" + Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function TransactionHistory({ chain, address, apiBase = API }) {
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const hasLoaded = useRef(false);

  async function load(signal) {
    if (!hasLoaded.current) setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/trades?limit=50`, { cache: "no-store", signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const statuses = body.provider_status ? " [provider " + body.provider_status + (body.quote_provider_status ? " / " + body.quote_provider_status : "") + "]" : "";
        const detail = body.provider_message ? " — " + body.provider_message : "";
        throw new Error((body.error || "Unable to load swap history.") + statuses + detail);
      }
      setTrades(Array.isArray(body.trades) ? body.trades : []);
      hasLoaded.current = true;
    } catch (e) {
      if (e.name !== "AbortError") {
        if (!hasLoaded.current) setTrades([]);
        hasLoaded.current = true;
        setError(e.message || "Unable to load swap history.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    if (!chain || !address) return;
    let live = true;
    let activeController = null;
    const refresh = () => {
      if (!live || document.visibilityState === "hidden") return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      load(controller.signal);
    };
    refresh();
    const timer = setInterval(refresh, 60000);
    const onVisibility = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      activeController?.abort();
    };
  }, [chain, address, apiBase]);

  return <section className="transaction-feed">
    <div className="transaction-feed-toolbar">
      <span>Latest on-chain swaps · GeckoTerminal</span>
      <button type="button" onClick={() => load()} disabled={loading} aria-label="Refresh transactions"><RefreshCw size={13}/> Refresh</button>
    </div>
    {loading ? <div className="transaction-feed-state">Loading verified on-chain swaps…</div> :
      error ? <div className="transaction-feed-state transaction-feed-error">{error}</div> :
      trades.length === 0 ? <div className="transaction-feed-state">No recent swaps were returned for this pool.</div> :
      <div className="transaction-table-wrap" role="region" aria-label="Scrollable recent transactions" tabIndex={0}><table className="transaction-table">
        <thead><tr><th>TYPE</th><th>TIME</th><th>PRICE (USD)</th><th>AMOUNT</th><th>USD VALUE</th><th>MAKER</th><th>TX</th></tr></thead>
        <tbody>{trades.map((trade, i) => <tr key={trade.id || trade.tx_hash || i}>
          <td><span className={trade.kind === "buy" ? "trade-kind trade-buy" : trade.kind === "sell" ? "trade-kind trade-sell" : "trade-kind"}>{trade.kind.toUpperCase()}</span></td>
          <td>{trade.timestamp ? new Date(trade.timestamp).toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"}</td>
          <td>{usd(trade.price_to_usd ?? trade.price_from_usd)}</td>
          <td>{amount(trade.to_token_amount ?? trade.from_token_amount)}</td>
          <td>{usd(trade.volume_usd)}</td>
          <td><code title={trade.wallet || ""}>{short(trade.wallet)}</code></td>
          <td>{trade.tx_hash && EXPLORERS[chain] ? <a href={EXPLORERS[chain] + trade.tx_hash} target="_blank" rel="noreferrer" aria-label="Open transaction in explorer"><ExternalLink size={13}/></a> : "—"}</td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}
