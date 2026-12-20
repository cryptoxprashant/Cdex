import { NextResponse } from "next/server";

const API_BASE = process.env.NEXT_PUBLIC_CDEX_API_BASE;

const CHAINS = new Set([
  "ethereum", "bsc", "solana", "base", "polygon", "arbitrum", "avalanche",
  "optimism", "fantom", "tron", "robinhood", "sui", "ton", "aptos", "sei",
  "zksync", "linea", "scroll", "mantle", "berachain"
]);
const TIMEFRAMES = new Set(["1m", "5m", "15m", "1h", "4h", "1d", "1w", "1M"]);

export async function GET(request) {
  if (!API_BASE) {
    return NextResponse.json({ error: "CDEX API is not configured." }, { status: 503 });
  }

  const params = new URL(request.url).searchParams;
  const chain = (params.get("chain") || "").toLowerCase();
  const address = (params.get("address") || "").trim();
  const timeframe = params.get("timeframe") || "1h";

  if (!CHAINS.has(chain) || !address || address.length > 128 || !TIMEFRAMES.has(timeframe)) {
    return NextResponse.json({ error: "Invalid chart request." }, { status: 400 });
  }

  try {
    const url = `${API_BASE.replace(/\/$/, "")}/api/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/ohlcv?timeframe=${encodeURIComponent(timeframe)}`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });
    const body = await response.json().catch(() => ({}));
    return NextResponse.json(body, {
      status: response.status,
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return NextResponse.json({ error: "Chart service is temporarily unavailable." }, { status: 502 });
  }
}
