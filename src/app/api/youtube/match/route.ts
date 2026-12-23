import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { searchDemoCandidates } from "@/lib/demo-data";
import { buildYouTubeSearchQuery, rankYouTubeCandidates } from "@/lib/matcher";
import { getSessionId } from "@/lib/session";
import { getCachedMatch, getQuotaStatus, setCachedMatch } from "@/lib/store";
import {
  getValidGoogleAccessToken,
  searchYouTubeVideos,
  YouTubeApiError,
} from "@/lib/youtube";

const MatchSchema = z.object({
  track: z.object({
    id: z.string().nullable(),
    title: z.string().min(1),
    primaryArtist: z.string().min(1),
    artists: z.array(z.string()).default([]),
    durationMs: z.number().nonnegative().default(0),
  }),
  useCache: z.boolean().default(true),
  forceRefresh: z.boolean().default(false),
  demo: z.boolean().default(false),
  customQuery: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = MatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid match request." },
        { status: 400 }
      );
    }

    const { track, useCache, forceRefresh, demo, customQuery } = parsed.data;
    const query = (customQuery && customQuery.trim()) || buildYouTubeSearchQuery(track);

    if (demo) {
      const ranked = searchDemoCandidates(track.title, `${track.primaryArtist} ${track.title}`);
      const quota = await getQuotaStatus();
      return NextResponse.json({
        searchQuery: query,
        topMatch: ranked[0] || null,
        alternatives: ranked.slice(1, 4),
        fromCache: false,
        quota,
      });
    }

    // Check server-side match cache before burning 100 YouTube quota units
    if (useCache && !forceRefresh && track.id && !customQuery) {
      const cached = await getCachedMatch(track.id);
      if (cached) {
        const quota = await getQuotaStatus();
        return NextResponse.json({
          searchQuery: cached.searchQuery,
          topMatch: cached.topMatch,
          alternatives: cached.alternatives,
          fromCache: true,
          quota,
        });
      }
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
    const ranked = rankYouTubeCandidates(track, rawVideos);
    const topMatch = ranked[0] || null;
    const alternatives = ranked.slice(1, 4);

    if (topMatch && track.id && !customQuery) {
      await setCachedMatch({
        spotifyTrackId: track.id,
        searchQuery: query,
        topMatch,
        alternatives,
        cachedAt: new Date().toISOString(),
      });
    }

    const quota = await getQuotaStatus();
    return NextResponse.json({
      searchQuery: query,
      topMatch,
      alternatives,
      fromCache: false,
      quota,
    });
  } catch (err) {
    const quota = await getQuotaStatus();
    if (err instanceof YouTubeApiError) {
      return NextResponse.json(
        {
          error: err.isQuotaExceeded
            ? "YouTube API daily quota exceeded (HTTP 403). Your matched tracks are saved—resume after the midnight Pacific reset."
            : err.message,
          isQuotaExceeded: err.isQuotaExceeded,
          reason: err.reason,
          quota,
        },
        { status: err.status }
      );
    }
    console.error("[Soundreel] YouTube match error:", err);
    return NextResponse.json({ error: "Failed to match track on YouTube.", quota }, { status: 500 });
  }
}
