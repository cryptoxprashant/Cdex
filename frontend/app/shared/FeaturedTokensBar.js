"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DEMO_FEATURED_TOKENS } from "./demoFeaturedTokens";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const DEMO_MODE = process.env.NEXT_PUBLIC_CDEX_FEATURED_DEMO_MODE === "true";

export default function FeaturedTokensBar() {
  const [tokens, setTokens] = useState(DEMO_MODE ? DEMO_FEATURED_TOKENS : []);
  const [loaded, setLoaded] = useState(DEMO_MODE);

  useEffect(() => {
    if (DEMO_MODE) return undefined;
    let live = true;
    const load = () => fetch(API + "/api/promotions/featured-tokens", { cache: "no-store" })
      .then(response => { if (!response.ok) throw new Error("Unable to load featured tokens"); return response.json(); })
      .then(rows => { if (live) { setTokens(Array.isArray(rows) ? rows : []); setLoaded(true); } })
      .catch(() => { if (live) setLoaded(true); });
    load();
    const timer = setInterval(load, 60000);
    return () => { live = false; clearInterval(timer); };
  }, []);

  const tokenLink = token => token.demo
    ? `/demo-token/${encodeURIComponent(token.slug)}`
    : `/coin/${encodeURIComponent(token.chain || "")}/${encodeURIComponent(token.token_address || "")}`;
  const tokenName = token => token.name || token.token_name || token.project_name || "Featured token";
  const tokenSymbol = token => (token.symbol || token.token_symbol || tokenName(token)).slice(0, 5).toUpperCase();

  return <><style jsx global>{`.cdex-featured-bar{display:flex;align-items:center;min-height:60px;padding:9px 18px;background:#090e18;border-bottom:1px solid #202a39;overflow:hidden}.cdex-featured-list{display:flex;align-items:center;gap:7px;overflow-x:auto;overflow-y:hidden;width:100%;min-width:0;flex:1;scrollbar-width:thin;scroll-behavior:smooth;overscroll-behavior-x:contain}.cdex-featured-token{display:flex;align-items:center;gap:6px;justify-content:space-between;flex:0 0 145px;width:145px;min-width:145px;min-height:40px;padding:7px 8px;border:1px solid #273347;border-radius:6px;background:#101a29;color:#e8edf5;text-decoration:none;font-size:10px}.cdex-featured-token:hover{border-color:#d6b45d;background:#172438}.cdex-featured-avatar{width:24px;height:24px;display:grid;place-items:center;flex:0 0 auto;border-radius:50%;background:#263b59;color:#dbe8ff;font-size:9px;font-weight:800}.cdex-featured-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}.cdex-featured-empty{font-size:11px;color:#7f8da2;padding:7px}@media(max-width:700px){.cdex-featured-bar{padding:7px 10px}.cdex-featured-token{flex-basis:125px;width:125px;min-width:125px}.cdex-featured-name{flex:0 1 auto}}`}</style>
    <section className="cdex-featured-bar" aria-label="Featured tokens">
      <div className="cdex-featured-list" aria-label="Scroll horizontally to browse all featured tokens">
        {!tokens.length && <span className="cdex-featured-empty">{loaded ? "No approved featured tokens yet" : "Loading featured tokens…"}</span>}
        {tokens.map(token => <Link className="cdex-featured-token" key={token.demo ? token.slug : token.chain + ":" + token.token_address} href={tokenLink(token)} title={tokenName(token)}>
          <span className="cdex-featured-avatar">{tokenSymbol(token).slice(0, 2)}</span>
          <span className="cdex-featured-name">{tokenName(token)}</span><ChevronRight size={12}/>
        </Link>)}
      </div>
    </section>
  </>;
}
