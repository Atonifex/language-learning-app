"use client";
/**
 * "Say it or type it" input used by speak beats, scenes, Free Talk and speaking games.
 * The mic uses the browser's speech recognition (zh-CN) and shows the live transcript;
 * typing is always available (quiet places, unsupported browsers, tests).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clsx } from "clsx";
import { Button, haptic } from "@/components/ui/primitives";
import { listenOnce, speechRecognitionSupported, type ListenHandle } from "@/lib/realtime/speech-recognition";

const noop = () => () => undefined;

export function SpeakInput({ onSubmit, placeholder, disabled, lang = "zh", autoFocus, submitLabel = "Send", compact }: {
  onSubmit: (text: string, via: "voice" | "text") => void;
  placeholder?: string;
  disabled?: boolean;
  lang?: "zh" | "es";
  autoFocus?: boolean;
  submitLabel?: string;
  compact?: boolean;
}) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  // Browser-only capability: false during SSR, real value after hydration.
  const voice = useSyncExternalStore(noop, speechRecognitionSupported, () => false);
  const handle = useRef<ListenHandle | null>(null);
  useEffect(() => () => handle.current?.abort(), []);

  const submit = (t: string, via: "voice" | "text") => {
    const v = t.trim();
    if (!v || disabled) return;
    haptic();
    onSubmit(v, via);
    setText("");
  };

  const toggleMic = async () => {
    if (listening) { handle.current?.stop(); return; }
    const h = listenOnce({ lang, onInterim: setText });
    if (!h) return;
    handle.current = h;
    setListening(true);
    haptic();
    const said = await h.result;
    setListening(false);
    handle.current = null;
    if (said) submit(said, "voice");
  };

  return (
    <form className={clsx("flex items-end gap-2", compact ? "" : "mt-2")} onSubmit={(e) => { e.preventDefault(); submit(text, "text"); }}>
      {voice && (
        <button type="button" onClick={() => void toggleMic()} disabled={disabled} aria-pressed={listening} aria-label={listening ? "Stop listening" : "Speak"}
          className={clsx("grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl transition", listening ? "animate-glow bg-bad text-white" : "bg-accent-tint text-accent-ink")}>
          {listening ? "■" : "🎤"}
        </button>
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(text, "text"); } }}
        rows={1}
        lang={lang === "zh" ? "zh-CN" : "es"}
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder={placeholder ?? (lang === "zh" ? "说或者打字…" : "Habla o escribe…")}
        aria-label="Your answer"
        className="zh min-h-12 flex-1 resize-none rounded-2xl border border-line bg-paper px-4 py-3 text-lg text-ink focus:border-accent focus:outline-none"
      />
      <Button type="submit" disabled={disabled || !text.trim()} className="shrink-0">{submitLabel}</Button>
    </form>
  );
}
