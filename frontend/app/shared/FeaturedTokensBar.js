"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star, ChevronRight } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

export default function FeaturedTokensBar() {
  const [tokens, setTokens] = useState([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => fetch(API + "/api/promotions/featured-tokens", { cache: "no-store" })
      .then(response => { if (!response.ok) throw new Error("Unable to load featured tokens"); return response.json(); })
      .then(rows => { if (live) { setTokens(Array.isArray(rows) ? rows : []); setLoaded(true); } })
      .catch(() => { if (live) setLoaded(true); });
    load();
    const timer = setInterval(load, 60000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  return <section className="cdex-featured-bar" aria-label="Featured tokens">
    <div className="cdex-featured-heading"><Star size={14}/><span>FEATURED TOKENS</span><small>{tokens.length}</small></div>
    <div className="cdex-featured-list">
      {!tokens.length && <span className="cdex-featured-empty">{loaded ? "No approved featured tokens yet" : "Loading featured tokens…"}</span>}
      {tokens.map(token => {
        const chain = encodeURIComponent(token.chain || "");
        const address = encodeURIComponent(token.token_address || "");
        const name = token.token_name || token.project_name || "Featured token";
        const symbol = (token.token_symbol || name).slice(0, 5).toUpperCase();
        return <Link className="cdex-featured-token" key={token.chain + ":" + token.token_address} href={`/coin/${chain}/${address}`} title={name}>
          <span className="cdex-featured-avatar">{symbol.slice(0, 2)}</span>
          <span className="cdex-featured-name">{name}</span>
          <ChevronRight size={12}/>
        </Link>;
      })}
    </div>
  </section>;
}
