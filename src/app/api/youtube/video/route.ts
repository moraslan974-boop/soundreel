import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { scoreYouTubeCandidate } from "@/lib/matcher";
import { getSessionId } from "@/lib/session";
import { getQuotaStatus } from "@/lib/store";
import type { YouTubeCandidate } from "@/lib/types";
import { parseYouTubeVideoId } from "@/lib/utils";
import {
  fetchYouTubeVideosByIds,
  getValidGoogleAccessToken,
  YouTubeApiError,
} from "@/lib/youtube";

const VideoSchema = z.object({
  urlOrId: z.string().min(1, "Enter a YouTube URL or video ID."),
  trackTitle: z.string().default(""),
  primaryArtist: z.string().default(""),
  durationMs: z.number().nonnegative().default(0),
  demo: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = VideoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    const { urlOrId, trackTitle, primaryArtist, durationMs, demo } = parsed.data;
    const videoId = parseYouTubeVideoId(urlOrId);
    if (!videoId) {
      return NextResponse.json(
        {
          error:
            "Could not extract a valid 11-character YouTube video ID. Try a URL like https://www.youtube.com/watch?v=...",
        },
        { status: 400 }
      );
    }

    if (demo) {
      const candidate: YouTubeCandidate = {
        videoId,
        title: `Custom YouTube Video (${videoId})`,
        channelTitle: "Custom Selection",
        channelId: "custom",
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        durationMs: durationMs || 215_000,
        publishedAt: new Date().toISOString(),
        viewCount: null,
        isVevo: false,
        isOfficialChannel: false,
        score: 100,
        confidence: "high",
        signals: [{ label: "Manually selected video", kind: "positive", points: 100 }],
        durationDiffSec: 0,
        youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
        isCustom: true,
      };
      return NextResponse.json({ candidate, quota: await getQuotaStatus() });
    }

    const sessionId = await getSessionId();
    if (!sessionId) {
      return NextResponse.json(
        { error: "Connect your Google / YouTube account to resolve video details." },
        { status: 401 }
      );
    }

    const accessToken = await getValidGoogleAccessToken(sessionId);
    const videos = await fetchYouTubeVideosByIds(accessToken, [videoId]);
    if (videos.length === 0) {
      return NextResponse.json(
        { error: "YouTube video not found, private, or removed." },
        { status: 404 }
      );
    }

    const scored = scoreYouTubeCandidate(
      {
        title: trackTitle || videos[0].title,
        primaryArtist: primaryArtist || videos[0].channelTitle,
        artists: primaryArtist ? [primaryArtist] : [],
        durationMs,
      },
      videos[0]
    );
    scored.isCustom = true;
    scored.signals = [
      { label: "Custom URL override", kind: "neutral", points: 0 },
      ...scored.signals,
    ];

    return NextResponse.json({ candidate: scored, quota: await getQuotaStatus() });
  } catch (err) {
    const quota = await getQuotaStatus();
    if (err instanceof YouTubeApiError) {
      return NextResponse.json(
        { error: err.message, isQuotaExceeded: err.isQuotaExceeded, quota },
        { status: err.status }
      );
    }
    console.error("[Soundreel] Custom video lookup error:", err);
    return NextResponse.json({ error: "Failed to load YouTube video.", quota }, { status: 500 });
  }
}
