/**
 * Parse a Spotify playlist ID from a URL, URI, or raw 22-char base62 ID.
 */
export function parseSpotifyPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // spotify:playlist:37i9dQZF1DXcBWIGoYBM5M
  const uriMatch = trimmed.match(/^spotify:playlist:([a-zA-Z0-9]{10,32})$/);
  if (uriMatch) return uriMatch[1];

  // Raw ID
  if (/^[a-zA-Z0-9]{15,32}$/.test(trimmed)) {
    return trimmed;
  }

  // URL forms (including localized paths like /intl-en/playlist/...)
  try {
    const normalized = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
    const url = new URL(normalized);
    if (!url.hostname.includes("spotify.com")) return null;
    const match = url.pathname.match(/\/playlist\/([a-zA-Z0-9]{10,32})/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * Parse a YouTube video ID from a watch URL, short URL, embed, music.youtube.com, or raw 11-char ID.
 */
export function parseYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const normalized = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = url.pathname.replace(/^\//, "").split("/")[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host.endsWith("youtube.com")) {
      const v = url.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      const pathMatch = url.pathname.match(/^\/(?:embed|shorts|v|live)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch) return pathMatch[1];
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Parse ISO 8601 duration (e.g., PT4M13S, PT1H2M5S) into milliseconds.
 */
export function parseIsoDurationToMs(iso: string | undefined | null): number {
  if (!iso) return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return ((hours * 3600 + minutes * 60 + seconds) * 1000);
}

/**
 * Format milliseconds as m:ss or h:mm:ss.
 */
export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms <= 0 || !Number.isFinite(ms)) return "—";
  const totalSec = Math.round(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

/**
 * Format a duration delta in seconds (e.g. "+12s", "-3s", "Exact").
 */
export function formatDurationDelta(diffSec: number | null): string {
  if (diffSec === null || !Number.isFinite(diffSec)) return "—";
  const rounded = Math.round(diffSec);
  if (Math.abs(rounded) <= 1) return "Exact";
  return rounded > 0 ? `+${rounded}s` : `${rounded}s`;
}

/**
 * Format view counts concisely (e.g. 1.2B, 42.5M, 810K).
 */
export function formatCompactNumber(num: number | null | undefined): string {
  if (num === null || num === undefined || !Number.isFinite(num)) return "";
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: num >= 1_000_000 ? 1 : 0,
  }).format(num);
}

/**
 * Current date string in America/Los_Angeles (matches YouTube Data API v3 daily quota reset).
 */
export function getPacificDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
