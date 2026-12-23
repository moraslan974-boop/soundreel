import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl, getGoogleConfig, getRequestOrigin } from "@/lib/config";
import { createOAuthStateCookie, ensureSessionId } from "@/lib/session";
import { buildGoogleAuthUrl } from "@/lib/youtube";

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const cfg = getGoogleConfig(origin);
  if (!cfg.configured) {
    const url = new URL("/", getAppBaseUrl(origin));
    url.searchParams.set("authError", "google_not_configured");
    return NextResponse.redirect(url);
  }

  await ensureSessionId();
  const state = await createOAuthStateCookie("google");
  return NextResponse.redirect(buildGoogleAuthUrl(state, origin));
}
