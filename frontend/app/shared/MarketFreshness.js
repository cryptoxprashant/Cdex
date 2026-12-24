import { describeMarketFreshness } from './market-freshness.mjs';

export default function MarketFreshness({ pair }) {
  const freshness = describeMarketFreshness(pair);
  return <small title={freshness.title} aria-label={freshness.title}
    style={{ display: 'block', color: freshness.state === 'stale' ? '#ffc57a' : '#cad5e2', fontSize: '10px', whiteSpace: 'normal' }}>
    {freshness.label}
  </small>;
}
