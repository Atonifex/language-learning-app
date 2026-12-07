/**
 * GET /api/tts?text=&voice=&rate=&style=  → audio/mpeg (Azure neural voice).
 * In mock mode answers 204 with `x-primer-tts: browser`, and the client speaks with
 * the browser's own zh-CN voice. Responses are immutable (content-addressed by the
 * query), so the service worker and browser cache them forever.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRate, errorResponse } from "@/server/http/route";
import { synthesize } from "@/server/speech/azure";

const Query = z.object({
  text: z.string().min(1).max(400),
  voice: z.string().regex(/^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/).default("zh-CN-YunxiNeural"),
  rate: z.coerce.number().min(0.5).max(1.5).default(1),
  style: z.string().max(40).optional(),
});

export async function GET(req: Request) {
  const limited = checkRate(req, "tts", 120);
  if (limited) return limited;
  const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  try {
    const out = await synthesize(q.data);
    if (!out) return new Response(null, { status: 204, headers: { "x-primer-tts": "browser" } });
    return new Response(out.audio as unknown as BodyInit, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable", "x-primer-tts-cache": out.cached ? "hit" : "miss" },
    });
  } catch (err) {
    return errorResponse("tts", err);
  }
}
