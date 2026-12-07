/**
 * Browser speech-to-text for typing-free answers (Chrome on Android supports zh-CN
 * through the Web Speech API). Used by the News Desk discussion and Life Hooks.
 * When the browser has no recognizer, `supported` is false and the UI shows only the
 * text box. Audio never leaves the phone through our servers here; Chrome's own
 * recognizer handles it.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

type RecognitionResultEvent = { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function getCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

export function useDictation(lang = "zh-CN") {
  // Feature detection as an external store: server snapshot is "no", client reads window.
  const supported = useSyncExternalStore(noopSubscribe, () => getCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => () => rec.current?.abort(), []);

  /** Start listening; `onText` gets the running transcript (interim + final). */
  const start = useCallback((onText: (text: string, final: boolean) => void) => {
    const Ctor = getCtor();
    if (!Ctor) return;
    rec.current?.abort();
    const r = new Ctor();
    r.lang = lang;
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal) finalText += res[0]!.transcript;
        else interim += res[0]!.transcript;
      }
      onText(finalText + interim, interim === "");
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? "Microphone permission is off. You can type instead." : "Didn't catch that. Try again or type.");
    r.onend = () => setListening(false);
    setError(null);
    setListening(true);
    rec.current = r;
    r.start();
  }, [lang]);

  const stop = useCallback(() => rec.current?.stop(), []);
  return { supported, listening, error, start, stop };
}
