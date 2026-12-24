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
  const background = data.token_background_url || data.background_image_url || "";
  const links = [
    ["Website", data.website_url], ["X / Twitter", data.x_url],
    ["Telegram", data.telegram_url], ["Discord", data.discord_url],
    ["Instagram", data.instagram_url], ["Facebook", data.facebook_url],
    ["YouTube", data.youtube_url], ["Medium", data.medium_url],
    ["GitHub", data.github_url], ["Reddit", data.reddit_url],
    ["TikTok", data.tiktok_url]
  ];
  const hasSocial = links.some(([,url]) => url) || data.other_links || data.other_social_links;
  return <div className="premium-profile showcase-profile" style={background ? {backgroundImage:`linear-gradient(145deg,rgba(7,13,22,.48),rgba(7,13,22,.78)),url("${background}")`,backgroundSize:"cover",backgroundPosition:"center"} : undefined}>
    <div className="premium-profile-main">
      <div className="premium-project-logo">{logo ? <img src={logo} alt="Project logo"/> : <span>LOGO</span>}</div>
      <div className="premium-project-copy">
        <div className="tier-label">{profile ? "APPROVED MEMBERSHIP PROFILE" : "MEMBERSHIP PROFILE"}</div>
        <h3>{profile ? (data.project_name || data.token_name || "Verified project") : "Project details not added"}</h3>
        {profile && <div className="premium-token-identity">
          {data.token_symbol && <span>{data.token_symbol}</span>}
          {profile.chain && <span>{String(profile.chain).toUpperCase()}</span>}
        </div>}
        <p>{profile?.payload?.project_description || "Project information will appear here after an authorized representative submits it through membership and CDEX approves it."}</p>
      </div>
    </div>
    {profile && <div className="premium-token-contract">
      <span>CONTRACT ADDRESS</span>
      <code title={profile.token_address || ""}>{profile.token_address || "Not supplied"}</code>
    </div>}
    {hasSocial && <div className="premium-profile-section-label">OFFICIAL LINKS</div>}
    <div className="premium-project-links">
      {links.filter(([,url]) => url).map(([label,url]) =>
        <a className="premium-project-link" key={label} href={url} target="_blank" rel="noreferrer"><span>{label}</span><strong>Visit <ExternalLink size={12}/></strong></a>)}
      {(data.other_links || data.other_social_links) && <div className="premium-project-link"><span>Other links</span><strong className="premium-other-links">{data.other_links || data.other_social_links}</strong></div>}
      {!hasSocial && <p className="muted">No official social links have been submitted.</p>}
    </div>
    {profile && <p className="muted premium-approved-note">Approved project information · {profile.starts_at ? new Date(profile.starts_at).toLocaleDateString() : "Verified"}</p>}
    {!profile && <a className="outline-btn premium-add-link" href="/premium">Add project information through membership <ExternalLink size={13}/></a>}
  </div>;
}
