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
