import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl, getRequestOrigin, getSpotifyConfig } from "@/lib/config";
import { createOAuthStateCookie, ensureSessionId } from "@/lib/session";
import { buildSpotifyAuthUrl } from "@/lib/spotify";

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const cfg = getSpotifyConfig(origin);
  if (!cfg.configured) {
    const url = new URL("/", getAppBaseUrl(origin));
    url.searchParams.set("authError", "spotify_not_configured");
    return NextResponse.redirect(url);
  }

  await ensureSessionId();
  const state = await createOAuthStateCookie("spotify");
  return NextResponse.redirect(buildSpotifyAuthUrl(state, origin));
}
