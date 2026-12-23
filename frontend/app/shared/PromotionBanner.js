"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

const SOCIALS = [
  ["Website", "website_url"],
  ["X", "x_url"],
  ["Telegram", "telegram_url"],
  ["Discord", "discord_url"]
];

export default function PromotionBanner() {
  const [items, setItems] = useState([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(API + "/api/promotions/banner", { cache: "no-store" });
        if (!response.ok) return;
        const rows = await response.json();
        if (active) {
          setItems(Array.isArray(rows) ? rows : []);
          setIndex(current => Math.min(current, Math.max(0, rows.length - 1)));
        }
      } catch {}
    }
    load();
    const refresh = setInterval(load, 60000);
    return () => { active = false; clearInterval(refresh); };
  }, []);

  useEffect(() => {
    if (items.length < 2) return;
    const rotate = setInterval(() => setIndex(current => (current + 1) % items.length), 7000);
    return () => clearInterval(rotate);
  }, [items.length]);

  const item = items.length ? items[index % items.length] : null;
  const payload = item?.payload || {};
  const message = payload.ad_text || "Advertise on THE CDEX — CLICK HERE";
  const href = payload.destination_url || payload.website_url || "/advertising";
  const premium = item?.placement_type === "premium_banner";
  const socials = SOCIALS.filter(([, key]) => /^https:\/\//i.test(String(payload[key] || "")));

  return <div className="promo-strip">
    {item ? <div className="promo-content">
      <span className="promo-live">{premium ? "PREMIUM SPONSORED" : "SPONSORED"}</span>
      {payload.artwork_url && <a className="promo-artwork" href={payload.artwork_url} target="_blank" rel="noreferrer" aria-label="View sponsored artwork">
        <img src={payload.artwork_url} alt={payload.project_name ? payload.project_name + " banner artwork" : "Sponsored banner artwork"}/>
      </a>}
      <Link className="promo-copy" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}>
        {payload.project_name && <b>{payload.project_name} — </b>}{message}
      </Link>
      {socials.length > 0 && <nav className="promo-socials" aria-label="Advertiser social links">
        {socials.map(([label, key]) => <a key={key} href={payload[key]} target="_blank" rel="noreferrer">{label}</a>)}
      </nav>}
      <span className="promo-arrow">↗</span>
    </div> : <Link href="/advertising" className="promo-content">
      <span className="promo-live">THE CDEX</span>
      <span className="promo-copy">Multi-chain market discovery · Token promotion · Community — <b>Advertise on THE CDEX — CLICK HERE</b></span>
      <span className="promo-arrow">↗</span>
    </Link>}
  </div>;
}
