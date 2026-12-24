// Pure, dependency-injected scanner operations. No database, environment or startup side effects.
const timestamp = value => value ? Date.parse(value) : NaN;
export function refreshDelay(row, now = Date.now()) {
  const age = now - timestamp(row.pair_created_at);
  if (age >= 0 && age < 30 * 60000) return 2 * 60000;
  if (Number(row.volume_24h_usd) >= 10000) return 5 * 60000;
  if (Number(row.volume_24h_usd) > 0) return 60 * 60000;
  return 24 * 60 * 60000;
}
export function poolIdentity(chain, address) {
  // Never fold a case-sensitive native address (notably Solana) into another.
  return `${chain}:${address}`;
}
export async function loadNetworkPages(request, configured, maxPages = 50) {
  const seen = new Set(), ids = new Set();
  for (let page = 1; page <= maxPages; page++) {
    const body = await request(`/networks?page=${page}`);
    if (!Array.isArray(body?.data)) throw new Error('Invalid network response');
    if (body.data.length === 0) return configured.filter(n => ids.has(n.geckoId));
    let added = 0;
    for (const item of body.data) {
      if (typeof item?.id !== 'string' || !item.id) throw new Error('Invalid network identity');
      if (!seen.has(item.id)) { seen.add(item.id); ids.add(item.id); added++; }
    }
    if (!added) throw new Error('Network pagination did not advance');
  }
  throw new Error('Network pagination limit exceeded');
}
export function createRefreshTracker({ now = Date.now, maxPools = 2000 } = {}) {
  const pools = new Map(), networks = new Map();
  function network(id) {
    if (!networks.has(id)) networks.set(id, { attempted: 0, succeeded: 0, missing: 0, invalid: 0, failed: 0 });
    return networks.get(id);
  }
  function put(key, value) {
    if (!pools.has(key) && pools.size >= maxPools) pools.delete(pools.keys().next().value);
    pools.set(key, value);
  }
  async function refresh({ chain, rows, request, save }) {
    const unique = [...new Map(rows.map(row => [row.pair_address, row])).values()];
    const selected = unique.filter(row => typeof row.pair_address === 'string' && row.pair_address &&
      (pools.get(poolIdentity(chain, row.pair_address))?.nextDue || 0) <= now())
      .sort((a, b) => refreshDelay(a, now()) - refreshDelay(b, now())).slice(0, 30);
    const stats = network(chain);
    if (!selected.length) return { selected: 0, succeeded: 0, missing: 0, invalid: 0 };
    const at = new Date(now()).toISOString();
    for (const row of selected) {
      const key = poolIdentity(chain, row.pair_address);
      put(key, { ...pools.get(key), last_attempted_at: at, nextDue: now() + 60000 });
    }
    stats.attempted += selected.length;
    stats.last_attempted_at = at;
    let succeeded = 0, missing = 0, invalid = 0;
    const committed = new Set();
    try {
      const body = await request(selected.map(row => row.pair_address));
      if (!Array.isArray(body?.data) || (body.included !== undefined && !Array.isArray(body.included))) throw new Error('Invalid pool response');
      const requested = new Map(selected.map(row => [row.pair_address, row]));
      const returned = new Map();
      for (const resource of body.data) {
        const address = resource?.attributes?.address;
        if (!requested.has(address) || returned.has(address)) { invalid++; continue; }
        returned.set(address, resource);
      }
      for (const row of selected) {
        const key = poolIdentity(chain, row.pair_address), entry = pools.get(key);
        const resource = returned.get(row.pair_address);
        if (!resource) { missing++; put(key, { ...entry, state: 'missing', nextDue: now() + 5 * 60000 }); continue; }
        const a = resource.attributes;
        const required = [a.base_token_price_usd, a.reserve_in_usd, a.volume_usd?.h24];
        if (required.some(value => !['number', 'string'].includes(typeof value) || String(value).trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0)) {
          invalid++;
          put(key, { ...entry, state: 'incomplete', nextDue: now() + 5 * 60000 });
          continue;
        }
        // save returns changed only when a validated row was actually persisted.
        const result = await save(resource, body.included || []);
        if (!result?.saved) { invalid++; put(key, { ...entry, state: 'invalid' }); continue; }
        succeeded++;
        committed.add(key);
        const successfulAt = new Date(now()).toISOString();
        put(key, { ...entry, state: 'success', last_successful_at: successfulAt,
          optional_fields: {
            market_cap_usd: a.market_cap_usd == null ? 'unknown_or_retained' : 'returned',
            transactions_h24: a.transactions?.h24 == null ? 'unknown_or_retained' : 'returned',
            price_change_h24: a.price_change_percentage?.h24 == null ? 'unknown_or_retained' : 'returned'
          },
          last_data_update_at: result.changed ? successfulAt : entry?.last_data_update_at || null,
          nextDue: now() + refreshDelay({ ...row, volume_24h_usd: a.volume_usd.h24 }, now()) });
        stats.last_successful_at = successfulAt;
      }
      return { selected: selected.length, succeeded, missing, invalid };
    } catch (error) {
      stats.failed++;
      for (const row of selected) {
        const key = poolIdentity(chain, row.pair_address), entry = pools.get(key);
        // Do not erase success already committed earlier in a partial batch.
        if (!committed.has(key)) put(key, { ...entry, state: 'failed', nextDue: now() + 5 * 60000 });
      }
      throw error;
    } finally {
      stats.succeeded += succeeded; stats.missing += missing; stats.invalid += invalid;
    }
  }
  function freshness(row) {
    const entry = pools.get(poolIdentity(row.chain, row.pair_address));
    const age = now() - timestamp(entry?.last_successful_at);
    return { ...row, market_freshness: {
      scope: 'process_local_observation', last_attempted_at: entry?.last_attempted_at || null,
      last_successful_at: entry?.last_successful_at || null, last_data_update_at: entry?.last_data_update_at || null,
      state: !entry ? 'unknown' : entry.state,
      refresh_target_ms: refreshDelay(row, now()),
      stale: entry?.state !== 'success' || !Number.isFinite(age) || age < 0 || age >= refreshDelay(row, now()),
      field_scope: 'price_liquidity_volume_only', optional_fields: entry?.optional_fields || null,
      legacy_checked_at_is_not_proof_of_success: true
    } };
  }
  return { refresh, freshness, status: () => ({ durable: false, networks: Object.fromEntries([...networks].map(([k,v])=>[k,{...v}])), tracked_pools: pools.size }) };
}
