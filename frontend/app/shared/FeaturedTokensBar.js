"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {TokenIcon} from "./AssetIcons";
import {findTokenArtwork} from "./asset-identity.mjs";
import { ChevronRight, ChevronDown } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

export default function FeaturedTokensBar() {
  const [tokens, setTokens] = useState([]);
  const [artworkPairs,setArtworkPairs]=useState([]);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState(false);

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

  // One bounded existing snapshot read only when promotions need identity-matched art.
  // No per-token fetches, symbol registry, new provider or market-data mutation.
  const hasTokens=tokens.length>0;
  useEffect(()=>{if(!hasTokens)return;const controller=new AbortController();fetch(API+"/api/pairs/all",{signal:controller.signal,cache:"no-store"}).then(r=>r.ok?r.json():[]).then(rows=>{if(!controller.signal.aborted)setArtworkPairs(Array.isArray(rows)?rows:[])}).catch(()=>{});return()=>controller.abort()},[hasTokens]);

  const tokenLink = token => token.demo
    ? `/demo-token/${encodeURIComponent(token.slug)}`
    : `/coin/${encodeURIComponent(token.chain || "")}/${encodeURIComponent(token.token_address || "")}`;
  const tokenName = token => token.name || token.token_name || token.project_name || "Featured token";
  const tokenKey = token => token.demo ? token.slug : token.chain + ":" + token.token_address;
  const frontTokens = tokens.filter((token, index) => token.demo ? index < 14 : (token.placement_tier === "front" || token.placement_tier === "lifetime"));
  const extendedTokens = tokens.filter((token, index) => token.demo ? index >= 14 : token.placement_tier === "extended");

  return <><style jsx global>{`.cdex-featured-bar{position:sticky;top:66px;z-index:110;display:flex;align-items:center;gap:10px;min-height:60px;padding:9px 18px;background:#090e18;border-bottom:1px solid #202a39;overflow:visible}.cdex-featured-list{display:flex;align-items:center;gap:7px;overflow-x:auto;overflow-y:hidden;min-width:0;flex:1;scrollbar-width:thin;scroll-behavior:smooth}.cdex-featured-token{display:flex;align-items:center;gap:6px;justify-content:space-between;flex:1 1 0;min-width:0;min-height:40px;padding:7px 8px;border:1px solid #273347;border-radius:6px;background:#101a29;color:#e8edf5;text-decoration:none;font-size:10px;max-width:none}.cdex-featured-token:hover,.cdex-featured-grid-token:hover{border-color:#d6b45d;background:#172438}.cdex-featured-avatar{width:24px;height:24px;display:grid;place-items:center;flex:0 0 auto;border-radius:50%;background:#263b59;color:#dbe8ff;font-size:9px;font-weight:800}.cdex-featured-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}.cdex-featured-empty{font-size:11px;color:#7f8da2;padding:7px}.cdex-featured-expand{display:grid;place-items:center;flex:0 0 auto;width:32px;height:32px;border:1px solid #35445b;border-radius:5px;background:#121d2d;color:#dce5f3;cursor:pointer}.cdex-featured-expand:hover{border-color:#d6b45d;color:#f2d27c}.cdex-featured-expand svg{transition:transform .18s ease}.cdex-featured-expand[aria-expanded=true] svg{transform:rotate(180deg)}.cdex-featured-dropdown{position:absolute;top:calc(100% + 7px);right:18px;width:min(900px,calc(100vw - 36px));max-height:min(62vh,560px);overflow-y:auto;padding:14px;background:#0b1320;border:1px solid #35445b;border-radius:9px;box-shadow:0 16px 42px rgba(0,0,0,.58);z-index:100}.cdex-featured-dropdown-title{font-size:12px;font-weight:800;color:#e8edf5;margin:0 0 11px}.cdex-featured-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}.cdex-featured-grid-token{display:flex;align-items:center;gap:8px;min-width:0;min-height:48px;padding:8px;border:1px solid #273347;border-radius:6px;background:#101a29;color:#e8edf5;text-decoration:none;font-size:11px}.cdex-featured-grid-token .cdex-featured-name{display:flex;flex-direction:column;gap:3px}.cdex-featured-grid-token small{font-size:9px;color:#8fa0b6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}@media(max-width:900px){.cdex-featured-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:700px){.cdex-featured-bar{gap:7px;padding:7px 10px}.cdex-featured-token{flex:0 0 auto;min-width:110px;max-width:145px}.cdex-featured-name{flex:0 1 auto}.cdex-featured-dropdown{right:8px;width:calc(100vw - 16px);padding:10px}.cdex-featured-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:380px){.cdex-featured-grid{grid-template-columns:1fr}}`}</style>
    <section className="cdex-featured-bar" aria-label="Featured tokens">
      <div className="cdex-featured-list" aria-label="Featured tokens">
        {!tokens.length && <span className="cdex-featured-empty">{loaded ? "No approved featured tokens yet" : "Loading featured tokens…"}</span>}
        {frontTokens.map(token => <Link className="cdex-featured-token" key={tokenKey(token)} href={tokenLink(token)} title={tokenName(token)}>
          <span className="cdex-featured-avatar"><TokenIcon chain={token.chain} address={token.token_address} artwork={findTokenArtwork(artworkPairs,token.chain,token.token_address)} label={tokenName(token)} size={24}/></span>
          <span className="cdex-featured-name">{tokenName(token)}</span><ChevronRight size={12}/>
        </Link>)}
      </div>
      <button type="button" className="cdex-featured-expand" onClick={() => setExpanded(value => !value)} aria-label={expanded ? "Close all featured tokens" : "Open all featured tokens"} aria-expanded={expanded} title={expanded ? "Close featured tokens" : "View all 30 featured tokens"}>
        <ChevronDown size={17}/>
      </button>
      {expanded && <div className="cdex-featured-dropdown" role="dialog" aria-label="All featured tokens">
        <div className="cdex-featured-dropdown-title">All Featured Tokens ({tokens.length}) · Extended List</div>
        <div className="cdex-featured-grid">
          {[...frontTokens, ...extendedTokens].map(token => <Link className="cdex-featured-grid-token" key={tokenKey(token)} href={tokenLink(token)} title={`View details for ${tokenName(token)}`}>
            <span className="cdex-featured-avatar"><TokenIcon chain={token.chain} address={token.token_address} artwork={findTokenArtwork(artworkPairs,token.chain,token.token_address)} label={tokenName(token)} size={24}/></span>
            <span className="cdex-featured-name"><b>{tokenName(token)}</b><small>{token.symbol || token.token_symbol || token.network || token.chain || "Featured"}</small></span>
            <ChevronRight size={13}/>
          </Link>)}
        </div>
      </div>}
    </section>
  </>;
}
