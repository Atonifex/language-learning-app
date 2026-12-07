/**
 * GET /api/story/accent-audio?zh=牛奶&heard=liu lai[&voice=…] → MP3 of a family-accent
 * clip (Accent Listening game). The heard syllables get the tones of the intended
 * words and are spoken through an Azure SSML <phoneme alphabet="sapi"> tag, e.g.
 * 牛奶 as "liu 2 lai 3" (n/l merger), 生姜 as "shen 1 jiang 1" (-eng → -en).
 *
 * The SSML is built here from validated parts (Han text + ascii pinyin), never taken
 * from the client. Mock mode (no Azure key) answers 204 and the game shows the text
 * with a note instead.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRate, errorResponse } from "@/server/http/route";
import { synthesize } from "@/server/speech/azure";
import { accentPhonemes } from "@/lib/story/accent";

const Query = z.object({
  zh: z.string().min(1).max(24).regex(/^[\p{Script=Han}，、 ]+$/u),
  heard: z.string().min(1).max(80).regex(/^[a-zü ]+$/),
  voice: z.string().regex(/^zh-CN-[A-Za-z]+Neural$/).default("zh-CN-XiaoruiNeural"),
  rate: z.coerce.number().min(0.5).max(1.5).default(0.9),
});

export async function GET(req: Request) {
  const limited = checkRate(req, "story.accent_audio", 60);
  if (limited) return limited;
  const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  const ph = accentPhonemes(q.data.zh, q.data.heard);
  if (!ph) return NextResponse.json({ error: "syllable_mismatch" }, { status: 422 });
  try {
    const out = await synthesize({ text: q.data.zh, voice: q.data.voice, rate: q.data.rate, ssmlInner: ph.ssmlInner });
    if (!out) return new Response(null, { status: 204, headers: { "x-primer-tts": "mock", "x-primer-phonemes": encodeURIComponent(ph.sapi) } });
    return new Response(out.audio as unknown as BodyInit, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch (err) {
    return errorResponse("story.accent_audio", err);
  }
}
