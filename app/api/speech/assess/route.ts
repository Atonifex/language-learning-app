/**
 * POST /api/speech/assess?ref=<reference text>&lang=zh-CN  (body: 16 kHz WAV)
 * Returns a PronunciationResult with per-character scores and one specific tip.
 * Mock mode returns deterministic scores flagged `mock: true`.
 */
import { NextResponse } from "next/server";
import { checkRate, errorResponse, readBodyLimited } from "@/server/http/route";
import { assessPronunciation } from "@/server/speech/azure";

const MAX_BYTES = 16000 * 2 * 30 + 44; // 30 s of 16 kHz mono 16-bit

export async function POST(req: Request) {
  const limited = checkRate(req, "assess", 40);
  if (limited) return limited;
  const url = new URL(req.url);
  const ref = (url.searchParams.get("ref") ?? "").slice(0, 200);
  const lang = url.searchParams.get("lang") === "es-ES" ? "es-ES" : "zh-CN";
  if (!ref) return NextResponse.json({ error: "missing_ref" }, { status: 400 });
  // Stops reading past the cap instead of buffering an arbitrarily large upload.
  const buf = await readBodyLimited(req, MAX_BYTES);
  if (!buf) return NextResponse.json({ error: "too_large" }, { status: 413 });
  if (buf.byteLength < 44) return NextResponse.json({ error: "bad_audio" }, { status: 400 });
  try {
    return NextResponse.json(await assessPronunciation(buf, ref, lang));
  } catch (err) {
    return errorResponse("assess", err);
  }
}
