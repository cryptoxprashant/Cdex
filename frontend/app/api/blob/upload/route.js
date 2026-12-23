import { handleUpload } from "@vercel/blob/client";
import { NextResponse } from "next/server";

const API_BASE = process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com";

export async function POST(request) {
  if (!API_BASE) {
    return NextResponse.json({ error: "CDEX API is not configured for this deployment." }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const authorization = request.headers.get("authorization") || "";
        if (!authorization.startsWith("Bearer ")) {
          throw new Error("A valid signed-in wallet session is required.");
        }

        const sessionResponse = await fetch(`${API_BASE.replace(/\/$/, "")}/api/wallet/session`, {
          headers: { Authorization: authorization },
          cache: "no-store",
          signal: AbortSignal.timeout(10000)
        });
        if (!sessionResponse.ok) {
          throw new Error("Wallet session expired. Reconnect your wallet and try again.");
        }

        const identity = await sessionResponse.json();
        const expectedPrefix = `cdex-advertising-assets/${identity.wallet_address}/`;
        if (!identity.wallet_address || !String(pathname).startsWith(expectedPrefix)) {
          throw new Error("Upload path is not authorized for this wallet.");
        }

        return {
          addRandomSuffix: true,
          allowedContentTypes: ["image/png", "image/jpeg", "image/webp", "image/gif"],
          maximumSizeInBytes: 5 * 1024 * 1024,
          tokenPayload: JSON.stringify({
            wallet_address: identity.wallet_address,
            chain: identity.chain
          })
        };
      }
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Artwork upload failed." },
      { status: 400 }
    );
  }
}
