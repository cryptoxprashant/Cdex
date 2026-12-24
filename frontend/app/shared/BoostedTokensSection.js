"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {TokenIcon} from "./AssetIcons";
import {findTokenArtwork} from "./asset-identity.mjs";
import { Sparkles, ArrowUpRight } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

export default function BoostedTokensSection({ pairs = [] }) {
  const [boosts, setBoosts] = useState([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(API + "/api/promotions/boosted", { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load boosted tokens");
        const rows = await response.json();
        if (active) setBoosts(Array.isArray(rows) ? rows : []);
      } catch { if (active) setBoosts([]); }
      finally { if (active) setLoaded(true); }
    };
    load();
    const timer = setInterval(load, 60000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  const items = boosts.map(item => {
    const pair = pairs.find(p => String(p.chain).toLowerCase() === String(item.chain).toLowerCase() &&
      (String(p.token0_address).toLowerCase() === String(item.token_address).toLowerCase() ||
       String(p.token1_address).toLowerCase() === String(item.token_address).toLowerCase()));
    const payload = item.payload || {};
    const symbol = payload.token_symbol || (pair?.token0_address?.toLowerCase() === String(item.token_address).toLowerCase() ? pair?.token0_symbol : pair?.token1_symbol) || "TOKEN";
    return { ...item, pair, symbol, name: payload.token_name || payload.project_name || symbol };
  });
  return <section className="cdex-boosted-section" aria-label="Boosted tokens">
    <div className="cdex-boosted-heading"><div>
      <span className="cdex-boosted-kicker"><Sparkles size={13}/> PAID TOKEN PROMOTION</span>
      <h2>Boosted Tokens <span>{items.length}</span></h2>
      <p>Active Token Booster placements across supported networks</p>
    </div><Link href="/advertising" className="cdex-boosted-cta">Boost a token <ArrowUpRight size={14}/></Link></div>
    {!loaded ? <div className="cdex-boosted-empty">Loading active boosts…</div> : !items.length ? <div className="cdex-boosted-empty">No active boosted tokens yet. Approved Token Booster promotions will appear here automatically.</div> : <div className="cdex-boosted-grid">
      {items.map((item, index) => <Link key={item.chain + ":" + item.token_address + ":" + index}
        href={item.pair ? `/coin/${encodeURIComponent(item.chain)}/${encodeURIComponent(item.pair.pair_address)}` : "/advertising"} className="cdex-boosted-card">
        <TokenIcon chain={item.chain} address={item.token_address} artwork={findTokenArtwork(pairs,item.chain,item.token_address)} label={item.symbol} size={30}/>
        <span className="cdex-boosted-token"><b>{item.name}</b><small>{item.symbol} · {item.chain}</small></span>
        <span className="cdex-boosted-tag">BOOSTED</span><ArrowUpRight size={14} className="cdex-boosted-arrow"/>
      </Link>)}
    </div>}
    <style jsx>{`
      .cdex-boosted-section{margin:0 0 18px;padding:16px 18px;background:linear-gradient(115deg,#111d30,#0b1422);border:1px solid #35445b;border-radius:9px}
      .cdex-boosted-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:13px}
      .cdex-boosted-kicker{display:flex;align-items:center;gap:6px;color:#e6c56d;font-size:9px;font-weight:800;letter-spacing:1px}
      .cdex-boosted-heading h2{margin:5px 0 2px;color:#f1f5fb;font-size:17px}.cdex-boosted-heading h2 span{margin-left:6px;padding:2px 7px;border-radius:12px;background:#26364e;color:#dce8f7;font-size:10px}
      .cdex-boosted-heading p{margin:0;color:#8999af;font-size:11px}
      .cdex-boosted-cta{display:inline-flex;align-items:center;gap:5px;padding:8px 10px;border:1px solid #8d7740;border-radius:5px;color:#f1d88e;text-decoration:none;font-size:10px;font-weight:700;white-space:nowrap}
      .cdex-boosted-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
      .cdex-boosted-card{display:flex;align-items:center;gap:9px;min-width:0;padding:10px;background:#0d1726;border:1px solid #27374e;border-radius:6px;color:#e9eef7;text-decoration:none}
      .cdex-boosted-card:hover{border-color:#d4b35f;background:#142238}
      .cdex-boosted-icon{display:grid;place-items:center;flex:0 0 30px;height:30px;border-radius:50%;background:#3a3020;color:#f0d27d}
      .cdex-boosted-token{display:flex;flex:1;min-width:0;flex-direction:column;gap:3px}.cdex-boosted-token b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}.cdex-boosted-token small{color:#91a0b4;font-size:9px;text-transform:uppercase}
      .cdex-boosted-tag{padding:3px 5px;border-radius:3px;background:#3b3020;color:#f0d27d;font-size:8px;font-weight:900;letter-spacing:.5px}
      .cdex-boosted-arrow{flex:0 0 auto;color:#8999af}.cdex-boosted-empty{padding:10px;color:#8999af;font-size:11px}
      @media(max-width:900px){.cdex-boosted-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:560px){.cdex-boosted-heading{align-items:flex-start;flex-direction:column}.cdex-boosted-grid{grid-template-columns:1fr}}
    `}</style>
  </section>;
}
