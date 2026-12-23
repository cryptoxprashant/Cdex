"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star, ChevronRight } from "lucide-react";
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
  return <><style jsx global>{`.cdex-featured-bar{display:flex;align-items:center;gap:14px;min-height:54px;padding:7px 18px;background:#090e18;border-bottom:1px solid #202a39;overflow:hidden}.cdex-featured-heading{display:flex;align-items:center;gap:7px;flex:0 0 auto;color:#d6b45d;font-size:10px;font-weight:800;letter-spacing:.1em}.cdex-featured-heading small{font-size:9px;color:#8793a5;background:#182233;border-radius:10px;padding:2px 6px}.cdex-featured-demo{font-size:8px!important;color:#f5cf75!important;border:1px solid #8d6c2b;background:transparent!important;letter-spacing:.08em}.cdex-featured-list{display:flex;align-items:center;gap:7px;overflow-x:auto;min-width:0;scrollbar-width:thin}.cdex-featured-token{display:flex;align-items:center;gap:7px;flex:0 0 auto;padding:5px 9px;border:1px solid #273347;border-radius:5px;background:#101a29;color:#e8edf5;text-decoration:none;font-size:11px;max-width:180px}.cdex-featured-token:hover{border-color:#d6b45d;background:#172438}.cdex-featured-avatar{width:23px;height:23px;display:grid;place-items:center;border-radius:50%;background:#263b59;color:#dbe8ff;font-size:9px;font-weight:800}.cdex-featured-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cdex-featured-empty{font-size:11px;color:#7f8da2;padding:7px}@media(max-width:700px){.cdex-featured-bar{align-items:flex-start;flex-direction:column;gap:5px;padding:8px 12px}.cdex-featured-list{width:100%}}`}</style><section className="cdex-featured-bar" aria-label="Featured tokens">
    <div className="cdex-featured-heading"><Star size={14}/><span>FEATURED TOKENS</span><small>{tokens.length}</small>{DEMO_MODE && <small className="cdex-featured-demo">DEMO</small>}</div>
    <div className="cdex-featured-list">
      {!tokens.length && <span className="cdex-featured-empty">{loaded ? "No approved featured tokens yet" : "Loading featured tokens…"}</span>}
      {tokens.map(token => {
        const name = token.name || token.token_name || token.project_name || "Featured token";
        const symbol = (token.symbol || token.token_symbol || name).slice(0, 5).toUpperCase();
        const href = token.demo ? `/demo-token/${encodeURIComponent(token.slug)}` : `/coin/${encodeURIComponent(token.chain || "")}/${encodeURIComponent(token.token_address || "")}`;
        return <Link className="cdex-featured-token" key={token.demo ? token.slug : token.chain + ":" + token.token_address} href={href} title={name}>
          <span className="cdex-featured-avatar">{symbol.slice(0, 2)}</span>
          <span className="cdex-featured-name">{name}</span>
          <ChevronRight size={12}/>
        </Link>;
      })}
    </div>
  </section></>;
}
