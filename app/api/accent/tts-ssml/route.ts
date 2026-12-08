/**
 * GET /api/accent/tts-ssml?ref=<allowlisted id>&voice=&rate=  → audio/mpeg
 *
 * Accent Lab clips that need an exact pronunciation (neutral-tone pairs, family-accent
 * respellings, natural fast-speech forms). The client sends only an item id; the SSML
 * (<phoneme alphabet="sapi">) is built here from our own content by lib/accent/ssml.ts,
 * so raw client SSML never reaches Azure. Mock mode answers 204 like /api/tts, and the
 * client falls back to the browser voice reading a respelling.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRate, errorResponse } from "@/server/http/route";
import { synthesize, VOICES } from "@/server/speech/azure";
import { resolveSsmlRef } from "@/lib/accent/ssml";

const ALLOWED_VOICES: readonly string[] = [...VOICES.male, ...VOICES.female];

const Query = z.object({
  ref: z.string().min(3).max(80).regex(/^[a-z]+:[a-z0-9-]+(:\d{1,3}:(main|contrast))?$/),
  voice: z.string().refine((v) => ALLOWED_VOICES.includes(v)).default("zh-CN-YunxiNeural"),
  rate: z.coerce.number().min(0.5).max(1.5).default(1),
});

export async function GET(req: Request) {
  const limited = checkRate(req, "accent-tts-ssml", 60);
  if (limited) return limited;
  const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  const clip = resolveSsmlRef(q.data.ref);
  if (!clip) return NextResponse.json({ error: "unknown_ref" }, { status: 404 });
  try {
    // Fast-speech clips carry their own (faster) rate; otherwise honour the request.
    const out = await synthesize({ text: clip.text, voice: q.data.voice, rate: clip.rate ?? q.data.rate, ssmlInner: clip.ssmlInner });
    if (!out) return new Response(null, { status: 204, headers: { "x-primer-tts": "browser" } });
    return new Response(out.audio as unknown as BodyInit, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable", "x-primer-tts-cache": out.cached ? "hit" : "miss" },
    });
  } catch (err) {
    return errorResponse("accent-tts-ssml", err);
  }
}
