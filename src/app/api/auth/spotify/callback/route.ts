import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl, getRequestOrigin } from "@/lib/config";
import { consumeOAuthStateCookie, ensureSessionId } from "@/lib/session";
import { exchangeSpotifyCode } from "@/lib/spotify";
import { upsertProviderTokens } from "@/lib/store";

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const baseUrl = getAppBaseUrl(origin);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const error = req.nextUrl.searchParams.get("error");

  if (error) {
    const redirect = new URL("/", baseUrl);
    redirect.searchParams.set("authError", `spotify_${error}`);
    return NextResponse.redirect(redirect);
  }

  const validState = await consumeOAuthStateCookie("spotify", state);
  if (!validState || !code) {
    const redirect = new URL("/", baseUrl);
    redirect.searchParams.set("authError", "spotify_invalid_state");
    return NextResponse.redirect(redirect);
  }

  try {
    const sessionId = await ensureSessionId();
    const tokens = await exchangeSpotifyCode(code, origin);
    await upsertProviderTokens(sessionId, "spotify", tokens);
    const redirect = new URL("/", baseUrl);
    redirect.searchParams.set("connected", "spotify");
    return NextResponse.redirect(redirect);
  } catch (err) {
    console.error("[Soundreel] Spotify OAuth callback error:", err);
    const redirect = new URL("/", baseUrl);
    redirect.searchParams.set("authError", "spotify_exchange_failed");
    return NextResponse.redirect(redirect);
  }
}
