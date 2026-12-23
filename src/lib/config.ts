export const SPOTIFY_SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-read-email",
].join(" ");

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube",
].join(" ");

export const YOUTUBE_QUOTA_COSTS = {
  searchList: 100,
  videosList: 1,
  channelsList: 1,
  playlistInsert: 50,
  playlistItemInsert: 50,
} as const;

export const DEFAULT_DAILY_QUOTA_LIMIT = 10_000;

export const SESSION_COOKIE_NAME = "soundreel_sid";
export const OAUTH_STATE_COOKIE_NAME = "soundreel_oauth_state";
export const SPOTIFY_TOKEN_COOKIE_NAME = "soundreel_tok_spotify";
export const GOOGLE_TOKEN_COOKIE_NAME = "soundreel_tok_google";

export function getAppBaseUrl(requestOrigin?: string): string {
  const configured =
    process.env.APP_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (requestOrigin) {
    return requestOrigin.replace(/\/+$/, "");
  }

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  return "http://127.0.0.1:3000";
}

export function getRequestOrigin(req?: Request): string | undefined {
  if (!req) return undefined;
  const fwdHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const fwdProto =
    req.headers.get("x-forwarded-proto") ||
    (fwdHost && (fwdHost.startsWith("127.0.0.1") || fwdHost.startsWith("localhost"))
      ? "http"
      : "https");
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`.replace(/\/+$/, "");
  }
  try {
    return new URL(req.url).origin;
  } catch {
    return undefined;
  }
}

export function getSpotifyConfig(requestOrigin?: string) {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim() || "";
  const redirectUri =
    process.env.SPOTIFY_REDIRECT_URI?.trim() ||
    `${getAppBaseUrl(requestOrigin)}/api/auth/spotify/callback`;

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
    clientCredentialsConfigured: Boolean(clientId && clientSecret),
  };
}

export function getGoogleConfig(requestOrigin?: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${getAppBaseUrl(requestOrigin)}/api/auth/google/callback`;

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

export function getDailyQuotaLimit(): number {
  const raw = Number(process.env.YOUTUBE_DAILY_QUOTA_LIMIT);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.floor(raw);
  }
  return DEFAULT_DAILY_QUOTA_LIMIT;
}

export function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  const globalAny = globalThis as typeof globalThis & { __soundreelSecret?: string };
  if (!globalAny.__soundreelSecret) {
    if (process.env.NODE_ENV === "production") {
      console.warn(
        "[Soundreel] SESSION_SECRET is missing or too short. Set a 32+ byte secret in env vars."
      );
    }
    globalAny.__soundreelSecret = "dev-soundreel-ephemeral-secret-change-in-env";
  }
  return globalAny.__soundreelSecret;
}
