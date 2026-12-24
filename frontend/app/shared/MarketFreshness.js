'use client';
import { useEffect, useState } from 'react';
import { describeMarketFreshness } from './market-freshness.mjs';

export default function MarketFreshness({ pair }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const freshness = now === null ? { label: 'Freshness unverified', title: 'Checking snapshot age', state: 'unknown' } : describeMarketFreshness(pair, now);
  return <small title={freshness.title} aria-label={freshness.title}
    style={{ display: 'block', color: freshness.state === 'stale' ? '#ffc57a' : '#cad5e2', fontSize: '10px', whiteSpace: 'normal' }}>
    {freshness.label}
  </small>;
}
