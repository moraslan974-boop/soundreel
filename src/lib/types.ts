export interface AuthUser {
  id: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
}

export interface SessionStatus {
  spotify: {
    connected: boolean;
    configured: boolean;
    clientCredentialsConfigured: boolean;
    user: AuthUser | null;
  };
  google: {
    connected: boolean;
    configured: boolean;
    user: AuthUser | null;
  };
  baseUrl: string;
  quota: QuotaStatus;
  cacheEntries: number;
}

export interface QuotaStatus {
  datePt: string;
  usedUnits: number;
  dailyLimit: number;
  remainingUnits: number;
  searchCost: number;
  videoLookupCost: number;
  playlistCreateCost: number;
  playlistInsertCost: number;
  lastQuotaExceededAt: string | null;
}

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  description: string;
  coverUrl: string | null;
  ownerName: string;
  trackCount: number;
  isPublic: boolean | null;
  spotifyUrl: string;
}

export interface SpotifyTrack {
  /** Stable key unique per row in a playlist (handles duplicates cleanly). */
  rowId: string;
  /** Position in the original Spotify playlist (0-indexed). */
  index: number;
  /** Spotify track ID (null for local/removed tracks). */
  id: string | null;
  title: string;
  primaryArtist: string;
  artists: string[];
  album: string;
  albumArtUrl: string | null;
  durationMs: number;
  spotifyUrl: string | null;
  isLocal: boolean;
  isUnavailable: boolean;
  isDuplicate: boolean;
  /** Original track ID this duplicates, if any. */
  duplicateOfRowId?: string | null;
}

export interface SpotifyPlaylistDetail {
  id: string;
  name: string;
  description: string;
  coverUrl: string | null;
  ownerName: string;
  totalTracks: number;
  loadedTracks: number;
  isPublic: boolean | null;
  spotifyUrl: string;
  tracks: SpotifyTrack[];
  source: "user_oauth" | "client_credentials" | "demo";
  warnings: string[];
}

export type MatchSignalKind = "positive" | "negative" | "neutral";

export interface MatchSignal {
  label: string;
  kind: MatchSignalKind;
  points: number;
}

export interface YouTubeCandidate {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  thumbnailUrl: string;
  durationMs: number;
  publishedAt: string;
  viewCount: number | null;
  isVevo: boolean;
  isOfficialChannel: boolean;
  score: number;
  confidence: "high" | "medium" | "low";
  signals: MatchSignal[];
  durationDiffSec: number | null;
  youtubeUrl: string;
  isCustom?: boolean;
}

export type TrackMatchStatus =
  | "unmatched"
  | "matching"
  | "matched"
  | "cached"
  | "no_results"
  | "unavailable"
  | "error"
  | "quota_exceeded";

export interface TrackMatchState {
  status: TrackMatchStatus;
  searchQuery: string;
  selectedVideoId: string | null;
  selectedCandidate: YouTubeCandidate | null;
  alternatives: YouTubeCandidate[];
  skipped: boolean;
  error?: string;
  matchedAt?: string;
  fromCache?: boolean;
}

export type YouTubePrivacyStatus = "private" | "unlisted" | "public";

export type ExportItemStatus = "pending" | "adding" | "added" | "skipped" | "failed";

export interface ExportItemResult {
  rowId: string;
  videoId: string | null;
  title: string;
  artist: string;
  status: ExportItemStatus;
  playlistItemId?: string;
  error?: string;
  quotaExceeded?: boolean;
}

export interface ExportSummary {
  playlistId: string;
  playlistUrl: string;
  title: string;
  description: string;
  privacyStatus: YouTubePrivacyStatus;
  addedCount: number;
  skippedCount: number;
  failedCount: number;
  isDemo: boolean;
  createdAt: string;
}

export interface CachedTrackMatch {
  spotifyTrackId: string;
  searchQuery: string;
  topMatch: YouTubeCandidate;
  alternatives: YouTubeCandidate[];
  cachedAt: string;
}
