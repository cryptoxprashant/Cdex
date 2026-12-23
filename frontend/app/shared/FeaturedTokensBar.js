"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star, ChevronRight, ChevronDown, X } from "lucide-react";
import { DEMO_FEATURED_TOKENS } from "./demoFeaturedTokens";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const DEMO_MODE = process.env.NEXT_PUBLIC_CDEX_FEATURED_DEMO_MODE === "true";

export default function FeaturedTokensBar() {
  const [tokens, setTokens] = useState(DEMO_MODE ? DEMO_FEATURED_TOKENS : []);
  const [loaded, setLoaded] = useState(DEMO_MODE);
  const [open, setOpen] = useState(false);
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

  return <><style jsx global>{`.cdex-featured-bar{display:flex;align-items:center;gap:14px;min-height:54px;padding:7px 18px;background:#090e18;border-bottom:1px solid #202a39;overflow:hidden}.cdex-featured-heading{display:flex;align-items:center;gap:7px;flex:0 0 auto;color:#d6b45d;font-size:10px;font-weight:800;letter-spacing:.1em}.cdex-featured-heading small{font-size:9px;color:#8793a5;background:#182233;border-radius:10px;padding:2px 6px}.cdex-featured-demo{font-size:8px!important;color:#f5cf75!important;border:1px solid #8d6c2b;background:transparent!important;letter-spacing:.08em}.cdex-featured-list{display:flex;align-items:center;gap:7px;overflow-x:auto;min-width:0;scrollbar-width:thin;flex:1}.cdex-featured-token{display:flex;align-items:center;gap:7px;flex:0 0 auto;padding:5px 9px;border:1px solid #273347;border-radius:5px;background:#101a29;color:#e8edf5;text-decoration:none;font-size:11px;max-width:180px}.cdex-featured-token:hover{border-color:#d6b45d;background:#172438}.cdex-featured-avatar{width:23px;height:23px;display:grid;place-items:center;flex:0 0 auto;border-radius:50%;background:#263b59;color:#dbe8ff;font-size:9px;font-weight:800}.cdex-featured-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cdex-featured-empty{font-size:11px;color:#7f8da2;padding:7px}.cdex-featured-expand{display:grid;place-items:center;flex:0 0 auto;width:30px;height:30px;border:1px solid #35445b;border-radius:5px;background:#121d2d;color:#dce5f3;cursor:pointer}.cdex-featured-expand:hover{border-color:#d6b45d;color:#f2d27c}.cdex-featured-expand svg{transition:transform .18s ease}.cdex-featured-expand[aria-expanded=true] svg{transform:rotate(180deg)}.cdex-featured-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.72)}.cdex-featured-dialog{display:flex;flex-direction:column;width:min(690px,96vw);max-height:min(78vh,760px);background:#202027;border:1px solid #41414c;border-radius:9px;box-shadow:0 18px 60px rgba(0,0,0,.6);overflow:hidden;color:#f2f3f7}.cdex-featured-dialog-head{display:flex;align-items:center;gap:9px;padding:12px 14px;border-bottom:1px solid #393943;font-size:14px;font-weight:750}.cdex-featured-dialog-head strong{color:#f5a24b}.cdex-featured-dialog-head small{font-size:10px;color:#aab2c0;background:#34343d;padding:3px 7px;border-radius:10px}.cdex-featured-dialog-close{margin-left:auto;display:grid;place-items:center;width:28px;height:28px;border:1px solid #555565;border-radius:5px;background:transparent;color:#e7e8ed;cursor:pointer}.cdex-featured-dialog-list{overflow:auto;padding:8px;display:flex;flex-direction:column;gap:6px}.cdex-featured-dialog-row{display:flex;align-items:center;gap:10px;min-height:44px;padding:7px 10px;border:1px solid #363640;border-radius:6px;background:#292930;color:#f1f2f6;text-decoration:none}.cdex-featured-dialog-row:hover{background:#34343e;border-color:#8c7544}.cdex-featured-rank{width:25px;color:#a9a9b5;font-size:11px}.cdex-featured-dialog-row .cdex-featured-name{flex:1;font-size:12px}.cdex-featured-dialog-row .cdex-featured-symbol{font-size:10px;color:#aeb8c8}.cdex-featured-dialog-empty{padding:20px;color:#aeb4c1;font-size:12px}@media(max-width:700px){.cdex-featured-bar{gap:7px;padding:7px 10px}.cdex-featured-heading{font-size:9px}.cdex-featured-list{min-width:0}.cdex-featured-token{max-width:145px}.cdex-featured-overlay{padding:8px}.cdex-featured-dialog{width:100%;max-height:82vh}}`}</style>
    <section className="cdex-featured-bar" aria-label="Featured tokens">
      <div className="cdex-featured-heading"><Star size={14}/><span>FEATURED TOKENS</span><small>{tokens.length}</small>{DEMO_MODE && <small className="cdex-featured-demo">DEMO</small>}</div>
      <div className="cdex-featured-list">
        {!tokens.length && <span className="cdex-featured-empty">{loaded ? "No approved featured tokens yet" : "Loading featured tokens…"}</span>}
        {tokens.slice(0, 8).map(token => <Link className="cdex-featured-token" key={token.demo ? token.slug : token.chain + ":" + token.token_address} href={tokenLink(token)} title={tokenName(token)}>
          <span className="cdex-featured-avatar">{tokenSymbol(token).slice(0, 2)}</span>
          <span className="cdex-featured-name">{tokenName(token)}</span><ChevronRight size={12}/>
        </Link>)}
      </div>
      <button type="button" className="cdex-featured-expand" onClick={() => setOpen(value => !value)} aria-label={open ? "Close featured tokens" : "Open all featured tokens"} aria-expanded={open}>
        <ChevronDown size={17}/>
      </button>
    </section>
    {open && <div className="cdex-featured-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="cdex-featured-dialog" role="dialog" aria-modal="true" aria-label="All featured tokens">
        <header className="cdex-featured-dialog-head"><Star size={16} color="#f5a24b"/><span>Featured Tokens</span><small>{tokens.length}</small>{DEMO_MODE && <small className="cdex-featured-demo">DEMO DATA</small>}<button type="button" className="cdex-featured-dialog-close" onClick={() => setOpen(false)} aria-label="Close"><X size={16}/></button></header>
        <div className="cdex-featured-dialog-list">
          {!tokens.length && <div className="cdex-featured-dialog-empty">{loaded ? "No approved featured tokens yet" : "Loading featured tokens…"}</div>}
          {tokens.map((token, index) => <Link className="cdex-featured-dialog-row" key={token.demo ? token.slug : token.chain + ":" + token.token_address} href={tokenLink(token)} onClick={() => setOpen(false)}>
            <span className="cdex-featured-rank">#{index + 1}</span><span className="cdex-featured-avatar">{tokenSymbol(token).slice(0, 2)}</span><span className="cdex-featured-name">{tokenName(token)}</span><span className="cdex-featured-symbol">{tokenSymbol(token)}</span><ChevronRight size={14}/>
          </Link>)}
        </div>
      </section>
    </div>}
  </>;
}
