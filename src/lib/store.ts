import fs from "node:fs";
import path from "node:path";
import { getDailyQuotaLimit, YOUTUBE_QUOTA_COSTS } from "./config";
import {
  deleteProviderCookie,
  getProviderCookie,
  setProviderCookie,
} from "./session";
import type { AuthUser, CachedTrackMatch, QuotaStatus } from "./types";
import { getPacificDateString } from "./utils";

export interface OAuthTokenSet {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number; // epoch ms
  scope?: string;
  user: AuthUser;
}

export interface ServerSession {
  id: string;
  createdAt: number;
  updatedAt: number;
  spotify?: OAuthTokenSet;
  google?: OAuthTokenSet;
}

interface QuotaBucket {
  datePt: string;
  usedUnits: number;
  lastQuotaExceededAt: string | null;
}

interface StoreFile {
  matches: Record<string, CachedTrackMatch>;
  quota: QuotaBucket;
}

// Vercel serverless filesystem is read-only outside /tmp
const DATA_DIR = process.env.VERCEL
  ? path.join("/tmp", "soundreel-data")
  : path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function createEmptyStore(): StoreFile {
  return {
    matches: {},
    quota: {
      datePt: getPacificDateString(),
      usedUnits: 0,
      lastQuotaExceededAt: null,
    },
  };
}

function readStore(): StoreFile {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return createEmptyStore();
    }
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StoreFile>;
    const todayPt = getPacificDateString();
    const quota: QuotaBucket =
      parsed.quota && parsed.quota.datePt === todayPt
        ? {
            datePt: todayPt,
            usedUnits: Number(parsed.quota.usedUnits) || 0,
            lastQuotaExceededAt: parsed.quota.lastQuotaExceededAt || null,
          }
        : {
            datePt: todayPt,
            usedUnits: 0,
            lastQuotaExceededAt: null,
          };

    return {
      matches: parsed.matches && typeof parsed.matches === "object" ? parsed.matches : {},
      quota,
    };
  } catch (err) {
    console.warn("[Soundreel] Failed to read local store, starting fresh:", err);
    return createEmptyStore();
  }
}

function writeStore(store: StoreFile): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), "utf-8");
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.warn("[Soundreel] Unable to persist cache store:", err);
  }
}

let writeChain: Promise<void> = Promise.resolve();

function withStoreLock<T>(fn: (store: StoreFile) => { mutate: boolean; result: T }): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    writeChain = writeChain
      .catch(() => undefined)
      .then(() => {
        try {
          const store = readStore();
          const { mutate, result } = fn(store);
          if (mutate) {
            writeStore(store);
          }
          resolve(result);
        } catch (error) {
          reject(error);
        }
      });
  });
}

export async function getServerSession(sessionId: string): Promise<ServerSession | null> {
  const [spotify, google] = await Promise.all([
    getProviderCookie<OAuthTokenSet>("spotify"),
    getProviderCookie<OAuthTokenSet>("google"),
  ]);
  if (!spotify && !google) return null;
  const now = Date.now();
  return {
    id: sessionId,
    createdAt: now,
    updatedAt: now,
    ...(spotify ? { spotify } : {}),
    ...(google ? { google } : {}),
  };
}

export async function upsertProviderTokens(
  sessionId: string,
  provider: "spotify" | "google",
  tokens: OAuthTokenSet
): Promise<ServerSession> {
  // Keep cookie compact by trimming unnecessary fields (e.g. avatar URL)
  const compact: OAuthTokenSet = {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: tokens.expiresAt,
    user: {
      id: tokens.user.id,
      displayName: tokens.user.displayName,
      email: tokens.user.email,
    },
  };
  await setProviderCookie(provider, compact);
  const current = await getServerSession(sessionId);
  return (
    current ?? {
      id: sessionId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      [provider]: compact,
    }
  );
}

export async function clearProviderTokens(
  _sessionId: string,
  provider: "spotify" | "google" | "all"
): Promise<void> {
  await deleteProviderCookie(provider);
}

export async function getCachedMatch(spotifyTrackId: string): Promise<CachedTrackMatch | null> {
  const store = readStore();
  const entry = store.matches[spotifyTrackId];
  if (!entry) return null;
  if (Date.now() - new Date(entry.cachedAt).getTime() > CACHE_TTL_MS) {
    return null;
  }
  return entry;
}

export async function setCachedMatch(entry: CachedTrackMatch): Promise<void> {
  await withStoreLock((store) => {
    store.matches[entry.spotifyTrackId] = entry;
    return { mutate: true, result: undefined };
  });
}

export async function getCacheCount(): Promise<number> {
  const store = readStore();
  return Object.keys(store.matches).length;
}

export async function clearMatchCache(): Promise<number> {
  return withStoreLock((store) => {
    const count = Object.keys(store.matches).length;
    store.matches = {};
    return { mutate: count > 0, result: count };
  });
}

export async function recordQuotaUsage(units: number): Promise<QuotaStatus> {
  return withStoreLock((store) => {
    const todayPt = getPacificDateString();
    if (store.quota.datePt !== todayPt) {
      store.quota = {
        datePt: todayPt,
        usedUnits: 0,
        lastQuotaExceededAt: null,
      };
    }
    store.quota.usedUnits = Math.max(0, store.quota.usedUnits + units);
    return { mutate: true, result: formatQuotaStatus(store.quota) };
  });
}

export async function markQuotaExceeded(): Promise<QuotaStatus> {
  return withStoreLock((store) => {
    const dailyLimit = getDailyQuotaLimit();
    const todayPt = getPacificDateString();
    store.quota = {
      datePt: todayPt,
      usedUnits: Math.max(store.quota.usedUnits, dailyLimit),
      lastQuotaExceededAt: new Date().toISOString(),
    };
    return { mutate: true, result: formatQuotaStatus(store.quota) };
  });
}

export async function getQuotaStatus(): Promise<QuotaStatus> {
  const store = readStore();
  return formatQuotaStatus(store.quota);
}

function formatQuotaStatus(bucket: QuotaBucket): QuotaStatus {
  const dailyLimit = getDailyQuotaLimit();
  return {
    datePt: bucket.datePt,
    usedUnits: bucket.usedUnits,
    dailyLimit,
    remainingUnits: Math.max(0, dailyLimit - bucket.usedUnits),
    searchCost: YOUTUBE_QUOTA_COSTS.searchList,
    videoLookupCost: YOUTUBE_QUOTA_COSTS.videosList,
    playlistCreateCost: YOUTUBE_QUOTA_COSTS.playlistInsert,
    playlistInsertCost: YOUTUBE_QUOTA_COSTS.playlistItemInsert,
    lastQuotaExceededAt: bucket.lastQuotaExceededAt,
  };
}
