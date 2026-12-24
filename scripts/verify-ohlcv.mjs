// Run in the staging backend environment where COINGECKO_API_KEY is already set:
// node scripts/verify-ohlcv.mjs
// Read-only provider requests only: no app, scanners, migrations or database.
import { setTimeout as sleep } from "node:timers/promises";
import { CHART_TIMEFRAMES, buildOhlcvUrl, processOhlcv } from "../src/ohlcv.js";

const key = process.env.COINGECKO_API_KEY;
if (!key) {
  console.error("Verification blocked: COINGECKO_API_KEY must already be configured in the staging runtime. Do not paste credentials into chat.");
  process.exit(1);
}
const pools = [
  ["bella/SOL", "45nPLwioGxhJJ3QGehv2Prn8NV9vTnE2YQESJi4S2hy5"],
  ["Raydium SOL/USDC", "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2"]
];
// Fixed cutoff excludes the evolving current minute for a fair A/B comparison.
const cutoff = Math.floor(Date.now() / 60000) * 60 - 1;
for (const [name, pool] of pools) {
  const results = [];
  for (const padding of [false, true]) {
    const url = new URL(buildOhlcvUrl("solana", pool, CHART_TIMEFRAMES["1m"], "base", padding));
    url.searchParams.set("before_timestamp", String(cutoff));
    try {
      const response = await fetch(url, {
        headers: { "x-cg-demo-api-key": key, accept: "application/json" },
        signal: AbortSignal.timeout(20000)
      });
      const body = await response.json();
      const raw = body?.data?.attributes?.ohlcv_list;
      if (!response.ok || !Array.isArray(raw)) throw new Error(`Provider HTTP ${response.status}; no valid OHLCV array`);
      const processed = processOhlcv(raw, CHART_TIMEFRAMES["1m"], { timeframe: "1m", includeEmptyIntervals: padding });
      results.push(processed);
      console.log(JSON.stringify({ pool: name, address: pool, cutoff, provider_status: response.status,
        oldest: processed.candles[0]?.[0] ?? null, newest: processed.candles.at(-1)?.[0] ?? null,
        ...processed.diagnostics }));
    } catch (error) {
      console.error(JSON.stringify({ pool: name, include_empty_intervals_requested: padding, error: error.message }));
      process.exitCode = 1;
    }
    await sleep(6500);
  }
  if (results.length === 2) {
    const [before, after] = results;
    const observed = after.candles.filter(row => row[5] === 0 && !before.candles.some(old => old[0] === row[0])).length;
    const common = before.candles.filter(row => after.candles.some(next => next[0] === row[0]));
    const changed = common.filter(row => !after.candles.some(next => next.every((value, i) => value === row[i]))).length;
    console.log(JSON.stringify({ pool: name, additional_zero_volume_timestamps: observed,
      common_rows_changed: changed,
      padding_observed: observed > 0,
      conclusion: observed > 0 ? "Provider padding observed" : "Inconclusive: no added empty intervals observed; HTTP 200 alone does not prove padding" }));
    if (changed > 0) process.exitCode = 1;
  }
}
