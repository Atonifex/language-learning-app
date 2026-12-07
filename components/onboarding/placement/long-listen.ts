/**
 * Up to a minute of continuous browser speech recognition (zh-CN). Chrome's
 * recognizer ends an utterance at the first pause, so this restarts the shared
 * listenOnce wrapper (lib/realtime/speech-recognition) until time is up or he taps
 * Stop, and stitches the pieces together. Returns null when the browser has no
 * recognizer; the caller then shows only the typed fallback.
 */
import { listenOnce, speechRecognitionSupported, type ListenHandle } from "@/lib/realtime/speech-recognition";

export type LongListen = { stop: () => void; result: Promise<string> };

export function listenFor(ms: number, onText: (text: string) => void): LongListen | null {
  if (!speechRecognitionSupported()) return null;
  let stopped = false;
  let current: ListenHandle | null = null;
  const started = Date.now();
  const join = (a: string, b: string) => (!a ? b : !b ? a : /[。！？，,.!?]$/u.test(a) ? a + b : `${a}，${b}`);

  const result = (async () => {
    let text = "";
    let emptyStreak = 0;
    while (!stopped && Date.now() - started < ms) {
      const t0 = Date.now();
      current = listenOnce({ lang: "zh", maxMs: Math.max(1000, ms - (Date.now() - started)), onInterim: (part) => onText(join(text, part)) });
      if (!current) break;
      const piece = (await current.result).trim();
      text = join(text, piece);
      onText(text);
      // A recognizer that ends instantly with nothing (permission denied, no mic) would
      // spin this loop; three quick empty rounds in a row means give up.
      emptyStreak = !piece && Date.now() - t0 < 1500 ? emptyStreak + 1 : 0;
      if (emptyStreak >= 3) break;
    }
    return text;
  })();

  return { stop: () => { stopped = true; current?.stop(); }, result };
}
