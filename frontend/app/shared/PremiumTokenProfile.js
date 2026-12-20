"use client";

import { useEffect, useState } from "react";
import { Globe, ExternalLink, MessageCircle } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-y3zs.onrender.com").replace(/\/$/, "");

export default function PremiumTokenProfile({ chain, address }) {
  const [profile, setProfile] = useState(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!chain || !address) return;
    fetch(`${API}/api/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/premium-profile`, { cache: "no-store" })
      .then(r => r.ok ? r.json() : Promise.reject(new Error("Profile unavailable")))
      .then(data => setProfile(data.profile))
      .catch(() => setProfile(null))
      .finally(() => setLoaded(true));
  }, [chain, address]);

  if (!loaded) return <p className="muted">Loading verified project information…</p>;
  if (!profile) return <>
    <p className="muted">Verified project links will appear here after owner authorization and admin approval.</p>
    <div className="verify-empty">No approved project profile yet</div>
    <a className="text-link" href="/premium">Update Coin Information <ExternalLink size={14}/></a>
  </>;

  const data = profile.payload || {};
  const links = [
    ["Website", data.website_url], ["X / Twitter", data.x_url],
    ["Telegram", data.telegram_url], ["Discord", data.discord_url]
  ].filter(([,url]) => url);
  return <div className="premium-profile">
    <div className="tier-label">VERIFIED PROJECT INFORMATION</div>
    <h3>{data.project_name || data.token_name || "Verified project"}</h3>
    {data.project_description && <p>{data.project_description}</p>}
    {links.map(([label,url]) => <a className="text-link" key={label} href={url} target="_blank" rel="noreferrer"><Globe size={14}/> {label} <ExternalLink size={12}/></a>)}
    {data.other_links && <p className="muted">{data.other_links}</p>}
    <p className="muted">Approved project information · {new Date(profile.starts_at).toLocaleDateString()}</p>
  </div>;
}
