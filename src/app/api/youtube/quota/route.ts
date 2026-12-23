import { NextResponse } from "next/server";
import { clearMatchCache, getCacheCount, getQuotaStatus } from "@/lib/store";

export async function GET() {
  const [quota, cacheEntries] = await Promise.all([getQuotaStatus(), getCacheCount()]);
  return NextResponse.json({ quota, cacheEntries }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  const removed = await clearMatchCache();
  return NextResponse.json({ removed, cacheEntries: 0 });
}
