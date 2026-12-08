/**
 * Browser-side audio for the Accent Lab:
 *  - model clips (plain TTS or allowlisted SSML), cached in IndexedDB like speak(),
 *  - decoding a model clip with Web Audio so its real pitch contour can be drawn
 *    under Ivan's (falls back to the tone template in mock/browser-voice mode),
 *  - playing his own recording back (normal or slow), for A/B comparison.
 */
import { db } from "@/lib/local/db";
import { speak, stopAudio, ttsUrl } from "@/lib/audio/speak";
import { analyzeModel, type ModelCurves } from "./model-contour";
import type { ExpectedSyllable } from "./tones";

export type ModelAudioOpts = { voice: string; rate?: number; ssmlRef?: string };

export function ssmlUrl(ref: string, o: { voice: string; rate?: number }): string {
  const p = new URLSearchParams({ ref, voice: o.voice, rate: String(o.rate ?? 1) });
  return `/api/accent/tts-ssml?${p.toString()}`;
}

function clipUrl(text: string, o: ModelAudioOpts): string {
  return o.ssmlRef ? ssmlUrl(o.ssmlRef, o) : ttsUrl(text, { voice: o.voice, rate: o.rate });
}

/** Fetch (or read from cache) the model clip. null = no neural audio (mock/offline). */
export async function fetchModelBlob(text: string, o: ModelAudioOpts): Promise<Blob | null> {
  const url = clipUrl(text, o);
  try {
    const cached = await db().audio.get(url);
    if (cached) return cached.blob;
    const res = await fetch(url);
    if (res.status !== 200 || !(res.headers.get("content-type") ?? "").startsWith("audio/")) return null;
    const blob = await res.blob();
    void db().audio.put({ key: url, blob, mime: blob.type, createdAt: new Date().toISOString() });
    return blob;
  } catch {
    return null;
  }
}

let player: HTMLAudioElement | null = null;

/** Play a blob; resolves when it ends. Shares one element so clips never overlap. */
export function playBlob(blob: Blob, rate = 1): Promise<void> {
  stopAudio();
  player?.pause();
  const url = URL.createObjectURL(blob);
  player ??= new Audio();
  player.src = url;
  player.playbackRate = rate;
  // Keep the pitch when slowing down: slow replay is for hearing the shape, not for
  // lowering the voice.
  player.preservesPitch = true;
  const el = player;
  return new Promise((resolve) => {
    el.onended = () => { URL.revokeObjectURL(url); resolve(); };
    el.onerror = () => resolve();
    el.play().catch(() => resolve());
  });
}

export function stopAll() {
  stopAudio();
  player?.pause();
}

/**
 * Play the model. SSML clips fall back to the browser voice reading `fallbackText`
 * (e.g. a respelling for family-accent items) when no neural audio is available.
 */
export async function playModel(text: string, o: ModelAudioOpts & { fallbackText?: string }): Promise<"neural" | "browser"> {
  if (o.ssmlRef) {
    const blob = await fetchModelBlob(text, o);
    if (blob) { await playBlob(blob); return "neural"; }
    await speak(o.fallbackText ?? text, { voice: o.voice, rate: o.rate });
    return "browser";
  }
  await speak(text, { voice: o.voice, rate: o.rate });
  return "neural";
}

/** Decode compressed audio to mono samples with Web Audio. */
export async function decodeToMono(blob: Blob): Promise<{ samples: Float32Array; sampleRate: number } | null> {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
  const ctx = new AudioContext();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const ch0 = buf.getChannelData(0);
    const samples = new Float32Array(ch0.length);
    samples.set(ch0);
    if (buf.numberOfChannels > 1) {
      const ch1 = buf.getChannelData(1);
      for (let i = 0; i < samples.length; i++) samples[i] = (samples[i]! + ch1[i]!) / 2;
    }
    return { samples, sampleRate: buf.sampleRate };
  } catch {
    return null;
  } finally {
    void ctx.close();
  }
}

const modelCache = new Map<string, ModelCurves>();

/**
 * The model's per-syllable curves: from the real TTS clip when we have one, else the
 * idealised tone template (mock mode, browser voice, offline).
 */
export async function modelCurves(text: string, expected: ExpectedSyllable[], o: ModelAudioOpts): Promise<ModelCurves> {
  const key = `${clipUrl(text, o)}|${expected.map((e) => e.surface).join("")}`;
  const hit = modelCache.get(key);
  if (hit) return hit;
  const blob = await fetchModelBlob(text, o);
  const decoded = blob ? await decodeToMono(blob) : null;
  const out = analyzeModel(expected, decoded);
  modelCache.set(key, out);
  return out;
}
