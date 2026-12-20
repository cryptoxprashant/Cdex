"use client";

import { useEffect, useMemo, useState } from "react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-y3zs.onrender.com").replace(/\/$/, "");
const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1d", "1w", "1M"];

function priceLabel(value) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value < 0.01 ? 10 : 4
  }).format(value);
}

function compactVolume(value) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value || 0);
}

export default function MarketChart({ chain, address, pairSymbol }) {
  const [timeframe, setTimeframe] = useState("1h");
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!chain || !address) return undefined;
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const url = `${API}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/ohlcv?timeframe=${encodeURIComponent(timeframe)}`;
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Unable to load chart data.");
        if (active) setCandles(Array.isArray(payload.candles) ? payload.candles : []);
      } catch (e) {
        if (e.name !== "AbortError" && active) {
          setCandles([]);
          setError(e.message || "Unable to load chart data.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [chain, address, timeframe]);

  const chart = useMemo(() => {
    const rows = candles.filter(row => Array.isArray(row) && row.length >= 6).slice(-160);
    if (!rows.length) return null;

    const highs = rows.map(row => Number(row[2]));
    const lows = rows.map(row => Number(row[3]));
    const volumes = rows.map(row => Number(row[5]) || 0);
    const min = Math.min(...lows);
    const max = Math.max(...highs);
    const range = max - min || Math.max(Math.abs(max) * 0.001, 0.00000001);
    const volumeMax = Math.max(...volumes, 1);
    const left = 24, plotTop = 18, plotWidth = 850, plotHeight = 205;
    const volumeTop = 250, volumeHeight = 48;
    const slot = plotWidth / rows.length;
    const bodyWidth = Math.max(2, Math.min(9, slot * 0.62));
    const y = value => plotTop + ((max - Number(value)) / range) * plotHeight;

    return {
      rows, min, max, volumeMax, left, plotTop, plotWidth, plotHeight,
      volumeTop, volumeHeight, slot, bodyWidth, y
    };
  }, [candles]);

  const latest = candles[candles.length - 1];
  const first = candles[0];
  const change = latest && first ? ((Number(latest[4]) - Number(first[1])) / (Number(first[1]) || 1)) * 100 : null;

  return (
    <div className="market-chart">
      <div className="chart-toolbar">
        <div>
          <div className="chart-pair-label">{pairSymbol || "Pool OHLCV"}</div>
          <div className="chart-price">{latest ? priceLabel(Number(latest[4])) : "—"}</div>
          {change !== null && <div className={change >= 0 ? "chart-change positive" : "chart-change negative"}>{change >= 0 ? "+" : ""}{change.toFixed(2)}% over visible range</div>}
        </div>
        <div className="chart-timeframes" role="group" aria-label="Chart timeframe">
          {TIMEFRAMES.map(value => (
            <button
              key={value}
              type="button"
              className={timeframe === value ? "selected" : ""}
              aria-pressed={timeframe === value}
              onClick={() => setTimeframe(value)}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      {loading && <div className="chart-state">Loading {timeframe} market candles…</div>}
      {!loading && error && <div className="chart-state chart-error">{error}</div>}
      {!loading && !error && !chart && <div className="chart-state">No OHLCV data is available for this pool and interval yet.</div>}

      {chart && (
        <div className="chart-canvas">
          <svg viewBox="0 0 1000 330" role="img" aria-label={`${pairSymbol || "Pool"} ${timeframe} candlestick chart`}>
            {[0, 1, 2, 3, 4].map(step => {
              const yPos = chart.plotTop + (chart.plotHeight / 4) * step;
              const value = chart.max - (chart.max - chart.min) * (step / 4);
              return (
                <g key={step}>
                  <line x1={chart.left} x2="890" y1={yPos} y2={yPos} stroke="currentColor" opacity="0.12" strokeDasharray="3 5" />
                  <text x="900" y={yPos + 4} fill="currentColor" opacity="0.65" fontSize="11">{priceLabel(value)}</text>
                </g>
              );
            })}
            <line x1={chart.left} x2="890" y1="240" y2="240" stroke="currentColor" opacity="0.2" />
            {chart.rows.map((row, index) => {
              const x = chart.left + index * chart.slot + chart.slot / 2;
              const open = Number(row[1]), high = Number(row[2]), low = Number(row[3]), close = Number(row[4]);
              const up = close >= open;
              const color = up ? "#16c784" : "#ea3943";
              const top = Math.min(chart.y(open), chart.y(close));
              const height = Math.max(1.5, Math.abs(chart.y(open) - chart.y(close)));
              const volumeHeight = (Number(row[5]) || 0) / chart.volumeMax * chart.volumeHeight;
              return (
                <g key={row[0]}>
                  <line x1={x} x2={x} y1={chart.y(high)} y2={chart.y(low)} stroke={color} strokeWidth="1.2" />
                  <rect x={x - chart.bodyWidth / 2} y={top} width={chart.bodyWidth} height={height} fill={color} rx="0.7" />
                  <rect x={x - chart.bodyWidth / 2} y={chart.volumeTop + chart.volumeHeight - volumeHeight} width={chart.bodyWidth} height={Math.max(1, volumeHeight)} fill={color} opacity="0.45" />
                </g>
              );
            })}
            <text x={chart.left} y="322" fill="currentColor" opacity="0.6" fontSize="11">{new Date(chart.rows[0][0] * 1000).toLocaleString()}</text>
            <text x="890" y="322" textAnchor="end" fill="currentColor" opacity="0.6" fontSize="11">{new Date(chart.rows[chart.rows.length - 1][0] * 1000).toLocaleString()}</text>
          </svg>
        </div>
      )}
      <div className="chart-footer">
        <span>{candles.length ? `${candles.length} candles` : "OHLCV data"}</span>
        <span>{latest ? `Volume: ${compactVolume(Number(latest[5]))}` : "Volume unavailable"}</span>
        <span>GeckoTerminal · CoinGecko Demo history: up to 6 months</span>
      </div>
    </div>
  );
}
