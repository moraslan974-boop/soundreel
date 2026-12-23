import { NextResponse } from "next/server";
import { getSessionId } from "@/lib/session";
import { getUserSpotifyPlaylists, SpotifyApiError } from "@/lib/spotify";

export async function GET() {
  try {
    const sessionId = await getSessionId();
    if (!sessionId) {
      return NextResponse.json({ error: "Connect your Spotify account first." }, { status: 401 });
    }
    const playlists = await getUserSpotifyPlaylists(sessionId);
    return NextResponse.json({ playlists }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof SpotifyApiError) {
      return NextResponse.json(
        { error: err.message, retryAfterSec: err.retryAfterSec },
        { status: err.status }
      );
    }
    console.error("[Soundreel] Error loading Spotify playlists:", err);
    return NextResponse.json({ error: "Failed to load Spotify playlists." }, { status: 500 });
  }
}
