import { NextRequest, NextResponse } from "next/server";
import {
  getAppBaseUrl,
  getGoogleConfig,
  getRequestOrigin,
  getSpotifyConfig,
} from "@/lib/config";
import { clearSessionCookie, getSessionId } from "@/lib/session";
import {
  clearProviderTokens,
  getCacheCount,
  getQuotaStatus,
  getServerSession,
} from "@/lib/store";
import type { SessionStatus } from "@/lib/types";

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const spotifyCfg = getSpotifyConfig(origin);
  const googleCfg = getGoogleConfig(origin);
  const sessionId = await getSessionId();
  const session = sessionId ? await getServerSession(sessionId) : null;
  const [quota, cacheEntries] = await Promise.all([getQuotaStatus(), getCacheCount()]);

  const status: SessionStatus = {
    spotify: {
      connected: Boolean(session?.spotify),
      configured: spotifyCfg.configured,
      clientCredentialsConfigured: spotifyCfg.clientCredentialsConfigured,
      user: session?.spotify?.user ?? null,
    },
    google: {
      connected: Boolean(session?.google),
      configured: googleCfg.configured,
      user: session?.google?.user ?? null,
    },
    baseUrl: getAppBaseUrl(origin),
    quota,
    cacheEntries,
  };

  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function DELETE(req: NextRequest) {
  const provider = req.nextUrl.searchParams.get("provider") || "all";
  if (provider !== "spotify" && provider !== "google" && provider !== "all") {
    return NextResponse.json({ error: "Invalid provider parameter." }, { status: 400 });
  }

  const sessionId = await getSessionId();
  if (sessionId) {
    await clearProviderTokens(sessionId, provider);
  }
  if (provider === "all") {
    await clearSessionCookie();
  }

  return NextResponse.json({ ok: true });
}
