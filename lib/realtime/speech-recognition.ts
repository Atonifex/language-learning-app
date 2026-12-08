/**
 * Thin wrapper over the browser's Web Speech API (SpeechRecognition), used for the
 * mock live scenes, Free Talk by voice and the speaking games when OpenAI Realtime
 * isn't available. Chrome on Android supports zh-CN recognition (it streams audio to
 * Google), which is good enough for a transcript the feedback engine can grade.
 *
 * Typed-in text is always the fallback: every caller shows a text box as well.
 */

type RecognitionResultEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function ctor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionSupported(): boolean {
  return ctor() !== null;
}

export type ListenHandle = { stop: () => void; abort: () => void; result: Promise<string> };

/**
 * Listen for one utterance. Resolves with the final transcript ("" on silence or
 * error). `onInterim` streams partial text so the UI can show it while he speaks.
 */
export function listenOnce(o: { lang?: "zh" | "es"; onInterim?: (text: string) => void; maxMs?: number } = {}): ListenHandle | null {
  const C = ctor();
  if (!C) return null;
  const rec = new C();
  rec.lang = o.lang === "es" ? "es-ES" : "zh-CN";
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = "";
  let interim = "";
  let settle: (s: string) => void = () => undefined;
  const result = new Promise<string>((resolve) => { settle = resolve; });
  rec.onresult = (e) => {
    interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]!;
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    o.onInterim?.(finalText + interim);
  };
  rec.onerror = () => settle((finalText || interim).trim());
  rec.onend = () => settle((finalText || interim).trim());
  const timer = setTimeout(() => rec.stop(), o.maxMs ?? 30_000);
  void result.finally(() => clearTimeout(timer));
  try { rec.start(); } catch { settle(""); }
  return { stop: () => rec.stop(), abort: () => { rec.abort(); settle(""); }, result };
}
