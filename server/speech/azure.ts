/**
 * Azure Speech: neural TTS, pronunciation assessment (zh-CN) and short-lived browser
 * tokens. With no AZURE_SPEECH_KEY every function returns a mock result instead, and
 * the client falls back to the browser's own zh-CN voice for audio.
 *
 * Verified limits for zh-CN (API_NOTES §3): no prosody score, no separate tone score.
 * Tone grading therefore comes from our own pitch tracking (lib/audio/pitch.ts) and is
 * merged with Azure's accuracy scores on the client.
 *
 * REST endpoints are used instead of the Speech SDK on the server because they are
 * stateless and fit serverless route handlers. See docs/API_NOTES.md for the verified
 * request shapes.
 */
import "server-only";
import { createHash } from "node:crypto";
import { PronunciationResult, type SyllableScore } from "@/lib/schemas";
import { syllables } from "@/lib/zh/text";
import { env } from "../env";
import { assertBudget, recordCall } from "../ai/budget";
import { getAdminClient } from "../db/supabase";
import { pronunciationTip } from "./tips";

export const VOICES = {
  male: ["zh-CN-YunxiNeural", "zh-CN-YunjianNeural", "zh-CN-YunyangNeural", "zh-CN-YunyeNeural", "zh-CN-YunzeNeural"],
  female: ["zh-CN-XiaoxiaoNeural", "zh-CN-XiaoyiNeural", "zh-CN-XiaochenNeural", "zh-CN-XiaohanNeural", "zh-CN-XiaoruiNeural"],
  es: ["es-ES-AlvaroNeural", "es-ES-ElviraNeural"],
} as const;

export function speechIsLive(): boolean {
  return Boolean(env.azureKey);
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}

export type TtsRequest = {
  text: string;
  voice: string;
  rate?: number; // 0.5 .. 1.5
  style?: string;
  /** Raw SSML body to use instead of `text` (already escaped), e.g. with <phoneme> tags for family-accent clips. */
  ssmlInner?: string;
};

export function ttsCacheKey(r: TtsRequest): string {
  return createHash("sha256").update(JSON.stringify([r.text, r.voice, r.rate ?? 1, r.style ?? "", r.ssmlInner ?? ""])).digest("hex").slice(0, 32);
}

export function buildSsml(r: TtsRequest): string {
  const lang = r.voice.slice(0, 5);
  const ratePct = `${Math.round(((r.rate ?? 1) - 1) * 100)}%`;
  let inner = r.ssmlInner ?? escapeXml(r.text);
  inner = `<prosody rate="${ratePct}">${inner}</prosody>`;
  if (r.style) inner = `<mstts:express-as style="${escapeXml(r.style)}">${inner}</mstts:express-as>`;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${lang}"><voice name="${escapeXml(r.voice)}">${inner}</voice></speak>`;
}

/**
 * Returns MP3 bytes, or null in mock mode. Clips are cached in Supabase Storage
 * under tts/<hash>.mp3 so each sentence is paid for once.
 */
export async function synthesize(r: TtsRequest): Promise<{ audio: Uint8Array; cached: boolean } | null> {
  if (!env.azureKey) return null;
  const key = ttsCacheKey(r);
  const admin = getAdminClient();
  if (admin) {
    const { data } = await admin.storage.from("audio").download(`tts/${key}.mp3`);
    if (data) return { audio: new Uint8Array(await data.arrayBuffer()), cached: true };
  }
  await assertBudget();
  const started = Date.now();
  const res = await fetch(`https://${env.azureRegion}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": env.azureKey,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
      "User-Agent": "primer",
    },
    body: buildSsml(r),
  });
  const chars = (r.ssmlInner ?? r.text).length;
  await recordCall({ route: "speech.tts", provider: "azure", model: "azure-tts-neural", inputUnits: chars, outputUnits: 0, units: { chars }, latencyMs: Date.now() - started, ok: res.ok });
  if (!res.ok) throw new Error(`Azure TTS failed (${res.status})`);
  const audio = new Uint8Array(await res.arrayBuffer());
  if (admin) void admin.storage.from("audio").upload(`tts/${key}.mp3`, audio, { contentType: "audio/mpeg", upsert: true }).then(() => undefined, () => undefined);
  return { audio, cached: false };
}

/** Short-lived (10 minute) token so the browser Speech SDK never sees the key. */
export async function issueToken(): Promise<{ token: string; region: string } | null> {
  if (!env.azureKey) return null;
  const res = await fetch(`https://${env.azureRegion}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": env.azureKey, "Content-Length": "0" },
  });
  if (!res.ok) throw new Error(`Azure token failed (${res.status})`);
  return { token: await res.text(), region: env.azureRegion };
}

type AzureWord = {
  Word: string;
  Offset?: number;
  Duration?: number;
  PronunciationAssessment?: { AccuracyScore?: number; ErrorType?: string };
  Syllables?: { Syllable: string; PronunciationAssessment?: { AccuracyScore?: number } }[];
  Phonemes?: { Phoneme: string; PronunciationAssessment?: { AccuracyScore?: number } }[];
};

/**
 * Pronunciation assessment on a 16 kHz mono WAV clip against a reference sentence.
 * Uses the REST short-audio endpoint (≤ 60 s), which is plenty for cards and drills.
 */
export async function assessPronunciation(wav: Uint8Array, referenceText: string, lang = "zh-CN"): Promise<PronunciationResult & { mock: boolean }> {
  if (!env.azureKey) return { ...mockAssessment(referenceText, wav.byteLength), mock: true };
  await assertBudget();
  const config = {
    ReferenceText: referenceText,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
  };
  const started = Date.now();
  const res = await fetch(
    `https://${env.azureRegion}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${lang}&format=detailed`,
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": env.azureKey,
        "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000",
        "Pronunciation-Assessment": Buffer.from(JSON.stringify(config)).toString("base64"),
        Accept: "application/json",
      },
      body: wav as unknown as BodyInit,
    },
  );
  const seconds = Math.max(1, (wav.byteLength - 44) / 32000);
  await recordCall({ route: "speech.pron", provider: "azure", model: "azure-stt-pron", inputUnits: seconds, outputUnits: 0, units: { seconds }, latencyMs: Date.now() - started, ok: res.ok });
  if (!res.ok) throw new Error(`Azure assessment failed (${res.status})`);
  const json = (await res.json()) as {
    RecognitionStatus: string;
    DisplayText?: string;
    NBest?: { Display?: string; PronunciationAssessment?: Record<string, number>; AccuracyScore?: number; FluencyScore?: number; CompletenessScore?: number; PronScore?: number; ProsodyScore?: number; Words?: AzureWord[] }[];
  };
  const best = json.NBest?.[0];
  const pa = best?.PronunciationAssessment ?? {};
  const score = (k: string) => Number(pa[k] ?? (best as Record<string, unknown> | undefined)?.[k] ?? 0);
  const refSyl = syllables(referenceText);
  // zh-CN returns one "word" per segmented word; spread word scores over its characters
  // and use per-syllable scores when present.
  const perChar: { acc: number; err: string; off?: number; dur?: number }[] = [];
  for (const w of best?.Words ?? []) {
    const chars = [...w.Word];
    chars.forEach((_c, i) => {
      const s = w.Syllables?.[i]?.PronunciationAssessment?.AccuracyScore;
      perChar.push({
        acc: s ?? w.PronunciationAssessment?.AccuracyScore ?? 0,
        err: w.PronunciationAssessment?.ErrorType ?? "None",
        off: w.Offset !== undefined ? w.Offset / 10_000 + (i * (w.Duration ?? 0)) / 10_000 / chars.length : undefined,
        dur: w.Duration !== undefined ? w.Duration / 10_000 / chars.length : undefined,
      });
    });
  }
  const syl: SyllableScore[] = refSyl.map((s, i) => ({
    char: s.char,
    pinyin: s.pinyin,
    expectedTone: s.tone,
    accuracy: perChar[i]?.acc ?? 0,
    errorType: (["None", "Mispronunciation", "Omission", "Insertion", "UnexpectedBreak", "MissingBreak", "Monotone"].includes(perChar[i]?.err ?? "") ? perChar[i]!.err : "None") as SyllableScore["errorType"],
    offsetMs: perChar[i]?.off,
    durationMs: perChar[i]?.dur,
  }));
  const result = {
    referenceText,
    recognizedText: best?.Display ?? json.DisplayText ?? "",
    accuracy: score("AccuracyScore"),
    fluency: score("FluencyScore"),
    completeness: score("CompletenessScore"),
    prosody: pa.ProsodyScore !== undefined ? Number(pa.ProsodyScore) : undefined,
    overall: score("PronScore"),
    syllables: syl,
    tip: pronunciationTip(syl),
    items: [],
  };
  return { ...PronunciationResult.parse(result), mock: false };
}

/**
 * Deterministic mock: scores depend on the reference text and clip length, with a
 * realistic dip on half-third and neutral tones so every UI state gets exercised.
 */
export function mockAssessment(referenceText: string, bytes: number): PronunciationResult {
  const syl = syllables(referenceText);
  const seed = createHash("md5").update(referenceText + bytes).digest();
  const scores: SyllableScore[] = syl.map((s, i) => {
    const base = 78 + (seed[i % seed.length]! % 20);
    const next = syl[i + 1];
    const dip = (s.tone === 3 && next && next.tone !== 3) || s.tone === 0 ? 18 : 0;
    const acc = Math.max(35, Math.min(100, base - dip));
    return { char: s.char, pinyin: s.pinyin, expectedTone: s.tone, accuracy: acc, errorType: acc < 60 ? "Mispronunciation" : "None", offsetMs: i * 280, durationMs: 250 };
  });
  const avg = scores.length ? scores.reduce((a, b) => a + b.accuracy, 0) / scores.length : 0;
  return PronunciationResult.parse({
    referenceText,
    recognizedText: referenceText,
    accuracy: Math.round(avg),
    fluency: 70 + (seed[0]! % 25),
    completeness: 100,
    prosody: 65 + (seed[1]! % 25),
    overall: Math.round(avg * 0.9),
    syllables: scores,
    tip: pronunciationTip(scores),
    items: [],
  });
}
