import { handleUpload } from "@vercel/blob/client";
import { NextResponse } from "next/server";

const API_BASE = process.env.NEXT_PUBLIC_CDEX_API_BASE || process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com";

export async function POST(request) {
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
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        // @vercel/blob/client sends clientPayload in its token request.
        // Custom fetch headers are not a supported upload() option.
        let payload;
        try {
          payload = JSON.parse(clientPayload || "{}");
        } catch {
          throw new Error("Upload authentication data is invalid. Reconnect your wallet.");
        }
        const session = typeof payload.session === "string" ? payload.session : "";
        if (!session) {
          throw new Error("A valid signed-in wallet session is required. Reconnect your wallet.");
        }

        const sessionResponse = await fetch(`${API_BASE.replace(/\/$/, "")}/api/wallet/session`, {
          headers: { Authorization: `Bearer ${session}` },
          cache: "no-store",
          signal: AbortSignal.timeout(10000)
        });
        if (!sessionResponse.ok) {
          throw new Error("Wallet session expired. Reconnect your wallet and try again.");
        }

        const identity = await sessionResponse.json();
        const walletAddress = String(identity.wallet_address || "");
        const requestedPath = String(pathname || "");
        const expectedPrefix = `cdex-advertising-assets/${walletAddress}/`;
        const evmAddress = /^0x[0-9a-f]{40}$/i.test(walletAddress);
        const pathAuthorized = evmAddress
          ? requestedPath.toLowerCase().startsWith(expectedPrefix.toLowerCase())
          : requestedPath.startsWith(expectedPrefix);
        if (!walletAddress || !pathAuthorized) {
          throw new Error("Upload path is not authorized for this wallet.");
        }

        return {
          addRandomSuffix: true,
          allowedContentTypes: ["image/png", "image/jpeg", "image/webp", "image/gif"],
          maximumSizeInBytes: 5 * 1024 * 1024,
          tokenPayload: JSON.stringify({
            wallet_address: walletAddress,
            chain: identity.chain
          })
        };
      }
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[CDEX Blob upload token error]", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Artwork upload failed." },
      { status: 400 }
    );
  }
}
