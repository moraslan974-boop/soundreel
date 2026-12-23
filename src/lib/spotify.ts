import { getSpotifyConfig, SPOTIFY_SCOPES } from "./config";
import { getServerSession, type OAuthTokenSet, upsertProviderTokens } from "./store";
import type { AuthUser, SpotifyPlaylistDetail, SpotifyPlaylistSummary, SpotifyTrack } from "./types";

const SPOTIFY_API_BASE = "https://api.spotify.com/v1";
const SPOTIFY_ACCOUNTS_BASE = "https://accounts.spotify.com";

export class SpotifyApiError extends Error {
  status: number;
  retryAfterSec?: number;

  constructor(message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.name = "SpotifyApiError";
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export function buildSpotifyAuthUrl(state: string, requestOrigin?: string): string {
  const { clientId, redirectUri } = getSpotifyConfig(requestOrigin);
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    state,
    scope: SPOTIFY_SCOPES,
    show_dialog: "false",
  });
  return `${SPOTIFY_ACCOUNTS_BASE}/authorize?${params.toString()}`;
}

function getBasicAuthHeader(): string {
  const { clientId, clientSecret } = getSpotifyConfig();
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
}

export async function exchangeSpotifyCode(
  code: string,
  requestOrigin?: string
): Promise<OAuthTokenSet> {
  const { redirectUri } = getSpotifyConfig(requestOrigin);
  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE}/api/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: getBasicAuthHeader(),
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new SpotifyApiError(`Spotify token exchange failed (${res.status}): ${text}`, res.status);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  const user = await fetchSpotifyUser(data.access_token);
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    scope: data.scope,
    user,
  };
}

async function refreshSpotifyToken(sessionId: string, existing: OAuthTokenSet): Promise<OAuthTokenSet> {
  if (!existing.refreshToken) {
    throw new SpotifyApiError("Spotify session expired. Please reconnect your Spotify account.", 401);
  }

  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE}/api/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: getBasicAuthHeader(),
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: existing.refreshToken,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new SpotifyApiError(`Spotify token refresh failed (${res.status}): ${text}`, res.status);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  const updated: OAuthTokenSet = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? existing.refreshToken,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    scope: data.scope ?? existing.scope,
    user: existing.user,
  };
  await upsertProviderTokens(sessionId, "spotify", updated);
  return updated;
}

let cachedClientToken: { accessToken: string; expiresAt: number } | null = null;

async function getClientCredentialsToken(): Promise<string> {
  const { configured } = getSpotifyConfig();
  if (!configured) {
    throw new SpotifyApiError(
      "Spotify API credentials are not configured on the server. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET to .env.local or try Demo Mode.",
      503
    );
  }

  if (cachedClientToken && Date.now() < cachedClientToken.expiresAt) {
    return cachedClientToken.accessToken;
  }

  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE}/api/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: getBasicAuthHeader(),
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new SpotifyApiError(`Spotify client credentials auth failed (${res.status}): ${text}`, res.status);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedClientToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
  return data.access_token;
}

async function getValidUserAccessToken(sessionId: string): Promise<string | null> {
  const session = await getServerSession(sessionId);
  if (!session?.spotify) return null;
  if (Date.now() < session.spotify.expiresAt) {
    return session.spotify.accessToken;
  }
  const refreshed = await refreshSpotifyToken(sessionId, session.spotify);
  return refreshed.accessToken;
}

async function spotifyFetch<T>(url: string, accessToken: string, retries = 3): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });

    if (res.status === 429 && attempt < retries) {
      const retryAfterHeader = Number(res.headers.get("Retry-After"));
      const waitSec = Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? retryAfterHeader : Math.pow(2, attempt + 1);
      // Cap wait inside a single HTTP route request so the server doesn't hang forever
      if (waitSec <= 15) {
        await new Promise((resolve) => setTimeout(resolve, waitSec * 1000));
        continue;
      }
      throw new SpotifyApiError(
        `Spotify rate limit hit. Please retry after ${waitSec} seconds.`,
        429,
        waitSec
      );
    }

    if (!res.ok) {
      let message = `Spotify API error (${res.status})`;
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body?.error?.message) message = body.error.message;
      } catch {
        // ignore JSON parse failure
      }
      throw new SpotifyApiError(message, res.status);
    }

    return (await res.json()) as T;
  }

  throw new SpotifyApiError("Spotify request failed after multiple retries.", 429);
}

async function fetchSpotifyUser(accessToken: string): Promise<AuthUser> {
  const me = await spotifyFetch<{
    id: string;
    display_name?: string;
    email?: string;
    images?: Array<{ url: string }>;
  }>(`${SPOTIFY_API_BASE}/me`, accessToken);

  return {
    id: me.id,
    displayName: me.display_name || me.id,
    email: me.email,
    avatarUrl: me.images?.[0]?.url,
  };
}

interface RawPlaylistItem {
  id: string;
  name: string;
  description?: string;
  public?: boolean | null;
  images?: Array<{ url: string }> | null;
  owner?: { display_name?: string; id?: string };
  tracks?: { total?: number };
  items?: { total?: number };
  external_urls?: { spotify?: string };
}

export async function getUserSpotifyPlaylists(sessionId: string): Promise<SpotifyPlaylistSummary[]> {
  const accessToken = await getValidUserAccessToken(sessionId);
  if (!accessToken) {
    throw new SpotifyApiError("Spotify account is not connected.", 401);
  }

  const playlists: SpotifyPlaylistSummary[] = [];
  let nextUrl: string | null = `${SPOTIFY_API_BASE}/me/playlists?limit=50`;
  let pages = 0;

  while (nextUrl && pages < 10) {
    pages += 1;
    const page: { items: RawPlaylistItem[]; next: string | null } = await spotifyFetch<{
      items: RawPlaylistItem[];
      next: string | null;
    }>(nextUrl, accessToken);

    for (const item of page.items || []) {
      if (!item?.id) continue;
      playlists.push({
        id: item.id,
        name: item.name || "Untitled Playlist",
        description: stripHtmlEntities(item.description || ""),
        coverUrl: item.images?.[0]?.url ?? null,
        ownerName: item.owner?.display_name || item.owner?.id || "Spotify User",
        trackCount: item.tracks?.total ?? item.items?.total ?? 0,
        isPublic: item.public ?? null,
        spotifyUrl: item.external_urls?.spotify || `https://open.spotify.com/playlist/${item.id}`,
      });
    }

    nextUrl = page.next;
  }

  return playlists;
}

interface RawSpotifyTrackObject {
  is_local?: boolean;
  track?: {
    id: string | null;
    name: string;
    duration_ms: number;
    is_local?: boolean;
    type?: string;
    artists?: Array<{ name: string }>;
    album?: {
      name?: string;
      images?: Array<{ url: string }>;
    };
    external_urls?: { spotify?: string };
  } | null;
  item?: {
    id: string | null;
    name: string;
    duration_ms: number;
    is_local?: boolean;
    type?: string;
    artists?: Array<{ name: string }>;
    album?: {
      name?: string;
      images?: Array<{ url: string }>;
    };
    external_urls?: { spotify?: string };
  } | null;
}

function stripHtmlEntities(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

export async function getSpotifyPlaylistDetail(
  playlistId: string,
  sessionId: string | null
): Promise<SpotifyPlaylistDetail> {
  let accessToken: string | null = null;
  let source: "user_oauth" | "client_credentials" = "client_credentials";

  if (sessionId) {
    try {
      const userToken = await getValidUserAccessToken(sessionId);
      if (userToken) {
        accessToken = userToken;
        source = "user_oauth";
      }
    } catch {
      // Fall back to client credentials for public playlists
    }
  }

  if (!accessToken) {
    accessToken = await getClientCredentialsToken();
    source = "client_credentials";
  }

  const metaFields = "id,name,description,public,images,owner(display_name,id),external_urls,tracks(total)";
  const meta = await spotifyFetch<RawPlaylistItem>(
    `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}?fields=${encodeURIComponent(metaFields)}`,
    accessToken
  );

  // Paginate through all tracks (limit=100 per page)
  const tracks: SpotifyTrack[] = [];
  const seenIds = new Map<string, string>(); // spotifyTrackId -> first rowId
  const warnings: string[] = [];
  let unavailableCount = 0;
  let duplicateCount = 0;
  let localCount = 0;

  let nextUrl: string | null = `${SPOTIFY_API_BASE}/playlists/${encodeURIComponent(playlistId)}/tracks?limit=100&offset=0`;
  let pages = 0;
  const MAX_PAGES = 25; // up to 2,500 tracks safely

  while (nextUrl && pages < MAX_PAGES) {
    pages += 1;
    const page: {
      items: RawSpotifyTrackObject[];
      next: string | null;
      total: number;
    } = await spotifyFetch<{
      items: RawSpotifyTrackObject[];
      next: string | null;
      total: number;
    }>(nextUrl, accessToken);

    for (const entry of page.items || []) {
      const idx = tracks.length;
      const t = entry?.track ?? entry?.item ?? null;
      const rowId = `row-${idx}-${t?.id || "missing"}`;

      if (!t || (!t.name && !t.id)) {
        unavailableCount += 1;
        tracks.push({
          rowId,
          index: idx,
          id: null,
          title: "Unavailable or removed track",
          primaryArtist: "Unknown Artist",
          artists: [],
          album: "—",
          albumArtUrl: null,
          durationMs: 0,
          spotifyUrl: null,
          isLocal: false,
          isUnavailable: true,
          isDuplicate: false,
        });
        continue;
      }

      const isLocal = Boolean(entry.is_local || t.is_local);
      if (isLocal) localCount += 1;

      const isPodcast = t.type && t.type !== "track";
      const isUnavailable = Boolean(isPodcast || (!t.id && !isLocal));
      if (isUnavailable) unavailableCount += 1;

      let isDuplicate = false;
      let duplicateOfRowId: string | null = null;
      if (t.id) {
        const firstRow = seenIds.get(t.id);
        if (firstRow) {
          isDuplicate = true;
          duplicateOfRowId = firstRow;
          duplicateCount += 1;
        } else {
          seenIds.set(t.id, rowId);
        }
      }

      const artistNames = (t.artists || []).map((a) => a.name).filter(Boolean);

      tracks.push({
        rowId,
        index: idx,
        id: t.id,
        title: t.name || "Untitled Track",
        primaryArtist: artistNames[0] || "Unknown Artist",
        artists: artistNames,
        album: t.album?.name || "—",
        albumArtUrl: t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || null,
        durationMs: t.duration_ms || 0,
        spotifyUrl: t.external_urls?.spotify || (t.id ? `https://open.spotify.com/track/${t.id}` : null),
        isLocal,
        isUnavailable,
        isDuplicate,
        duplicateOfRowId,
      });
    }

    nextUrl = page.next;
  }

  if (unavailableCount > 0) {
    warnings.push(`${unavailableCount} unavailable or removed track${unavailableCount === 1 ? "" : "s"} detected and will be skipped automatically.`);
  }
  if (localCount > 0) {
    warnings.push(`${localCount} local file${localCount === 1 ? "" : "s"} found (cannot be cached by Spotify ID).`);
  }
  if (duplicateCount > 0) {
    warnings.push(`${duplicateCount} duplicate track${duplicateCount === 1 ? "" : "s"} found. Matches will reuse the cached result to save YouTube quota.`);
  }
  if (nextUrl) {
    warnings.push(`Playlist exceeds ${tracks.length} loaded tracks; capped at ${MAX_PAGES * 100} tracks for safety.`);
  }

  return {
    id: meta.id,
    name: meta.name || "Imported Spotify Playlist",
    description: stripHtmlEntities(meta.description || ""),
    coverUrl: meta.images?.[0]?.url ?? null,
    ownerName: meta.owner?.display_name || meta.owner?.id || "Spotify User",
    totalTracks: meta.tracks?.total ?? meta.items?.total ?? tracks.length,
    loadedTracks: tracks.length,
    isPublic: meta.public ?? null,
    spotifyUrl: meta.external_urls?.spotify || `https://open.spotify.com/playlist/${meta.id}`,
    tracks,
    source,
    warnings,
  };
}
