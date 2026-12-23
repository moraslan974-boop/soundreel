import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionId } from "@/lib/session";
import { getQuotaStatus } from "@/lib/store";
import {
  addVideoToYouTubePlaylist,
  getValidGoogleAccessToken,
  YouTubeApiError,
} from "@/lib/youtube";

const AddItemSchema = z.object({
  playlistId: z.string().min(1),
  videoId: z.string().min(1),
  position: z.number().int().nonnegative().optional(),
  demo: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = AddItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid item payload." },
        { status: 400 }
      );
    }

    const { playlistId, videoId, position, demo } = parsed.data;

    if (demo) {
      await new Promise((resolve) => setTimeout(resolve, 140));
      return NextResponse.json({
        playlistItemId: `demo_item_${position ?? 0}_${videoId}`,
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
    const result = await addVideoToYouTubePlaylist(accessToken, playlistId, videoId, position);

    return NextResponse.json({
      playlistItemId: result.playlistItemId,
      quota: await getQuotaStatus(),
      isDemo: false,
    });
  } catch (err) {
    const quota = await getQuotaStatus();
    if (err instanceof YouTubeApiError) {
      return NextResponse.json(
        {
          error: err.isQuotaExceeded
            ? "YouTube API daily quota exceeded (HTTP 403). Retry remaining items after quota reset."
            : err.message,
          isQuotaExceeded: err.isQuotaExceeded,
          reason: err.reason,
          quota,
        },
        { status: err.status }
      );
    }
    console.error("[Soundreel] Insert playlist item error:", err);
    return NextResponse.json({ error: "Failed to add video to playlist.", quota }, { status: 500 });
  }
}
