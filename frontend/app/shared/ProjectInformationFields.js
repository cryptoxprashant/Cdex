export const TOKEN_NETWORKS = ["Ethereum","BNB Chain","Solana","Base","Polygon","Arbitrum","Avalanche","Optimism","Sonic","Tron","Robinhood Chain","Sui","TON","Aptos","Sei","zkSync Era","Linea","Scroll","Mantle","Berachain"];
export const PAYMENT_NETWORKS = [
  { id: "ethereum", name: "Ethereum", standard: "USDT · ERC-20" },
  { id: "bsc", name: "BNB Chain", standard: "BSC-USD · BEP-20" },
  { id: "polygon", name: "Polygon", standard: "USDT0 · Polygon" },
  { id: "solana", name: "Solana", standard: "USDT · SPL" }
];

export function PaymentNetworkSelector({ value, onChange }) {
  return <div className="payment-network-grid">{PAYMENT_NETWORKS.map(method=><button type="button" key={method.id} className={value===method.id?"payment-network selected":"payment-network"} onClick={()=>onChange(method.id)}><b>{method.name}</b><span>{method.standard}</span></button>)}</div>;
}

const SOCIAL_FIELDS = [
  ["website_url","Website URL","https://project.com"],
  ["x_url","X / Twitter URL","https://x.com/..."],
  ["telegram_url","Telegram URL","https://t.me/..."],
  ["discord_url","Discord URL","https://discord.gg/..."],
  ["instagram_url","Instagram URL","https://instagram.com/..."],
  ["facebook_url","Facebook URL","https://facebook.com/..."],
  ["youtube_url","YouTube URL","https://youtube.com/..."],
  ["medium_url","Medium URL","https://medium.com/..."],
  ["github_url","GitHub URL","https://github.com/..."],
  ["reddit_url","Reddit URL","https://reddit.com/..."],
  ["tiktok_url","TikTok URL","https://tiktok.com/@..."],
  ["other_social_links","Other social links","Other official profiles"]
];

export default function ProjectInformationFields({ tier = 1 }) {
  return <>
    {Array.from({length: Math.min(3, Math.max(1, Number(tier) || 1))}, (_, index) => {
      const n = index + 1;
      const prefix = `token_${n}_`;
      const title = n === 1 ? "TOKEN 1 DETAILS" : `TOKEN ${n} DETAILS`;
      return <div key={n} className="cdex-token-information" style={{gridColumn:"1 / -1",display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:"10px 14px",padding:"14px",border:"1px solid #28364a",borderRadius:7,marginTop:8}}>
        <div style={{gridColumn:"1 / -1",fontWeight:700,color:"#eaf0f7"}}>{title} — independent project information</div>
        <label>Token {n} name<input required name={prefix+"name"} placeholder="Project or token name"/></label>
        <label>Token {n} symbol<input required name={prefix+"symbol"} placeholder="e.g. CDEX" maxLength={20}/></label>
        <label>Token {n} blockchain network<select required name={prefix+"network"} defaultValue=""><option value="" disabled>Select token network</option>{TOKEN_NETWORKS.map(network=><option key={network}>{network}</option>)}</select></label>
        <label>Token {n} contract address<input required name={prefix+"address"} placeholder="Token contract address"/></label>
        <label>Token {n} logo<input type="file" name={prefix+"logo_file"} accept="image/png,image/jpeg,image/webp,image/gif"/></label>
        <label>Token {n} background image<input type="file" name={prefix+"background_file"} accept="image/png,image/jpeg,image/webp,image/gif"/></label>
        {SOCIAL_FIELDS.map(([field,label,placeholder])=><label key={field}>Token {n} {label}<input name={prefix+field} type={field==="other_social_links"?"text":"url"} placeholder={placeholder}/></label>)}
        <label style={{gridColumn:"1 / -1"}}>Token {n} project description<textarea name={prefix+"description"} rows="3" placeholder="Describe this token and its project"/></label>
      </div>;
    })}
    <label style={{gridColumn:"1 / -1"}}>Order contact email<input type="email" required name="contact_email" placeholder="you@project.com"/></label>
  </>;
}
