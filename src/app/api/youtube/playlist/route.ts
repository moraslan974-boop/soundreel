import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionId } from "@/lib/session";
import { getQuotaStatus } from "@/lib/store";
import {
  createYouTubePlaylist,
  getValidGoogleAccessToken,
  YouTubeApiError,
} from "@/lib/youtube";

const CreatePlaylistSchema = z.object({
  title: z.string().min(1, "Playlist title is required.").max(150),
  description: z.string().max(5000).default(""),
  privacyStatus: z.enum(["private", "unlisted", "public"]).default("private"),
  demo: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreatePlaylistSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid playlist settings." },
        { status: 400 }
      );
    }

    const { title, description, privacyStatus, demo } = parsed.data;
    if (demo) {
      const demoId = `PL_DEMO_${Date.now().toString(36).toUpperCase()}`;
      return NextResponse.json({
        playlist: {
          id: demoId,
          title,
          url: `https://www.youtube.com/playlist?list=${demoId}`,
        },
        quota: await getQuotaStatus(),
        isDemo: true,
      });
    }

    const sessionId = await getSessionId();
    if (!sessionId) {
      return NextResponse.json(
        { error: "Connect your Google / YouTube account first." },
        { status: 401 }
      );
    }

    const accessToken = await getValidGoogleAccessToken(sessionId);
    const playlist = await createYouTubePlaylist(accessToken, {
      title,
      description,
      privacyStatus,
    });

    return NextResponse.json({
      playlist,
      quota: await getQuotaStatus(),
      isDemo: false,
    });
  } catch (err) {
    const quota = await getQuotaStatus();
    if (err instanceof YouTubeApiError) {
      return NextResponse.json(
        {
          error: err.isQuotaExceeded
            ? "YouTube API daily quota exceeded while creating the playlist (HTTP 403)."
            : err.message,
          isQuotaExceeded: err.isQuotaExceeded,
          quota,
        },
        { status: err.status }
      );
    }
    console.error("[Soundreel] Create YouTube playlist error:", err);
    return NextResponse.json({ error: "Failed to create YouTube playlist.", quota }, { status: 500 });
  }
}
