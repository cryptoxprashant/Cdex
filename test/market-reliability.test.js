import test from 'node:test';
import assert from 'node:assert/strict';
import { createMarketProvider } from '../src/market-provider.js';
import { createRefreshTracker, loadNetworkPages, poolIdentity, refreshDelay } from '../src/market-refresh.js';

const url = 'https://api.coingecko.com/api/v3/onchain/networks/solana/pools/Pool';
const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const resource = (address, attrs = {}) => ({ attributes: { address, base_token_price_usd: '1', reserve_in_usd: '100', volume_usd: { h24: '10' }, ...attrs } });
const row = address => ({ chain: 'solana', pair_address: address, volume_24h_usd: 10 });
const save = async () => ({ saved: true, changed: true });

test('shared transport coalesces concurrent GETs and clones bodies', async () => {
  let calls = 0;
  const provider = createMarketProvider({ fetchImpl: async () => { calls++; return json({ value: 1 }); } });
  const responses = await Promise.all([provider.request(url), provider.request(url)]);
  assert.deepEqual(await Promise.all(responses.map(r => r.json())), [{ value: 1 }, { value: 1 }]);
  assert.equal(calls, 1);
  assert.equal(provider.status().attempted, 1);
});
test('different-case native addresses do not share requests', async () => {
  let calls = 0;
  const p = createMarketProvider({ fetchImpl: async () => { calls++; return json({}); } });
  await Promise.all([p.request(url), p.request(url.replace('Pool', 'pool'))]);
  assert.equal(calls, 2);
  assert.notEqual(poolIdentity('solana', 'Aa'), poolIdentity('solana', 'aa'));
});
test('budget admission is conservative and periods roll over in UTC', async () => {
  let clock = Date.parse('2026-12-31T23:59:59Z');
  const p = createMarketProvider({ now: () => clock, limits: { minute: 1, day: 1, month: 1 }, fetchImpl: async () => json({}) });
  await p.request(url);
  await assert.rejects(p.request(url), /budget exhausted/);
  clock += 2000;
  await p.request(url);
  assert.equal(p.status().periods.month.period, '2027-01');
  assert.equal(p.status().attempted, 2);
  assert.equal(p.status().durable, false);
});
test('429 enforces shared Retry-After cooldown without retrying', async () => {
  let calls = 0;
  const clock = Date.parse('2026-12-24T00:00:00Z');
  const p = createMarketProvider({ now: () => clock, fetchImpl: async () => { calls++; return new Response('{}', { status: 429, headers: { 'retry-after': '120' } }); } });
  assert.equal((await p.request(url)).status, 429);
  await assert.rejects(p.request(url + '2'), /cooling down/);
  assert.equal(calls, 1);
  assert.equal(p.status().cooldown_until, '2026-12-24T00:02:00.000Z');
});
test('transport errors retry once, never reveal provider exception text', async () => {
  let calls = 0;
  const p = createMarketProvider({ sleep: async () => {}, fetchImpl: async () => { calls++; throw new Error('SECRET'); } });
  await assert.rejects(p.request(url), error => error.status === 502 && !error.message.includes('SECRET'));
  assert.equal(calls, 2);
  assert.equal(p.status().attempted, 2);
});
test('503 retries once, 403 does not retry, retry consumes admission', async () => {
  let calls = 0;
  const p = createMarketProvider({ sleep: async () => {}, fetchImpl: async () => { calls++; return calls === 1 ? new Response('{}', { status: 503 }) : json({}); } });
  assert.equal((await p.request(url)).status, 200); assert.equal(calls, 2);
  const denied = createMarketProvider({ fetchImpl: async () => { calls++; return new Response('{}', { status: 403 }); } });
  assert.equal((await denied.request(url)).status, 403); assert.equal(calls, 3);
});
test('market transport rejects other origins, secrets in URLs and write methods', async () => {
  const p = createMarketProvider({ fetchImpl: () => assert.fail('should not fetch') });
  for (const input of ['https://other.example/api/v3/onchain/pools', url + '?api_key=secret', 'https://name:secret@api.coingecko.com/api/v3/onchain/pools']) {
    await assert.rejects(p.request(input), /Invalid market request/);
  }
  await assert.rejects(p.request(url, { method: 'POST' }), /Invalid market request/);
});
test('network enumeration reads all pages before applying configured mappings', async () => {
  const requested = [];
  const configured = [{ id: 'ethereum', geckoId: 'eth' }, { id: 'solana', geckoId: 'solana' }, { id: 'missing', geckoId: 'missing' }];
  const result = await loadNetworkPages(async path => { requested.push(path); return { data: requested.length === 1 ? [{ id: 'eth' }] : requested.length === 2 ? [{ id: 'solana' }] : [] }; }, configured);
  assert.deepEqual(result.map(n => n.id), ['ethereum', 'solana']);
  assert.equal(requested.length, 3);
});
test('network pagination fails safely on repeated pages, malformed bodies and bound', async () => {
  await assert.rejects(loadNetworkPages(async () => ({ data: [{ id: 'eth' }] }), []), /did not advance/);
  await assert.rejects(loadNetworkPages(async () => ({}), []), /Invalid network/);
  await assert.rejects(loadNetworkPages(async () => ({ data: [{ id: 'eth' }] }), [], 1), /limit exceeded/);
});
test('missing and unexpected resources never save or count as successful', async () => {
  const t = createRefreshTracker(); let saves = 0;
  const result = await t.refresh({ chain: 'solana', rows: [row('Aa')], request: async () => ({ data: [resource('aa')] }), save: async () => { saves++; } });
  assert.deepEqual(result, { selected: 1, succeeded: 0, missing: 1, invalid: 1 });
  assert.equal(saves, 0);
  assert.equal(t.freshness(row('Aa')).market_freshness.last_successful_at, null);
});
test('empty provider response is missing, not successful data refresh', async () => {
  const t = createRefreshTracker();
  const result = await t.refresh({ chain: 'solana', rows: [row('A')], request: async () => ({ data: [] }), save });
  assert.equal(result.missing, 1); assert.equal(result.succeeded, 0);
});
test('partial and null-heavy values never overwrite stored data or stamp success', async () => {
  for (const attrs of [{ reserve_in_usd: null }, { base_token_price_usd: 'NaN' }, { volume_usd: {} }]) {
    const t = createRefreshTracker();
    const result = await t.refresh({ chain: 'solana', rows: [row('A')], request: async () => ({ data: [resource('A', attrs)] }), save: () => assert.fail('incomplete save') });
    assert.equal(result.invalid, 1);
    assert.equal(t.freshness(row('A')).market_freshness.last_successful_at, null);
  }
});
test('genuine zero liquidity and turnover remain valid; duplicate rows save once', async () => {
  const t = createRefreshTracker(); let saves = 0;
  const r = resource('A', { reserve_in_usd: '0', volume_usd: { h24: 0 } });
  const result = await t.refresh({ chain: 'solana', rows: [row('A'), row('A')], request: async () => ({ data: [r, r] }), save: async () => { saves++; return { saved: true, changed: true }; } });
  assert.equal(saves, 1); assert.equal(result.succeeded, 1); assert.equal(result.invalid, 1);
});
test('attempt, success and changed-data timestamps are independent', async () => {
  let clock = Date.parse('2026-12-24T00:00:00Z');
  const t = createRefreshTracker({ now: () => clock });
  const request = async () => ({ data: [resource('A')] });
  await t.refresh({ chain: 'solana', rows: [row('A')], request, save });
  const first = t.freshness(row('A')).market_freshness;
  clock += 3600001;
  await t.refresh({ chain: 'solana', rows: [row('A')], request, save: async () => ({ saved: true, changed: false }) });
  const second = t.freshness(row('A')).market_freshness;
  assert.notEqual(second.last_attempted_at, first.last_attempted_at);
  assert.notEqual(second.last_successful_at, first.last_successful_at);
  assert.equal(second.last_data_update_at, first.last_data_update_at);
  clock += 3600001;
  await assert.rejects(t.refresh({ chain: 'solana', rows: [row('A')], request: async () => { throw Error('failure'); }, save }));
  const failed = t.freshness(row('A')).market_freshness;
  assert.equal(failed.last_successful_at, second.last_successful_at);
  assert.equal(failed.stale, true);
});
test('partial database failure preserves earlier committed success in counters', async () => {
  const t = createRefreshTracker(); let saves = 0;
  await assert.rejects(t.refresh({ chain: 'solana', rows: [row('A'), row('B')], request: async () => ({ data: [resource('A'), resource('B')] }), save: async () => { if (++saves === 2) throw Error('db'); return { saved: true, changed: true }; } }));
  assert.equal(t.status().networks.solana.succeeded, 1);
  assert.equal(t.status().networks.solana.failed, 1);
  assert.ok(t.freshness(row('A')).market_freshness.last_successful_at);
  assert.equal(t.freshness(row('B')).market_freshness.last_successful_at, null);
});
test('tracker bounds selection and retained state; legacy rows remain unknown', async () => {
  const t = createRefreshTracker({ maxPools: 30 });
  let count;
  const result = await t.refresh({ chain: 'solana', rows: Array.from({ length: 100 }, (_,i) => row(String(i))), request: async addresses => { count = addresses.length; return { data: addresses.map(a => resource(a)) }; }, save });
  assert.equal(count, 30); assert.equal(result.succeeded, 30);
  assert.equal(t.freshness(row('legacy')).market_freshness.state, 'unknown');
  assert.equal(t.freshness(row('legacy')).market_freshness.stale, true);
});
test('adaptive periods prioritize young and active, never infer inactivity from failure', () => {
  const now = Date.parse('2026-12-24T00:15:00Z');
  assert.equal(refreshDelay({ pair_created_at: '2026-12-24T00:00:00Z' }, now), 120000);
  assert.equal(refreshDelay({ volume_24h_usd: 10000 }, now), 300000);
  assert.equal(refreshDelay({ volume_24h_usd: 1 }, now), 3600000);
  assert.equal(refreshDelay({ volume_24h_usd: 0 }, now), 86400000);
});

test('recent failure is stale even when previous success was within its TTL',async()=>{
 let clock=Date.parse('2026-12-24T00:00:00Z');
 const t=createRefreshTracker({now:()=>clock});
 await t.refresh({chain:'solana',rows:[row('A')],request:async()=>({data:[resource('A')]}),save});
 assert.equal(t.freshness(row('A')).market_freshness.stale,false);
 // Retry after due time at the volume-derived horizon; previous success is retained.
 clock+=3600001;
 const inactiveRow={...row('A'),volume_24h_usd:0};
 await t.refresh({chain:'solana',rows:[inactiveRow],request:async()=>({data:[]}),save});
 const f=t.freshness(inactiveRow).market_freshness;
 assert.equal(f.state,'missing');assert.equal(f.stale,true);assert.equal(f.refresh_target_ms,86400000);
 assert.equal(f.optional_fields.transactions_h24,'unknown_or_retained');
});
