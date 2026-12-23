"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star, ChevronRight, ChevronDown } from "lucide-react";
import { DEMO_FEATURED_TOKENS } from "./demoFeaturedTokens";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const DEMO_MODE = process.env.NEXT_PUBLIC_CDEX_FEATURED_DEMO_MODE === "true";

export default function FeaturedTokensBar() {
  const [tokens, setTokens] = useState(DEMO_MODE ? DEMO_FEATURED_TOKENS : []);
  const [loaded, setLoaded] = useState(DEMO_MODE);
  const [expanded, setExpanded] = useState(false);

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

  return <><style jsx global>{`.cdex-featured-bar{display:flex;align-items:center;gap:12px;min-height:54px;padding:7px 18px;background:#090e18;border-bottom:1px solid #202a39;overflow:hidden}.cdex-featured-heading{display:flex;align-items:center;gap:7px;flex:0 0 auto;color:#d6b45d;font-size:10px;font-weight:800;letter-spacing:.1em}.cdex-featured-heading small{font-size:9px;color:#8793a5;background:#182233;border-radius:10px;padding:2px 6px}.cdex-featured-demo{font-size:8px!important;color:#f5cf75!important;border:1px solid #8d6c2b;background:transparent!important;letter-spacing:.08em}.cdex-featured-list{display:flex;align-items:center;gap:7px;overflow-x:auto;overflow-y:hidden;min-width:0;flex:1;scrollbar-width:thin;scroll-behavior:smooth}.cdex-featured-token{display:flex;align-items:center;gap:7px;justify-content:space-between;flex:1 1 0;min-width:0;padding:5px 9px;border:1px solid #273347;border-radius:5px;background:#101a29;color:#e8edf5;text-decoration:none;font-size:11px;max-width:none}.cdex-featured-token:hover{border-color:#d6b45d;background:#172438}.cdex-featured-avatar{width:23px;height:23px;display:grid;place-items:center;flex:0 0 auto;border-radius:50%;background:#263b59;color:#dbe8ff;font-size:9px;font-weight:800}.cdex-featured-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}.cdex-featured-empty{font-size:11px;color:#7f8da2;padding:7px}.cdex-featured-expand{display:grid;place-items:center;flex:0 0 auto;width:30px;height:30px;border:1px solid #35445b;border-radius:5px;background:#121d2d;color:#dce5f3;cursor:pointer}.cdex-featured-expand:hover{border-color:#d6b45d;color:#f2d27c}.cdex-featured-expand svg{transition:transform .18s ease}.cdex-featured-expand[aria-expanded=true] svg{transform:rotate(180deg)}@media(max-width:700px){.cdex-featured-bar{gap:7px;padding:7px 10px}.cdex-featured-heading{font-size:9px}.cdex-featured-token{flex:0 0 auto;min-width:110px;max-width:145px}.cdex-featured-name{flex:0 1 auto}}`}</style>
    <section className="cdex-featured-bar" aria-label="Featured tokens">
      <div className="cdex-featured-heading"><Star size={14}/><span>FEATURED TOKENS</span><small>{tokens.length}</small>{DEMO_MODE && <small className="cdex-featured-demo">DEMO</small>}</div>
      <div className="cdex-featured-list" aria-label={expanded ? "All featured tokens" : "Featured tokens"}>
        {!tokens.length && <span className="cdex-featured-empty">{loaded ? "No approved featured tokens yet" : "Loading featured tokens…"}</span>}
        {tokens.slice(0, expanded ? tokens.length : 8).map(token => <Link className="cdex-featured-token" key={token.demo ? token.slug : token.chain + ":" + token.token_address} href={tokenLink(token)} title={tokenName(token)}>
          <span className="cdex-featured-avatar">{tokenSymbol(token).slice(0, 2)}</span>
          <span className="cdex-featured-name">{tokenName(token)}</span><ChevronRight size={12}/>
        </Link>)}
      </div>
      <button type="button" className="cdex-featured-expand" onClick={() => setExpanded(value => !value)} aria-label={expanded ? "Show fewer featured tokens" : "Show all featured tokens to the right"} aria-expanded={expanded} title={expanded ? "Show fewer" : "Expand featured tokens to the right"}>
        <ChevronDown size={17}/>
      </button>
    </section>
  </>;
}
