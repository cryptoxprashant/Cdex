// A successful browser fetch or a legacy database check is not provider freshness.
export function describeMarketFreshness(pair, now = Date.now()) {
  const f = pair?.market_freshness;
  if (!f || f.state !== 'success' || !f.last_successful_at) {
    return { label: 'Freshness unverified', title: 'Stored market snapshot. No verified successful market refresh is available for this pool.', state: 'unknown' };
  }
  const age = now - Date.parse(f.last_successful_at);
  if (!Number.isFinite(age) || age < 0) {
    return { label: 'Freshness unverified', title: 'The market refresh timestamp could not be verified.', state: 'unknown' };
  }
  const minutes = Math.floor(age / 60000);
  const elapsed = minutes < 1 ? 'less than 1m' : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h`;
  const ttl = Number(f.refresh_target_ms);
  const expired = Number.isFinite(ttl) && ttl > 0 ? age >= ttl : age >= 60000;
  if (f.stale !== false || expired) return { label: `Stale snapshot · ${elapsed}`, title: 'Last successful market fetch is older than its refresh target. Prices and liquidity can have changed.', state: 'stale' };
  return { label: `Fetched ${elapsed} ago`, title: 'Time of last successful pool-data fetch, not the last trade or a guarantee of a live executable price.', state: 'observed' };
}
