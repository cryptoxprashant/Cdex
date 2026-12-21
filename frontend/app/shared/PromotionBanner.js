"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const API = (process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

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
        if (active) setItems(Array.isArray(rows) ? rows : []);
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
  const message = item?.payload?.ad_text || "Advertise on THE CDEX — CLICK HERE";
  const href = item?.payload?.destination_url || "/advertising";
  const premium = item?.placement_type === "premium_banner";

  return <div className="promo-strip">
    {item ? <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}>
      <span className="promo-live">{premium ? "PREMIUM SPONSORED" : "SPONSORED"}</span>
      <span className="promo-marquee">{item.payload?.project_name ? item.payload.project_name + " — " : ""}<b>{message}</b></span>
      <span className="promo-arrow">↗</span>
    </a> : <Link href="/advertising">
      <span className="promo-live">THE CDEX</span>
      <span className="promo-marquee">Multi-chain market discovery · Token promotion · Community — <b>Advertise on THE CDEX — CLICK HERE</b></span>
      <span className="promo-arrow">↗</span>
    </Link>}
  </div>;
}
