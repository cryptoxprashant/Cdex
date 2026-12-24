// Chart-only normalization. Never insert missing candles or infer trades.
export function normalizeChartCandles(candles) {
  return candles
    .filter(row => Array.isArray(row) && row.length >= 6 && row.slice(0, 6).every(value =>
      (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
      Number.isFinite(Number(value))))
    .map(row => {
      const [timestamp, open, high, low, close, volume] = row.slice(0, 6).map(Number);
      const time = Math.floor(timestamp > 1e12 ? timestamp / 1000 : timestamp);
      return { time, open, high, low, close, volume };
    })
    .filter(row => row.time > 0 && row.open > 0 && row.high > 0 && row.low > 0 && row.close > 0 &&
      row.volume >= 0 && row.high >= Math.max(row.open, row.low, row.close) && row.low <= Math.min(row.open, row.close))
    .sort((a, b) => a.time - b.time)
    .filter((row, i, rows) => i === 0 || row.time !== rows[i - 1].time);
}

export function chartSeriesCandles(rows) {
  return rows.map(({ time, open, high, low, close, volume }) => ({
    time, open, high, low, close,
    ...(volume === 0 ? { color: "#8194aa", borderColor: "#8194aa", wickColor: "#8194aa" } : {})
  }));
}

export function candleHistoryNotice(rows, diagnostics) {
  const zeroVolume = rows.filter(row => row.volume === 0).length;
  if (rows.length === 0 || (rows.length >= 30 && zeroVolume === 0)) return "";
  const count = `Showing ${rows.length} provider candles.`;
  const empty = zeroVolume > 0
    ? ` ${zeroVolume} zero-volume intervals are shown in gray; carried-forward prices are not trades.`
    : " No zero-volume intervals were returned.";
  const request = diagnostics?.include_empty_intervals_requested === true
    ? " Empty intervals were requested; this does not guarantee complete history."
    : "";
  return count + empty + request + " History depends on provider coverage and pool activity, within the recent six-month limit. No missing candles are synthesized.";
}


// Assign swaps to [candle open, next interval), never to the nearest center.
export function buildTradeMarkers(rows, trades, timeframe, interval) {
  const grouped = new Map();
  for (const trade of trades) {
    const raw = trade.timestamp;
    const time = typeof raw === 'number' ? (raw > 1e12 ? raw / 1000 : raw) : Date.parse(raw) / 1000;
    if (!Number.isFinite(time)) continue;
    const index = rows.findLastIndex(row => row.time <= time);
    if (index < 0) continue;
    const row = rows[index]; let end = row.time + interval;
    if (timeframe === '1M') {
      const d = new Date(row.time * 1000);
      end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000;
    }
    if (time >= end) continue;
    const item = grouped.get(row.time) || { buy: 0, sell: 0, swap: 0 };
    item[['buy', 'sell'].includes(trade.kind) ? trade.kind : 'swap']++;
    grouped.set(row.time, item);
  }
  return [...grouped.entries()].sort(([a], [b]) => a - b).map(([time, item]) => ({
    time, position: item.buy && !item.sell ? 'belowBar' : 'aboveBar',
    color: item.buy && !item.sell ? '#16c784' : item.sell && !item.buy ? '#ea3943' : '#8194aa',
    shape: 'circle', text: `B${item.buy} S${item.sell}${item.swap ? ' SW' + item.swap : ''}`
  }));
}
