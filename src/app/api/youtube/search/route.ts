import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { searchDemoCandidates } from "@/lib/demo-data";
import { rankYouTubeCandidates } from "@/lib/matcher";
import { getSessionId } from "@/lib/session";
import { getQuotaStatus } from "@/lib/store";
import {
  getValidGoogleAccessToken,
  searchYouTubeVideos,
  YouTubeApiError,
} from "@/lib/youtube";

const SearchSchema = z.object({
  query: z.string().min(1, "Enter a search query."),
  trackTitle: z.string().default(""),
  primaryArtist: z.string().default(""),
  durationMs: z.number().nonnegative().default(0),
  demo: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SearchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid search request." },
        { status: 400 }
      );
    }

    const { query, trackTitle, primaryArtist, durationMs, demo } = parsed.data;

    if (demo) {
      const results = searchDemoCandidates(trackTitle, query);
      const quota = await getQuotaStatus();
      return NextResponse.json({ results, quota });
    }

    const sessionId = await getSessionId();
    if (!sessionId) {
      return NextResponse.json(
        { error: "Connect your Google / YouTube account to search YouTube." },
        { status: 401 }
      );
    }

    const accessToken = await getValidGoogleAccessToken(sessionId);
    const rawVideos = await searchYouTubeVideos(accessToken, query, 8);
    const results = rankYouTubeCandidates(
      {
        title: trackTitle || query,
        primaryArtist: primaryArtist || query.split(" ")[0] || "",
        artists: primaryArtist ? [primaryArtist] : [],
        durationMs,
      },
      rawVideos
    );

    const quota = await getQuotaStatus();
    return NextResponse.json({ results, quota });
  } catch (err) {
    const quota = await getQuotaStatus();
    if (err instanceof YouTubeApiError) {
      return NextResponse.json(
        {
          error: err.isQuotaExceeded
            ? "YouTube API daily quota exceeded (HTTP 403)."
            : err.message,
          isQuotaExceeded: err.isQuotaExceeded,
          quota,
        },
        { status: err.status }
      );
    }
    console.error("[Soundreel] Manual YouTube search error:", err);
    return NextResponse.json({ error: "YouTube search failed.", quota }, { status: 500 });
  }
}
