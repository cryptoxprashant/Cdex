"use client";

import { useEffect, useState } from "react";
import { Globe, ExternalLink, MessageCircle } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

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

  if (!loaded) return <section className="premium-profile-empty"><div className="premium-logo-placeholder">LOGO</div><div><strong>Project profile</strong><p className="muted">Loading approved project information…</p></div></section>;

  const data = profile?.payload || {};
  const logo = data.project_logo_url || data.logo_url || data.logo || "";
  const links = [
    ["Website", data.website_url], ["X / Twitter", data.x_url],
    ["Telegram", data.telegram_url], ["Discord", data.discord_url],
    ["Instagram", data.instagram_url], ["Facebook", data.facebook_url],
    ["YouTube", data.youtube_url], ["Medium", data.medium_url],
    ["GitHub", data.github_url], ["Reddit", data.reddit_url],
    ["TikTok", data.tiktok_url], ["Other links", data.other_links || data.other_social_links]
  ];
  return <div className="premium-profile showcase-profile" style={data.token_background_url ? {backgroundImage:`linear-gradient(rgba(7,13,22,.88),rgba(7,13,22,.94)),url("${data.token_background_url}")`,backgroundSize:"cover",backgroundPosition:"center"} : undefined}>
    <div className="premium-profile-main">
      <div className="premium-project-logo">{logo ? <img src={logo} alt="Verified project logo"/> : <span>LOGO</span>}</div>
      <div className="premium-project-copy">
        <div className="tier-label">{profile ? "VERIFIED PROJECT INFORMATION" : "MEMBERSHIP PROFILE"}</div>
        <h3>{profile ? (data.project_name || data.token_name || "Verified project") : "Project details not added"}</h3>
        <p>{profile?.payload?.project_description || "Logo, website and social links will appear here after an authorized project representative submits them through membership and CDEX approves the information."}</p>
      </div>
    </div>
    <div className="premium-project-links">
      {links.map(([label,url]) => url
        ? <a className="premium-project-link" key={label} href={url} target="_blank" rel="noreferrer"><span>{label}</span><strong>Visit <ExternalLink size={12}/></strong></a>
        : <div className="premium-project-link is-empty" key={label}><span>{label}</span><strong>Not added</strong></div>)}
    </div>
    {profile && <p className="muted premium-approved-note">Approved project information · {profile.starts_at ? new Date(profile.starts_at).toLocaleDateString() : "Verified"}</p>}
    {!profile && <a className="outline-btn premium-add-link" href="/premium">Add project information through membership <ExternalLink size={13}/></a>}
  </div>;}
