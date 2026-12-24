// Market-data transport only. Never use for payment RPCs, wallet auth or security checks.
// Limits count ATTEMPTS conservatively; accounting is process-local, not an account
// quota report or a restart-safe budget. Durable accounting requires separate approval.
export function createMarketProvider({ fetchImpl = globalThis.fetch, now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  limits = { minute: 60, day: 250, month: 7500 } } = {}) {
  const inflight = new Map();
  let counters = {}, cooldownUntil = 0, attempted = 0, completed = 0, failed = 0;
  function periods() {
    const date = new Date(now()).toISOString();
    return { minute: date.slice(0, 16), day: date.slice(0, 10), month: date.slice(0, 7) };
  }
  function normalizePeriods() {
    for (const [name, period] of Object.entries(periods())) {
      if (counters[name]?.period !== period) counters[name] = { period, attempts: 0 };
    }
  }
  function localError(message, status = 429) {
    return Object.assign(new Error(message), { status, code: 'MARKET_PROVIDER_UNAVAILABLE' });
  }
  function reserve() {
    normalizePeriods();
    if (now() < cooldownUntil) throw localError('Market provider cooling down');
    for (const name of Object.keys(counters)) {
      if (counters[name].attempts >= limits[name]) throw localError('Market request budget exhausted');
    }
    for (const counter of Object.values(counters)) counter.attempts++;
    attempted++;
  }
  async function request(input, options = {}) {
    const url = new URL(input);
    if (url.origin !== 'https://api.coingecko.com' || !url.pathname.startsWith('/api/v3/onchain/') ||
        url.username || url.password || url.hash || [...url.searchParams.keys()].some(k => /key|token_auth|secret/i.test(k)) ||
        (options.method && options.method !== 'GET')) throw localError('Invalid market request', 400);
    // Addresses and query values remain case-sensitive. No credentials in cache keys.
    const key = url.href;
    let pending = inflight.get(key);
    if (!pending) {
      if (inflight.size >= 100) throw localError('Market request queue is full');
      pending = (async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          reserve();
          let response;
          try {
            // Isolate a shared fetch from a single disconnected consumer's signal.
            response = await fetchImpl(url.href, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) });
          } catch {
            failed++;
            if (attempt === 0) { await sleep(1000); continue; }
            throw localError('Market provider transport failed', 502);
          }
          if (response.ok) { completed++; return response; }
          failed++;
          if (response.status === 429) {
            const retry = response.headers.get('retry-after');
            const seconds = retry === null ? NaN : Number(retry);
            const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retry) - now();
            cooldownUntil = Math.max(cooldownUntil, now() + Math.max(60000, Number.isFinite(delay) ? delay : 60000));
          }
          if ([500, 502, 503, 504].includes(response.status) && attempt === 0) {
            await response.body?.cancel();
            await sleep(1000);
            continue;
          }
          return response;
        }
      })();
      inflight.set(key, pending);
      pending.finally(() => { if (inflight.get(key) === pending) inflight.delete(key); }).catch(() => {});
    }
    return (await pending).clone();
  }
  function status() {
    normalizePeriods();
    return { accounting_scope: 'process_since_start_not_account_usage', durable: false,
      attempted, completed, failed, inflight: inflight.size,
      cooldown_until: cooldownUntil ? new Date(cooldownUntil).toISOString() : null,
      periods: structuredClone(counters), limits: { ...limits } };
  }
  return { request, status };
}
export const marketProvider = createMarketProvider();
export const marketFetch = (...args) => marketProvider.request(...args);
