'use client';
import {useState} from 'react';
import {NETWORK_ASSETS,tokenIdentity,pairTokenArtwork,safeImageUrl} from './asset-identity.mjs';
import './AssetIcons.css';
export function NetworkIcon({chain,size=20}) {
 const network=NETWORK_ASSETS[chain];const [failed,setFailed]=useState('');
 return network&&failed!==network.src?<img className="asset-network-icon" src={network.src} width={size} height={size} alt={`${network.name} network logo`} onError={()=>setFailed(network.src)} decoding="async"/>:<span className="asset-network-fallback" aria-label={network?`${network.name} logo unavailable`:"All or unknown networks"}>◉</span>;
}
export function NetworkBadge({chain}) {
 const network=NETWORK_ASSETS[chain];
 return <span className="asset-network-badge" style={{'--asset-network-color':network?.color||'#91a4b8'}}><NetworkIcon chain={chain}/><span>{network?.name||chain||'Unknown network'}</span></span>;
}
export function NetworkSelect({value,defaultValue,onChange,children,className='',...props}) {
 const [selected,setSelected]=useState(defaultValue||'all');const chain=value??selected;
 return <span className="asset-network-select"><NetworkIcon chain={chain}/><select {...props} className={className} value={value} defaultValue={value===undefined?defaultValue:undefined} onChange={e=>{setSelected(e.target.value);onChange?.(e)}}>{children}</select></span>;
}
function TokenImage({src,identity,label,size}) {
 const [failed,setFailed]=useState(false);
 return <span className="asset-token-icon" style={{width:size,height:size}} data-token-identity={identity||undefined}>
 {src&&!failed?<img src={src} width={size} height={size} alt={`${label||'Token'} logo (provider metadata)`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span className="asset-token-fallback" role="img" aria-label={`${label||'Token'} logo unavailable`}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="m12 7 5 5-5 5-5-5z"/></svg></span>}
 </span>;
}
export function TokenIcon({chain,address,pair,artwork,label,size=28}) {
 const identity=tokenIdentity(chain,address);
 // artwork is only supplied by the identity-matching resolver, not by symbol lookup.
 const src=identity?(pair?pairTokenArtwork(pair,chain,address):safeImageUrl(artwork)):null;
 // Remount on identity or URL changes: a failed/stale image can never leak between rows.
 return <TokenImage key={`${identity||'unknown'}:${src||'fallback'}`} src={src} identity={identity} label={label} size={size}/>;
}
export function LiquidityMark({value}) {
 const valid=value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0;
 return <i className={`asset-liquidity-mark ${!valid?'unknown':Number(value)===0?'empty':'reported'}`} title={!valid?'Liquidity unavailable':Number(value)===0?'Reported zero liquidity':'Reported liquidity; not a safety or freshness rating'} aria-label={!valid?'Liquidity unavailable':Number(value)===0?'Zero reported liquidity':'Reported liquidity'}/>;
}
