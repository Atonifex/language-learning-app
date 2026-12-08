/**
 * Play target-language audio. Order of preference:
 *  1. IndexedDB cache (works offline, instant),
 *  2. /api/tts (Azure neural voice, cached server-side and by the service worker),
 *  3. the browser's own speechSynthesis voice (mock mode or when offline and uncached).
 * One shared <audio> element means a new clip always stops the previous one.
 */
import { db } from "@/lib/local/db";
import { noteSignIn } from "@/lib/client/api";

export type SpeakOptions = { voice?: string; rate?: number; style?: string; lang?: "zh" | "es"; ssmlInner?: string };

let current: HTMLAudioElement | null = null;

export function ttsUrl(text: string, o: SpeakOptions = {}): string {
  const p = new URLSearchParams({ text, voice: o.voice ?? defaultVoice(o.lang), rate: String(o.rate ?? 1) });
  if (o.style) p.set("style", o.style);
  return `/api/tts?${p.toString()}`;
}

function defaultVoice(lang: "zh" | "es" = "zh") {
  return lang === "es" ? "es-ES-AlvaroNeural" : "zh-CN-YunxiNeural";
}

export function stopAudio() {
  current?.pause();
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

async function playBlob(blob: Blob): Promise<void> {
  stopAudio();
  const url = URL.createObjectURL(blob);
  current ??= new Audio();
  current.src = url;
  await new Promise<void>((resolve) => {
    current!.onended = () => { URL.revokeObjectURL(url); resolve(); };
    current!.onerror = () => resolve();
    current!.play().catch(() => resolve());
  });
}

/**
 * Play a remote audio URL (e.g. the partner's signed recording) on the shared player,
 * so it stops whatever else is talking. Resolves false if it couldn't play, letting the
 * caller fall back to TTS.
 */
export async function playUrl(src: string): Promise<boolean> {
  stopAudio();
  current ??= new Audio();
  current.src = src;
  return new Promise<boolean>((resolve) => {
    current!.onended = () => resolve(true);
    current!.onerror = () => resolve(false);
    current!.play().catch(() => resolve(false));
  });
}

function browserSpeak(text: string, o: SpeakOptions): Promise<void> {
  if (typeof speechSynthesis === "undefined") return Promise.resolve();
  stopAudio();
  const lang = o.lang === "es" ? "es-ES" : "zh-CN";
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = o.rate ?? 1;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").startsWith(lang.slice(0, 2)));
  // Prefer a male-sounding voice when the name hints at it (spec: male model voice default).
  u.voice = voices.find((v) => /male|yun|kang/i.test(v.name) && !/female/i.test(v.name)) ?? voices[0] ?? null;
  return new Promise((resolve) => { u.onend = () => resolve(); u.onerror = () => resolve(); speechSynthesis.speak(u); });
}

/** Speak text. Resolves when playback ends. Never throws: audio is a nice-to-have. */
export async function speak(text: string, o: SpeakOptions = {}): Promise<void> {
  if (!text.trim()) return;
  const url = ttsUrl(text, o);
  try {
    const cached = await db().audio.get(url);
    if (cached) return playBlob(cached.blob);
    const res = await fetch(url);
    void noteSignIn(res); // owner gate after deploy: show the sign-in banner
    if (res.status === 200 && (res.headers.get("content-type") ?? "").startsWith("audio/")) {
      const blob = await res.blob();
      void db().audio.put({ key: url, blob, mime: blob.type, createdAt: new Date().toISOString() });
      return playBlob(blob);
    }
  } catch {
    // offline or server error: fall through to the browser voice
  }
  return browserSpeak(text, o);
}

/** Warm the cache for upcoming items (due cards, the next chapter) so they play offline. */
export async function prefetchAudio(texts: string[], o: SpeakOptions = {}): Promise<void> {
  for (const t of texts) {
    const url = ttsUrl(t, o);
    if (await db().audio.get(url)) continue;
    try {
      const res = await fetch(url);
      if (res.status === 200) {
        const blob = await res.blob();
        await db().audio.put({ key: url, blob, mime: blob.type, createdAt: new Date().toISOString() });
      }
    } catch { return; }
  }
}
