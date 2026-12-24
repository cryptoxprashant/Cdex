// Presentation identities only: never infer a contract from a ticker symbol.
export const NETWORK_ASSETS = Object.freeze(Object.fromEntries([
 ['ethereum','Ethereum','#627eea'],['bsc','BNB Chain','#f0b90b'],['solana','Solana','#9945ff'],['base','Base','#0052ff'],
 ['polygon','Polygon','#8247e5'],['arbitrum','Arbitrum','#28a0f0'],['avalanche','Avalanche','#e84142'],['optimism','Optimism','#ff0420'],
 ['fantom','Sonic','#ffffff'],['tron','Tron','#ff0013'],['robinhood','Robinhood Chain','#ccff00'],['sui','Sui','#4da2ff'],
 ['ton','TON','#0098ea'],['aptos','Aptos','#ffffff'],['sei','Sei','#9e1f19'],['zksync','zkSync Era','#8c8dfc'],
 ['linea','Linea','#61dfff'],['scroll','Scroll','#ffeeda'],['mantle','Mantle','#65b3ae'],['berachain','Berachain','#b8854d']
].map(([id,name,color])=>[id,{id,name,color,src:id==='robinhood'?'https://cdn.robinhood.com/assets/generated_assets/hoodchain_docsite/feather-dark.svg':`/networks/${id}.svg`}])));
const EVM = new Set(['ethereum','bsc','base','polygon','arbitrum','avalanche','optimism','fantom','robinhood','sei','zksync','linea','scroll','mantle','berachain']);
export function tokenIdentity(chain, address) {
 if (!NETWORK_ASSETS[chain] || typeof address !== 'string' || !address || address.trim() !== address) return null;
 if (EVM.has(chain)) return /^0x[0-9a-f]{40}$/i.test(address) ? `${chain}:${address.toLowerCase()}` : null;
 return `${chain}:${address}`; // Native identifiers, notably Solana, remain case-sensitive.
}
export function safeImageUrl(value) {
 if (typeof value !== 'string') return null;
 try {const u=new URL(value);return u.protocol==='https:' && !u.username && !u.password ? u.href : null;}catch{return null;}
}
export function pairTokenArtwork(pair, chain, address) {
 const key=tokenIdentity(chain,address);
 if (!key || pair?.chain!==chain) return null;
 for (const side of ['token0','token1']) if (tokenIdentity(pair.chain,pair[side+'_address'])===key) return safeImageUrl(pair[side+'_image_url']);
 return null;
}
export function findTokenArtwork(pairs,chain,address) {
 if(!tokenIdentity(chain,address))return null;
 for(const pair of pairs || []){const src=pairTokenArtwork(pair,chain,address);if(src)return src;}
 return null;
}
export function movementClass(value) {
 if(value===null||value===undefined||value===''||!Number.isFinite(Number(value)))return 'asset-neutral';
 return Number(value)>0?'asset-positive':Number(value)<0?'asset-negative':'asset-neutral';
}
