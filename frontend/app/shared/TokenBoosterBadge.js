"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-y3zs.onrender.com").replace(/\/$/, "");

export default function TokenBoosterBadge({ chain, address }) {
  const [endsAt, setEndsAt] = useState(null);
  useEffect(() => {
    if (!chain || !address) return;
    fetch(`${API}/api/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/boost-status`, { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(data => setEndsAt(data?.boosted ? data.ends_at : null))
      .catch(() => setEndsAt(null));
  }, [chain, address]);
  if (!endsAt) return null;
  return <span className="tier-label" title={`Paid promotion ends ${new Date(endsAt).toLocaleString()}`}><Sparkles size={12}/> BOOSTED</span>;
}
