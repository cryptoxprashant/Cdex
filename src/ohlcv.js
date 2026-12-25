// Pure OHLCV helpers: no application startup, database access or synthetic history.
export const GECKO_ONCHAIN_API = "https://api.coingecko.com/api/v3/onchain";
export const CHART_TIMEFRAMES = Object.freeze({
  "1m": { timeframe: "minute", aggregate: 1, limit: 1000 },
  "5m": { timeframe: "minute", aggregate: 5, limit: 1000 },
  "15m": { timeframe: "minute", aggregate: 15, limit: 1000 },
  "1h": { timeframe: "hour", aggregate: 1, limit: 1000 },
  "4h": { timeframe: "hour", aggregate: 4, limit: 1000 },
  "1d": { timeframe: "day", aggregate: 1, limit: 1000 },
  "1w": { timeframe: "day", aggregate: 1, limit: 1000, group: "week" },
  "1M": { timeframe: "day", aggregate: 1, limit: 1000, group: "month" }
});

export function buildOhlcvUrl(network, address, config, token = "base", includeEmptyIntervals = true, beforeTimestamp = null) {
  const query = new URLSearchParams({
    aggregate: String(config.aggregate),
    limit: String(config.limit),
    currency: "usd",
    token,
    include_empty_intervals: String(includeEmptyIntervals)
  });
  if (beforeTimestamp !== null) query.set("before_timestamp", String(beforeTimestamp));
  return `${GECKO_ONCHAIN_API}/networks/${encodeURIComponent(network)}/pools/${encodeURIComponent(address)}/ohlcv/${config.timeframe}?${query}`;
}

// Keep the first valid occurrence of a timestamp. Duplicated snapshots are not
// separate trades and must not inflate volume when grouped into weeks/months.
export function normalizeProviderCandles(raw) {
  const valid = raw.filter(row => Array.isArray(row) && row.length >= 6 &&
    row.slice(0, 6).every(value => (typeof value === "number" ||
      (typeof value === "string" && value.trim() !== "")) && Number.isFinite(Number(value))))
    .map(row => row.slice(0, 6).map(Number))
    .filter(row => Number.isInteger(row[0]) && row[0] > 0 &&
      row.slice(1, 5).every(value => value > 0) && row[5] >= 0 &&
      row[2] >= Math.max(row[1], row[3], row[4]) && row[3] <= Math.min(row[1], row[4]))
    .sort((a, b) => a[0] - b[0]);
  return {
    acceptedRows: valid.length,
    candles: valid.filter((row, i) => i === 0 || row[0] !== valid[i - 1][0])
  };
}

export function aggregateChartCandles(rows, grouping) {
  const buckets = new Map();
  for (const row of rows) {
    const date = new Date(Number(row[0]) * 1000);
    if (grouping === "week") {
      const daysSinceMonday = (date.getUTCDay() + 6) % 7;
      date.setUTCDate(date.getUTCDate() - daysSinceMonday);
      date.setUTCHours(0, 0, 0, 0);
    } else {
      date.setUTCDate(1);
      date.setUTCHours(0, 0, 0, 0);
    }
    const timestamp = Math.floor(date.getTime() / 1000);
    const existing = buckets.get(timestamp);
    if (!existing) {
      buckets.set(timestamp, [timestamp, Number(row[1]), Number(row[2]), Number(row[3]), Number(row[4]), Number(row[5])]);
    } else {
      existing[2] = Math.max(existing[2], Number(row[2]));
      existing[3] = Math.min(existing[3], Number(row[3]));
      existing[4] = Number(row[4]);
      existing[5] += Number(row[5]);
    }
  }
  return [...buckets.values()].sort((a, b) => a[0] - b[0]);
}


export function processOhlcv(raw, config, { timeframe, tokenSide = "base", includeEmptyIntervals = true, beforeTimestamp = null } = {}) {
  const { acceptedRows, candles: valid } = normalizeProviderCandles(raw);
  // Providers may repeat a boundary row or ignore a cursor. Do not advertise
  // progress or display rows newer than the requested raw-history boundary.
  const normalized = beforeTimestamp === null ? valid : valid.filter(row => row[0] <= beforeTimestamp);
  const candles = config.group ? aggregateChartCandles(normalized, config.group) : normalized;
  return {
    candles,
    sourceCandles: normalized,
    diagnostics: {
      provider_rows_received: raw.length,
      oldest_provider_timestamp: normalized.length ? normalized[0][0] : null,
      provider_rows_accepted: acceptedRows,
      duplicate_rows_removed: acceptedRows - valid.length,
      out_of_range_rows_removed: valid.length - normalized.length,
      candles_returned: candles.length,
      zero_volume_provider_rows: normalized.filter(row => row[5] === 0).length,
      zero_volume_candles_returned: candles.filter(row => row[5] === 0).length,
      timeframe,
      token_side: tokenSide,
      currency: "usd",
      include_empty_intervals_requested: includeEmptyIntervals
    }
  };
}

// Reaggregate from unique provider observations, never from partial display
// buckets. Adjacent daily pages can split the same UTC week or month.
export function mergeOhlcvHistory(previous, page, timeframe) {
  const config = CHART_TIMEFRAMES[timeframe];
  if (!config) throw new Error("Unsupported chart timeframe");
  if (config.group && (!Array.isArray(previous.source_candles) || !Array.isArray(page.source_candles))) {
    throw new Error("Grouped history requires source candles from a compatible backend; existing chart kept unchanged.");
  }
  const existing = config.group ? previous.source_candles : previous.candles;
  const older = config.group ? page.source_candles : page.candles;
  if (!Array.isArray(existing) || !Array.isArray(older)) throw new Error("Invalid candle history response");
  const { candles: unique } = normalizeProviderCandles([...existing, ...older]);
  return { ...previous, ...page,
    ...(config.group ? { source_candles: unique } : {}),
    candles: config.group ? aggregateChartCandles(unique, config.group) : unique };
}
