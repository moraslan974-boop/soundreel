import { getGoogleConfig, GOOGLE_SCOPES, YOUTUBE_QUOTA_COSTS } from "./config";
import { type RawYouTubeVideo } from "./matcher";
import {
  getServerSession,
  markQuotaExceeded,
  type OAuthTokenSet,
  recordQuotaUsage,
  upsertProviderTokens,
} from "./store";
import type { AuthUser, YouTubePrivacyStatus } from "./types";
import { parseIsoDurationToMs } from "./utils";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";

export class YouTubeApiError extends Error {
  status: number;
  reason?: string;
  isQuotaExceeded: boolean;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = "YouTubeApiError";
    this.status = status;
    this.reason = reason;
    this.isQuotaExceeded =
      status === 403 &&
      (reason === "quotaExceeded" ||
        reason === "dailyLimitExceeded" ||
        /quota/i.test(message));
  }
}

export function buildGoogleAuthUrl(state: string, requestOrigin?: string): string {
  const { clientId, redirectUri } = getGoogleConfig(requestOrigin);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(
  code: string,
  requestOrigin?: string
): Promise<OAuthTokenSet> {
  const { clientId, clientSecret, redirectUri } = getGoogleConfig(requestOrigin);
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new YouTubeApiError(`Google token exchange failed (${res.status}): ${text}`, res.status);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  const user = await fetchGoogleUser(data.access_token);
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    scope: data.scope,
    user,
  };
}

async function refreshGoogleToken(sessionId: string, existing: OAuthTokenSet): Promise<OAuthTokenSet> {
  if (!existing.refreshToken) {
    throw new YouTubeApiError("Google session expired. Please reconnect your Google account.", 401);
  }

  const { clientId, clientSecret } = getGoogleConfig();
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: existing.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new YouTubeApiError(`Google token refresh failed (${res.status}): ${text}`, res.status);
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
    scope?: string;
  };

  const updated: OAuthTokenSet = {
    accessToken: data.access_token,
    refreshToken: existing.refreshToken,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    scope: data.scope ?? existing.scope,
    user: existing.user,
  };
  await upsertProviderTokens(sessionId, "google", updated);
  return updated;
}

async function fetchGoogleUser(accessToken: string): Promise<AuthUser> {
  const res = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) {
    return { id: "google-user", displayName: "YouTube Account" };
  }
  const profile = (await res.json()) as {
    sub: string;
    name?: string;
    email?: string;
    picture?: string;
  };
  return {
    id: profile.sub,
    displayName: profile.name || profile.email || "YouTube Account",
    email: profile.email,
    avatarUrl: profile.picture,
  };
}

export async function getValidGoogleAccessToken(sessionId: string): Promise<string> {
  const session = await getServerSession(sessionId);
  if (!session?.google) {
    throw new YouTubeApiError("Google / YouTube account is not connected.", 401);
  }
  if (Date.now() < session.google.expiresAt) {
    return session.google.accessToken;
  }
  const refreshed = await refreshGoogleToken(sessionId, session.google);
  return refreshed.accessToken;
}

async function youtubeFetch<T>(
  url: string,
  accessToken: string,
  options?: RequestInit,
  quotaCost = 0
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let reason: string | undefined;
    let message = `YouTube API error (${res.status})`;
    try {
      const body = (await res.json()) as {
        error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> };
      };
      reason = body?.error?.errors?.[0]?.reason;
      message = body?.error?.message || body?.error?.errors?.[0]?.message || message;
    } catch {
      // ignore parse failure
    }

    const err = new YouTubeApiError(message, res.status, reason);
    if (err.isQuotaExceeded) {
      await markQuotaExceeded();
    }
    throw err;
  }

  if (quotaCost > 0) {
    await recordQuotaUsage(quotaCost);
  }

  return (await res.json()) as T;
}

export async function searchYouTubeVideos(
  accessToken: string,
  query: string,
  maxResults = 8
): Promise<RawYouTubeVideo[]> {
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    maxResults: String(Math.min(Math.max(maxResults, 1), 15)),
    q: query,
  });

  const searchRes = await youtubeFetch<{
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        channelId?: string;
        publishedAt?: string;
        thumbnails?: {
          medium?: { url?: string };
          high?: { url?: string };
          default?: { url?: string };
        };
      };
    }>;
  }>(`${YOUTUBE_API_BASE}/search?${params.toString()}`, accessToken, undefined, YOUTUBE_QUOTA_COSTS.searchList);

  const videoIds = (searchRes.items || [])
    .map((item) => item.id?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) return [];

  return fetchYouTubeVideosByIds(accessToken, videoIds);
}

export async function fetchYouTubeVideosByIds(
  accessToken: string,
  videoIds: string[]
): Promise<RawYouTubeVideo[]> {
  const uniqueIds = Array.from(new Set(videoIds)).slice(0, 50);
  if (uniqueIds.length === 0) return [];

  const params = new URLSearchParams({
    part: "snippet,contentDetails,statistics",
    id: uniqueIds.join(","),
  });

  const data = await youtubeFetch<{
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        channelTitle?: string;
        channelId?: string;
        publishedAt?: string;
        categoryId?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      contentDetails?: { duration?: string };
      statistics?: { viewCount?: string };
    }>;
  }>(`${YOUTUBE_API_BASE}/videos?${params.toString()}`, accessToken, undefined, YOUTUBE_QUOTA_COSTS.videosList);

  const byId = new Map<string, RawYouTubeVideo>();
  for (const item of data.items || []) {
    byId.set(item.id, {
      videoId: item.id,
      title: item.snippet?.title || "Untitled Video",
      channelTitle: item.snippet?.channelTitle || "Unknown Channel",
      channelId: item.snippet?.channelId || "",
      thumbnailUrl:
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.default?.url ||
        `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`,
      durationMs: parseIsoDurationToMs(item.contentDetails?.duration),
      publishedAt: item.snippet?.publishedAt || "",
      viewCount: item.statistics?.viewCount ? Number(item.statistics.viewCount) : null,
      categoryId: item.snippet?.categoryId,
    });
  }

  return uniqueIds.map((id) => byId.get(id)).filter((v): v is RawYouTubeVideo => Boolean(v));
}

export async function createYouTubePlaylist(
  accessToken: string,
  input: {
    title: string;
    description: string;
    privacyStatus: YouTubePrivacyStatus;
  }
): Promise<{ id: string; title: string; url: string }> {
  const res = await youtubeFetch<{ id: string; snippet?: { title?: string } }>(
    `${YOUTUBE_API_BASE}/playlists?part=snippet,status`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        snippet: {
          title: input.title.slice(0, 150),
          description: input.description.slice(0, 5000),
        },
        status: {
          privacyStatus: input.privacyStatus,
        },
      }),
    },
    YOUTUBE_QUOTA_COSTS.playlistInsert
  );

  return {
    id: res.id,
    title: res.snippet?.title || input.title,
    url: `https://www.youtube.com/playlist?list=${res.id}`,
  };
}

export async function addVideoToYouTubePlaylist(
  accessToken: string,
  playlistId: string,
  videoId: string,
  position?: number
): Promise<{ playlistItemId: string }> {
  const snippet: {
    playlistId: string;
    resourceId: { kind: string; videoId: string };
    position?: number;
  } = {
    playlistId,
    resourceId: {
      kind: "youtube#video",
      videoId,
    },
  };
  if (typeof position === "number" && position >= 0) {
    snippet.position = position;
  }

  const res = await youtubeFetch<{ id: string }>(
    `${YOUTUBE_API_BASE}/playlistItems?part=snippet`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({ snippet }),
    },
    YOUTUBE_QUOTA_COSTS.playlistItemInsert
  );

  return { playlistItemId: res.id };
}
