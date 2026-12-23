"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const SOCIALS = [["Website", "website_url"], ["X", "x_url"], ["Telegram", "telegram_url"], ["Discord", "discord_url"]];

function BannerCard({ item }) {
  const payload = item?.payload || {};
  const href = payload.destination_url || payload.website_url || "/advertising";
  const socials = SOCIALS.filter(([, key]) => /^https?:\/\//i.test(String(payload[key] || "")));
  return <article className="promo-card">
    {payload.artwork_url && <a className="promo-artwork" href={payload.artwork_url} target="_blank" rel="noreferrer" aria-label="View sponsored artwork">
      <img src={payload.artwork_url} alt={payload.project_name ? payload.project_name + " banner artwork" : "Sponsored banner artwork"}/>
    </a>}
    <div className="promo-card-copy">
      <Link className="promo-copy" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}>
        {payload.project_name && <b>{payload.project_name} — </b>}{payload.ad_text || "Discover this project"}
      </Link>
      {socials.length > 0 && <nav className="promo-socials" aria-label="Advertiser social links">
        {socials.map(([label, key]) => <a key={key} href={payload[key]} target="_blank" rel="noreferrer">{label}</a>)}
      </nav>}
    </div>
    <Link className="promo-arrow" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined} aria-label="Open advertiser link">↗</Link>
  </article>;
}

export default function PromotionBanner() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(API + "/api/promotions/banner", { cache: "no-store" });
        if (!response.ok) return;
        const rows = await response.json();
        if (active) setItems(Array.isArray(rows) ? rows.slice(0, 3) : []);
      } catch {}
    }
    load();
    const refresh = setInterval(load, 60000);
    return () => { active = false; clearInterval(refresh); };
  }, []);

  if (!items.length) return <div className="promo-strip"><Link href="/advertising" className="promo-empty">THE CDEX · Advertise on THE CDEX — CLICK HERE</Link></div>;
  if (items.length === 1) {
    return <div className="promo-strip promo-strip-single" aria-label="Sponsored banner">
      <BannerCard item={items[0]}/>
    </div>;
  }
  const repeated = [...items, ...items];
  const duration = Math.max(45, items.length * 20);
  return <div className="promo-strip" aria-label="Sponsored banners">
    <div className="promo-track" style={{ animationDuration: duration + "s" }}>
      {repeated.map((item, index) => <BannerCard key={String(item.id || index) + "-" + index} item={item}/>)}
    </div>
  </div>;
}
