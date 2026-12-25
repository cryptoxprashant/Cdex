import test from "node:test";
import assert from "node:assert/strict";
import { CHART_TIMEFRAMES, buildOhlcvUrl, processOhlcv, mergeOhlcvHistory } from "../src/ohlcv.js";
import { normalizeChartCandles, chartSeriesCandles, candleHistoryNotice } from "../frontend/app/shared/chart-data.mjs";

const stamp = date => Date.parse(date) / 1000;
const candle = (date, open = 10, high = 12, low = 9, close = 11, volume = 5) =>
  [typeof date === "number" ? date : stamp(date), open, high, low, close, volume];
const run = (raw, timeframe = "1m") => processOhlcv(raw, CHART_TIMEFRAMES[timeframe], { timeframe });

test("all supported intervals request provider padding and keep base/USD semantics", () => {
  for (const config of Object.values(CHART_TIMEFRAMES)) {
    const url = new URL(buildOhlcvUrl("solana", "CaseSensitivePool", config));
    assert.equal(url.hostname, "api.coingecko.com");
    assert.equal(url.searchParams.get("include_empty_intervals"), "true");
    assert.equal(url.searchParams.get("aggregate"), String(config.aggregate));
    assert.equal(url.searchParams.get("limit"), "1000");
    assert.equal(url.searchParams.get("currency"), "usd");
    assert.equal(url.searchParams.get("token"), "base");
    assert.ok(url.pathname.includes("CaseSensitivePool"));
    assert.ok(!url.searchParams.has("before_timestamp"));
  }
  const url = new URL(buildOhlcvUrl("solana", "Pool", CHART_TIMEFRAMES["1m"], "quote", false));
  assert.equal(url.searchParams.get("token"), "quote");
  assert.equal(url.searchParams.get("include_empty_intervals"), "false");
  const older = new URL(buildOhlcvUrl("solana", "Pool", CHART_TIMEFRAMES["1m"], "base", true, 1794290399));
  assert.equal(older.searchParams.get("before_timestamp"), "1794290399");
  assert.equal(older.searchParams.get("limit"), "1000");
});

test("sparse/empty history stays sparse; neither layer invents missing candles", () => {
  const raw = [candle(1798089720), candle(1798089660)];
  const result = run(raw);
  assert.equal(result.candles.length, 2);
  assert.equal(normalizeChartCandles(result.candles).length, 2);
  assert.deepEqual(result.candles.map(row => row[0]), [1798089660, 1798089720]);
  assert.equal(result.diagnostics.provider_rows_received, 2);
  assert.equal(result.diagnostics.candles_returned, 2);
  assert.deepEqual(run([]).candles, []);
});

test("provider zero-volume carry-forward rows and genuine OHLCV values survive unchanged", () => {
  const raw = [candle(1798089600), candle(1798089660, 11, 11, 11, 11, 0), candle(1798089720, 11, 14, 10, 13, 7)];
  const original = structuredClone(raw);
  const result = run(raw);
  assert.deepEqual(result.candles, original);
  assert.deepEqual(raw, original);
  assert.equal(result.diagnostics.zero_volume_provider_rows, 1);
  const rows = normalizeChartCandles(result.candles);
  assert.equal(rows[1].volume, 0);
  assert.equal(rows[1].close, 11);
  assert.match(candleHistoryNotice(rows, result.diagnostics), /1 zero-volume intervals/);
  assert.match(candleHistoryNotice(rows, result.diagnostics), /not trades/);
});

test("normalizes numeric strings, sorts and deduplicates without summing snapshots", () => {
  const raw = [candle(1798089720), candle(1798089660).map(String), candle(1798089660)];
  const result = run(raw);
  assert.equal(result.diagnostics.provider_rows_received, 3);
  assert.equal(result.diagnostics.provider_rows_accepted, 3);
  assert.equal(result.diagnostics.duplicate_rows_removed, 1);
  assert.equal(result.diagnostics.candles_returned, 2);
  assert.deepEqual(normalizeChartCandles(raw), normalizeChartCandles(result.candles));
  assert.equal(result.candles[0][5], 5);
});

test("backend rejects malformed provider rows instead of treating null/blank/boolean as zero volume", () => {
  const valid = candle(1798089660);
  const invalid = [null, [], [1, 2], [...valid.slice(0, 5), null], [...valid.slice(0, 5), ""],
    [...valid.slice(0, 5), false], [...valid.slice(0, 5), -1], candle(1798089660, 0),
    candle(-1), candle(1798089660, 10, 8), [...valid.slice(0, 5), Infinity]];
  const result = run([...invalid, valid]);
  assert.equal(result.diagnostics.provider_rows_received, invalid.length + 1);
  assert.equal(result.diagnostics.provider_rows_accepted, 1);
  assert.deepEqual(result.candles, [valid]);
});

test("frontend normalizes milliseconds and rejects nonpositive prices/invalid rows", () => {
  const rows = normalizeChartCandles([candle(1798089660000), candle(1798089660), candle(0), candle(1798089600, 0), [], null]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].time, 1798089660);
});

test("weekly UTC Monday buckets preserve first open, extrema, last close and real volume", () => {
  const raw = [candle("2026-12-28T00:00:00Z", 20, 22, 19, 21, 8),
    candle("2026-12-27T23:59:00Z", 11, 15, 8, 14, 7),
    candle("2026-12-21T00:00:00Z"), candle("2026-12-21T00:00:00Z"),
    candle("2026-12-22T00:00:00Z", 11, 11, 11, 11, 0)];
  assert.deepEqual(run(raw, "1w").candles, [
    candle("2026-12-21T00:00:00Z", 10, 15, 8, 14, 12),
    candle("2026-12-28T00:00:00Z", 20, 22, 19, 21, 8)]);
});

test("monthly buckets use calendar boundaries across years, not fixed 30-day windows", () => {
  const raw = [candle("2027-01-02T00:00:00Z", 11, 11, 11, 11, 0),
    candle("2026-12-31T00:00:00Z"), candle("2027-01-01T00:00:00Z"),
    candle("2027-02-01T00:00:00Z", 11, 11, 11, 11, 0)];
  const result = run(raw, "1M");
  assert.deepEqual(result.candles, [candle("2026-12-01T00:00:00Z"),
    candle("2027-01-01T00:00:00Z"), candle("2027-02-01T00:00:00Z", 11, 11, 11, 11, 0)]);
  assert.equal(result.diagnostics.zero_volume_provider_rows, 2);
  assert.equal(result.diagnostics.zero_volume_candles_returned, 1);
});

test("notice describes observed rows, never infers padding from the request alone", () => {
  const rows = normalizeChartCandles([candle(1798089660), candle(1798089720)]);
  assert.match(candleHistoryNotice(rows, { include_empty_intervals_requested: true }), /No zero-volume intervals were returned/);
  assert.match(candleHistoryNotice(rows, { include_empty_intervals_requested: true }), /does not guarantee/);
  assert.doesNotMatch(candleHistoryNotice(rows, null), /were requested/);
  assert.equal(candleHistoryNotice([], null), "");
  const many = normalizeChartCandles(Array.from({length: 300}, (_, i) => candle(1798089600 + i * 60)));
  assert.equal(many.length, 300);
  assert.equal(candleHistoryNotice(many, null), "");
  many[0].volume = 0;
  assert.match(candleHistoryNotice(many, null), /zero-volume/);
});

test("frontend also rejects malformed rows without manufacturing zero-volume intervals", () => {
  const good = candle(1798089660);
  assert.deepEqual(normalizeChartCandles([good, [...good.slice(0, 5), null],
    [...good.slice(0, 5), ""], [...good.slice(0, 5), -1], candle(1798089720, 10, 8)]), normalizeChartCandles([good]));
});

test("wired endpoint requests padded base/USD only, preserves empty history, diagnostics and case-sensitive native cache", async () => {
  const { readFile } = await import("node:fs/promises");
  const { default: vm } = await import("node:vm");
  const source = await readFile(new URL("../src/server.js", import.meta.url), "utf8");
  // Evaluate only the registered OHLCV route, never the DB/scanner/bootstrap.
  const route = source.slice(source.indexOf("const chartCache ="), source.indexOf("const tradeCache ="));
  let handler;
  const requests = [];
  let replies = [];
  const context = { CHART_TIMEFRAMES, buildOhlcvUrl, processOhlcv, Map, Date, AbortSignal,
    NETWORKS: [{ id: "solana", geckoId: "solana" }], rateLimit: () => null,
    process: { env: { COINGECKO_API_KEY: "test-placeholder" } }, console: { info() {}, error() {} },
    app: { get: (_path, _limiter, fn) => { handler = fn; } },
    marketFetch: async url => {
      requests.push(new URL(url));
      const reply = replies.shift();
      assert.ok(reply, "unexpected extra provider request");
      return { ok: reply.status === 200, status: reply.status, json: async () => reply.body };
    }
  };
  vm.runInNewContext(route, context);
  const invoke = async (address, timeframe = "1m") => {
    let output, status = 200;
    const res = { status(n) { status = n; return this; }, json(value) { output = value; } };
    await handler({ params: { chain: "solana", address }, query: { timeframe } }, res);
    return { status, output };
  };
  const success = raw => ({ status: 200, body: { data: { attributes: { ohlcv_list: raw } } } });
  replies = [success([candle(1798089660), candle(1798089720, 11, 11, 11, 11, 0)])];
  const first = await invoke("PoolAbc");
  assert.equal(first.status, 200);
  assert.equal(first.output.diagnostics.provider_rows_received, 2);
  assert.equal(first.output.diagnostics.zero_volume_candles_returned, 1);
  assert.equal(first.output.diagnostics.token_side, "base");
  assert.equal(requests[0].searchParams.get("include_empty_intervals"), "true");
  assert.equal((await invoke("PoolAbc")).output, first.output);
  assert.equal(requests.length, 1, "cached response avoids a second provider request");
  replies = [success([candle(1798089660)])];
  await invoke("poolAbc");
  assert.equal(requests.length, 2, "different Solana case is not the same pool");
  replies = [success([])];
  const beforeEmpty = requests.length;
  const empty = await invoke("EmptyBasePool");
  assert.equal(empty.status, 200);
  assert.equal(empty.output.candles.length, 0);
  assert.equal(empty.output.diagnostics.token_side, "base");
  assert.equal(requests.length, beforeEmpty + 1, "empty base history must not request SOL quote candles");
  assert.equal(requests.at(-1).searchParams.get("token"), "base");
  assert.equal(requests.at(-1).searchParams.get("include_empty_intervals"), "true");
  replies = [{ status: 429, body: {} }];
  assert.equal((await invoke("RateLimited")).status, 429);
  replies = [success({})];
  assert.equal((await invoke("InvalidProviderBody")).status, 502);
  assert.ok(requests.every(url => url.searchParams.get("token") === "base"));
});


test("weekly pagination uses raw provider history rather than grouped display-candle count", async () => {
  const { readFile } = await import("node:fs/promises");
  const { default: vm } = await import("node:vm");
  const source = await readFile(new URL("../src/server.js", import.meta.url), "utf8");
  const route = source.slice(source.indexOf("const chartCache ="), source.indexOf("const tradeCache ="));
  let handler;
  const requests = [];
  const context = {
    CHART_TIMEFRAMES, buildOhlcvUrl, processOhlcv, Map, Date, AbortSignal,
    NETWORKS: [{ id: "solana", geckoId: "solana" }], rateLimit: () => null,
    process: { env: { COINGECKO_API_KEY: "test-placeholder" } },
    console: { info() {}, error() {} },
    app: { get: (_path, _limiter, fn) => { handler = fn; } },
    marketFetch: async url => {
      requests.push(new URL(url));
      const before = Number(requests.at(-1).searchParams.get("before_timestamp") || 0);
      const rows = Array.from({ length: 1000 }, (_, i) => {
        const timestamp = 1800000000 - i * 86400 - (before ? 1000 * 86400 : 0);
        return [timestamp, 10, 12, 9, 11, 5];
      });
      return { ok: true, status: 200, json: async () => ({ data: { attributes: { ohlcv_list: rows } } }) };
    }
  };
  vm.runInNewContext(route, context);
  const invoke = async before_timestamp => {
    let output, status = 200;
    const res = { status(n) { status = n; return this; }, json(value) { output = value; } };
    await handler({ params: { chain: "solana", address: "WeeklyPool" },
      query: { timeframe: "1w", ...(before_timestamp ? { before_timestamp: String(before_timestamp) } : {}) } }, res);
    return { status, output };
  };
  const first = await invoke();
  assert.equal(first.status, 200);
  assert.ok(first.output.candles.length < 1000, "weekly grouping should reduce displayed candles");
  assert.equal(first.output.diagnostics.provider_rows_received, 1000);
  assert.equal(first.output.has_more, true, "full provider page must expose another page even when grouped");
  assert.equal(first.output.next_before_timestamp, first.output.diagnostics.oldest_provider_timestamp - 1);
  const second = await invoke(first.output.next_before_timestamp);
  assert.equal(second.status, 200);
  assert.equal(requests.length, 2);
  assert.equal(Number(requests[1].searchParams.get("before_timestamp")), first.output.next_before_timestamp);
  // Wire-format candles are six-element arrays, not chart-normalized objects.
  assert.ok(Array.isArray(first.output.candles[0]));
  assert.ok(Array.isArray(second.output.candles[0]));
  assert.ok(Number.isSafeInteger(first.output.candles[0][0]));
  assert.ok(Number.isSafeInteger(second.output.candles[0][0]));
  assert.ok(second.output.candles[0][0] < first.output.candles[0][0]);
  assert.ok(normalizeChartCandles(second.output.candles)[0].time < normalizeChartCandles(first.output.candles)[0].time);
  assert.equal(second.output.source_candles.length, 1000);
  assert.ok(second.output.next_before_timestamp < first.output.next_before_timestamp);
});

test("zero-volume candle styling is distinct and never alters OHLC or invents bars", () => {
  const rows = normalizeChartCandles([candle(1798089660), candle(1798089720, 11, 11, 11, 11, 0)]);
  const series = chartSeriesCandles(rows);
  assert.equal(series.length, 2);
  assert.equal(series[0].color, undefined);
  assert.equal(series[1].color, "#8194aa");
  for (let i = 0; i < rows.length; i++) {
    for (const key of ["time", "open", "high", "low", "close"]) assert.equal(series[i][key], rows[i][key]);
  }
});

test('swap markers use interval membership, preserve gaps and use calendar-month boundaries', async () => {
  const {buildTradeMarkers} = await import('../frontend/app/shared/chart-data.mjs');
  const result = buildTradeMarkers([{time:120},{time:180},{time:300}],[{timestamp:179,kind:'buy'},{timestamp:180000,kind:'sell'},{timestamp:250,kind:'buy'}],'1m',60);
  assert.equal(result.length,1);assert.equal(result[0].time,120);
  const jan=Date.UTC(2026,0,1)/1000,feb=Date.UTC(2026,1,1)/1000;
  const monthly=buildTradeMarkers([{time:jan},{time:feb}],[{timestamp:Date.UTC(2026,0,31,23)/1000,kind:'buy'},{timestamp:feb,kind:'sell'}],'1M',2592000);
  assert.deepEqual(monthly.map(m=>m.time),[jan,feb]);
});

// No provider calls or application/database bootstrap. Exercise the real route.
async function historyEndpoint(reply) {
  const { readFile } = await import('node:fs/promises');
  const { default: vm } = await import('node:vm');
  const source = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
  let handler; const requests=[];
  vm.runInNewContext(source.slice(source.indexOf('const chartCache ='), source.indexOf('const tradeCache =')), {
    CHART_TIMEFRAMES, buildOhlcvUrl, processOhlcv, Map, Date, AbortSignal,
    NETWORKS:[{id:'solana',geckoId:'solana'}],rateLimit:()=>null,
    process:{env:{COINGECKO_API_KEY:'test-placeholder'}},console:{info(){},error(){}},
    app:{get:(_p,_l,fn)=>{handler=fn}},marketFetch:async input=>{
      const url=new URL(input);requests.push(url);return reply(url);
    }
  });
  return {requests,invoke:async(timeframe='1w',before)=>{
    let status=200,output;const res={status(n){status=n;return this},json(value){output=value}};
    await handler({params:{chain:'solana',address:'ExactCasePool'},query:{timeframe,...(before===undefined?{}:{before_timestamp:before})}},res);
    return {status,output};
  }};
}
const providerPage = raw => ({ok:true,status:200,json:async()=>({data:{attributes:{ohlcv_list:raw}}})});
const displayPage=(raw,timeframe)=>{const r=run(raw,timeframe);return {candles:r.candles,source_candles:r.sourceCandles};};

test('weekly pages split across Wednesday reconstruct one complete UTC week without duplicate volume',()=>{
 const daily=Array.from({length:14},(_,i)=>candle(stamp('2026-12-07T00:00:00Z')+i*86400,10+i,12+i,9+i,11+i,i+1));
 // The latest page begins Wednesday; the next page completes Monday/Tuesday.
 const latest=displayPage(daily.slice(9).reverse(),'1w');
 const older=displayPage([...daily.slice(0,9).reverse(),daily[9],daily[9]],'1w');
 const merged=mergeOhlcvHistory(latest,older,'1w');
 assert.deepEqual(merged.candles,run(daily,'1w').candles);
 assert.equal(merged.source_candles.length,14);
 assert.equal(merged.candles.length,2);
 assert.deepEqual(merged.candles.map(r=>r[5]),[28,77]);
 assert.deepEqual(mergeOhlcvHistory(merged,older,'1w').candles,merged.candles,'replayed page is idempotent');
 assert.ok(merged.candles[0][0]<latest.candles[0][0]);
 assert.equal(new Set(merged.candles.map(r=>r[0])).size,merged.candles.length);
});

test('monthly split and repeated raw boundary reconstruct first open/extrema/last close with genuine zero volume',()=>{
 const daily=[candle('2026-11-30T00:00:00Z'),candle('2026-12-01T00:00:00Z',11,14,10,13,0),candle('2026-12-02T00:00:00Z',13,16,12,15,7),candle('2027-01-01T00:00:00Z',15,18,14,17,2)];
 const merged=mergeOhlcvHistory(displayPage(daily.slice(2),'1M'),displayPage(daily.slice(0,3),'1M'),'1M');
 assert.deepEqual(merged.candles,run(daily,'1M').candles);
 assert.deepEqual(merged.candles[1],[stamp('2026-12-01T00:00:00Z'),11,16,10,15,7]);
});

test('all eight intervals keep wire arrays, ascending unique timestamps and raw-count pagination hints',async()=>{
 for(const timeframe of Object.keys(CHART_TIMEFRAMES)){
  const step=86400,top=stamp('2026-12-20T00:00:00Z');
  const api=await historyEndpoint(url=>{
    const before=url.searchParams.get('before_timestamp');
    const end=before===null?top:Number(before)-step+1;
    return providerPage(Array.from({length:1000},(_,i)=>candle(end-i*step)));
  });
  const first=await api.invoke(timeframe);assert.equal(first.status,200);
  assert.equal(first.output.has_more,true);assert.equal(first.output.diagnostics.provider_rows_received,1000);
  assert.equal(first.output.next_before_timestamp,top-999*step-1);
  const second=await api.invoke(timeframe,String(first.output.next_before_timestamp));assert.equal(second.status,200);
  assert.ok(second.output.candles[0][0]<first.output.candles[0][0],timeframe);
  const merged=mergeOhlcvHistory(first.output,second.output,timeframe);
  assert.equal(new Set(merged.candles.map(r=>r[0])).size,merged.candles.length);
  assert.ok(merged.candles.every((r,i,a)=>Array.isArray(r)&&r.length===6&&(!i||r[0]>a[i-1][0])));
  if(CHART_TIMEFRAMES[timeframe].group)assert.equal(merged.source_candles.length,2000);
  assert.equal(api.requests[1].searchParams.get('token'),'base');
  assert.equal(api.requests[1].searchParams.get('currency'),'usd');
 }
});

test('cursor boundary filters repeated/newer provider rows and stops an ignored nonprogressing page',async()=>{
 const boundary=stamp('2026-12-10T00:00:00Z'),older=boundary-86400;
 let raw=[candle(boundary+86400),candle(older),candle(older),candle(boundary)];
 const api=await historyEndpoint(()=>providerPage(raw));
 const first=await api.invoke('1w',String(boundary-1));assert.equal(first.status,200);
 assert.deepEqual(Array.from(first.output.source_candles,r=>Array.from(r)),[candle(older)]);
 assert.equal(first.output.next_before_timestamp,older-1);
 assert.equal(first.output.diagnostics.duplicate_rows_removed,1);
 assert.equal(first.output.diagnostics.out_of_range_rows_removed,2);
 raw=Array.from({length:1000},()=>candle(boundary));
 const stuck=await api.invoke('1w',String(older-1));
 assert.equal(stuck.output.has_more,false);assert.equal(stuck.output.next_before_timestamp,null);
 assert.equal(stuck.output.candles.length,0);
 assert.equal(stuck.output.diagnostics.out_of_range_rows_removed,1);
});

test('empty/invalid pages cannot invent cursors; malformed cursors never reach provider; page cache includes cursor',async()=>{
 let raw=[];const api=await historyEndpoint(()=>providerPage(raw));
 for(const value of ['0','-1','1.5','no',String(Number.MAX_SAFE_INTEGER+1)])assert.equal((await api.invoke('1w',value)).status,400);
 assert.equal(api.requests.length,0);
 const empty=await api.invoke('1w');assert.equal(empty.output.has_more,false);assert.equal(empty.output.next_before_timestamp,null);
 assert.equal((await api.invoke('1w')).output,empty.output);assert.equal(api.requests.length,1);
 raw=[[1,2],candle('2026-12-07T00:00:00Z',0)];
 const invalid=await api.invoke('1w','1799999999');assert.equal(invalid.output.next_before_timestamp,null);
 assert.equal(invalid.output.diagnostics.provider_rows_accepted,0);assert.equal(api.requests.length,2);
 raw=[candle('2026-12-06T00:00:00Z')];
 await api.invoke('1w','1799999998');assert.equal(api.requests.length,3);
});

test('grouped history without raw-source contract fails clearly rather than silently dropping a partial week',()=>{
 assert.throws(()=>mergeOhlcvHistory({candles:[candle('2026-12-07')]},{candles:[candle('2026-11-30')]},'1w'),/source candles.*compatible backend/);
 const a={candles:[candle('2026-12-07')]},b={candles:[candle('2026-12-06'),candle('2026-12-07')]};
 assert.deepEqual(mergeOhlcvHistory(a,b,'1d').candles,[candle('2026-12-06'),candle('2026-12-07')]);
});
