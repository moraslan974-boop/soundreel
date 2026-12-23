import { NextResponse } from "next/server";
import { getDemoPlaylistBundle } from "@/lib/demo-data";

export async function GET() {
  const bundle = getDemoPlaylistBundle();
  return NextResponse.json(bundle, { headers: { "Cache-Control": "no-store" } });
}
