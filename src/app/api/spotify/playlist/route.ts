import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionId } from "@/lib/session";
import { getSpotifyPlaylistDetail, SpotifyApiError } from "@/lib/spotify";
import { parseSpotifyPlaylistId } from "@/lib/utils";

const ImportSchema = z.object({
  urlOrId: z.string().min(1, "Enter a Spotify playlist URL or ID."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    const playlistId = parseSpotifyPlaylistId(parsed.data.urlOrId);
    if (!playlistId) {
      return NextResponse.json(
        {
          error:
            "Could not parse a Spotify playlist ID. Paste a link like https://open.spotify.com/playlist/...",
        },
        { status: 400 }
      );
    }

    const sessionId = await getSessionId();
    const playlist = await getSpotifyPlaylistDetail(playlistId, sessionId);
    return NextResponse.json({ playlist }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof SpotifyApiError) {
      let friendly = err.message;
      if (err.status === 404) {
        friendly =
          "Playlist not found or is private. Connect your Spotify account to import private playlists.";
      } else if (err.status === 403) {
        friendly =
          "Access denied by Spotify. For private or editorial playlists, connect your Spotify account.";
      }
      return NextResponse.json(
        { error: friendly, retryAfterSec: err.retryAfterSec },
        { status: err.status }
      );
    }
    console.error("[Soundreel] Error importing Spotify playlist:", err);
    return NextResponse.json({ error: "Failed to import Spotify playlist." }, { status: 500 });
  }
}
