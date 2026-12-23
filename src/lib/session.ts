import crypto from "node:crypto";
import { cookies } from "next/headers";
import {
  getAppBaseUrl,
  getSessionSecret,
  GOOGLE_TOKEN_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SPOTIFY_TOKEN_COOKIE_NAME,
} from "./config";

const COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

function isHttpsCookie(): boolean {
  if (process.env.VERCEL === "1" || process.env.VERCEL) return true;
  return getAppBaseUrl().startsWith("https://");
}

function deriveEncryptionKey(): Buffer {
  return crypto.createHash("sha256").update(getSessionSecret()).digest();
}

function sign(value: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(value)
    .digest("base64url");
}

function packSignedValue(value: string): string {
  return `${value}.${sign(value)}`;
}

function verifySignedValue(token: string | undefined): string | null {
  if (!token) return null;
  const idx = token.lastIndexOf(".");
  if (idx <= 0) return null;
  const value = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = sign(value);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return value;
}

export function encryptTokenPayload(payload: unknown): string {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf-8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptTokenPayload<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  try {
    const key = deriveEncryptionKey();
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const encrypted = Buffer.from(parts[2], "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return JSON.parse(decrypted.toString("utf-8")) as T;
  } catch {
    return null;
  }
}

export async function getSessionId(): Promise<string | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySignedValue(raw);
}

export async function ensureSessionId(): Promise<string> {
  const existing = await getSessionId();
  if (existing) return existing;

  const newId = crypto.randomBytes(24).toString("base64url");
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, packSignedValue(newId), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsCookie(),
    path: "/",
    maxAge: COOKIE_MAX_AGE_SEC,
  });
  return newId;
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getProviderCookie<T>(provider: "spotify" | "google"): Promise<T | null> {
  const cookieStore = await cookies();
  const name = provider === "spotify" ? SPOTIFY_TOKEN_COOKIE_NAME : GOOGLE_TOKEN_COOKIE_NAME;
  return decryptTokenPayload<T>(cookieStore.get(name)?.value);
}

export async function setProviderCookie(
  provider: "spotify" | "google",
  payload: unknown
): Promise<void> {
  const cookieStore = await cookies();
  const name = provider === "spotify" ? SPOTIFY_TOKEN_COOKIE_NAME : GOOGLE_TOKEN_COOKIE_NAME;
  const sealed = encryptTokenPayload(payload);
  cookieStore.set(name, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsCookie(),
    path: "/",
    maxAge: COOKIE_MAX_AGE_SEC,
  });
}

export async function deleteProviderCookie(provider: "spotify" | "google" | "all"): Promise<void> {
  const cookieStore = await cookies();
  if (provider === "spotify" || provider === "all") {
    cookieStore.delete(SPOTIFY_TOKEN_COOKIE_NAME);
  }
  if (provider === "google" || provider === "all") {
    cookieStore.delete(GOOGLE_TOKEN_COOKIE_NAME);
  }
}

export async function createOAuthStateCookie(provider: "spotify" | "google"): Promise<string> {
  const nonce = crypto.randomBytes(20).toString("base64url");
  const payload = `${provider}:${nonce}`;
  const cookieStore = await cookies();
  cookieStore.set(`${OAUTH_STATE_COOKIE_NAME}_${provider}`, packSignedValue(payload), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsCookie(),
    path: "/",
    maxAge: 600,
  });
  return nonce;
}

export async function consumeOAuthStateCookie(
  provider: "spotify" | "google",
  returnedState: string | null
): Promise<boolean> {
  const cookieStore = await cookies();
  const cookieName = `${OAUTH_STATE_COOKIE_NAME}_${provider}`;
  const raw = cookieStore.get(cookieName)?.value;
  cookieStore.delete(cookieName);

  if (!returnedState || !raw) return false;
  const verified = verifySignedValue(raw);
  if (!verified) return false;
  return verified === `${provider}:${returnedState}`;
}
