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

export default function ProjectInformationFields({ tier = 1 }) {
  return <>
    <label>Project / token name<input required name="project_name" placeholder="Project or token name"/></label>
    <label>Token symbol<input required name="token_symbol" placeholder="e.g. CDEX" maxLength={20}/></label>
    <label>Blockchain network<select required name="blockchain_network" defaultValue=""><option value="" disabled>Select token network</option>{TOKEN_NETWORKS.map(n=><option key={n}>{n}</option>)}</select></label>
    <label>Token contract address<input required name="token_contract_address" placeholder="Token contract address"/></label>
    {Number(tier) >= 2 && <>
      <div style={{gridColumn:"1 / -1"}}>TOKEN 2 DETAILS</div>
      <label>Token 2 name<input required name="additional_token_2_name" placeholder="Second project or token name"/></label>
      <label>Token 2 symbol<input required name="additional_token_2_symbol" placeholder="Second token symbol" maxLength={20}/></label>
      <label>Token 2 blockchain network<select required name="additional_token_2_network" defaultValue=""><option value="" disabled>Select token network</option>{TOKEN_NETWORKS.map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Token 2 contract address<input required name="additional_token_2_contract_address" placeholder="Second token contract address"/></label>
    </>}
    {Number(tier) >= 3 && <>
      <div style={{gridColumn:"1 / -1"}}>TOKEN 3 DETAILS</div>
      <label>Token 3 name<input required name="additional_token_3_name" placeholder="Third project or token name"/></label>
      <label>Token 3 symbol<input required name="additional_token_3_symbol" placeholder="Third token symbol" maxLength={20}/></label>
      <label>Token 3 blockchain network<select required name="additional_token_3_network" defaultValue=""><option value="" disabled>Select token network</option>{TOKEN_NETWORKS.map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Token 3 contract address<input required name="additional_token_3_contract_address" placeholder="Third token contract address"/></label>
    </>}
    <label>Contact email<input type="email" required name="contact_email" placeholder="you@project.com"/></label>
    <label>Website URL<input type="url" name="website_url" placeholder="https://project.com"/></label>
    <label>X / Twitter URL<input type="url" name="x_url" placeholder="https://x.com/..."/></label>
    <label>Telegram URL<input type="url" name="telegram_url" placeholder="https://t.me/..."/></label>
    <label>Discord URL<input type="url" name="discord_url" placeholder="https://discord.gg/..."/></label>
    <label>Instagram URL<input type="url" name="instagram_url" placeholder="https://instagram.com/..."/></label>
    <label>Facebook URL<input type="url" name="facebook_url" placeholder="https://facebook.com/..."/></label>
    <label>YouTube URL<input type="url" name="youtube_url" placeholder="https://youtube.com/..."/></label>
    <label>Medium URL<input type="url" name="medium_url" placeholder="https://medium.com/..."/></label>
    <label>GitHub URL<input type="url" name="github_url" placeholder="https://github.com/..."/></label>
    <label>Reddit URL<input type="url" name="reddit_url" placeholder="https://reddit.com/..."/></label>
    <label>TikTok URL<input type="url" name="tiktok_url" placeholder="https://tiktok.com/@..."/></label>
    <label>Other social links<input name="other_social_links" placeholder="Other official profiles"/></label>
    <label style={{gridColumn:"1 / -1"}}>Project description<textarea name="project_description" rows="3" placeholder="Project overview and official information"/></label>
  </>;
}
