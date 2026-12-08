/**
 * GET /api/define?w=<word> → { zh, pinyin, en, hsk } or null.
 * Backed by the server-side lexicon (CC-CEDICT + HSK 3.0, built by scripts/build-lexicon.ts).
 */
import { NextResponse } from "next/server";
import { checkRate } from "@/server/http/route";
import { defineWord } from "@/server/lexicon";

export async function GET(req: Request) {
  const limited = checkRate(req, "define", 240);
  if (limited) return limited;
  const w = (new URL(req.url).searchParams.get("w") ?? "").trim().slice(0, 16);
  if (!w) return NextResponse.json(null);
  return NextResponse.json(await defineWord(w), { headers: { "Cache-Control": "public, max-age=86400" } });
}
