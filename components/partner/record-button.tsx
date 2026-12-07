"use client";
/**
 * One-button recorder: tap to record, tap to stop, then listen back and keep or
 * redo. Uses lib/audio/recorder (16 kHz WAV), capped at `maxMs` so a forgotten
 * recording can't run forever.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { micSupported, startRecording, type RecorderHandle } from "@/lib/audio/recorder";
import { Button, haptic } from "@/components/ui/primitives";

const noopSubscribe = () => () => {};

export function RecordButton({ onKeep, maxMs = 30_000, keepLabel = "Save", busy }: { onKeep: (wav: Blob) => Promise<void> | void; maxMs?: number; keepLabel?: string; busy?: boolean }) {
  const [state, setState] = useState<"idle" | "recording" | "review">("idle");
  const [wav, setWav] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const handle = useRef<RecorderHandle | null>(null);
  // Read mic support without a hydration mismatch: the server snapshot assumes yes.
  const supported = useSyncExternalStore(noopSubscribe, micSupported, () => true);

  useEffect(() => () => { handle.current?.cancel(); if (url) URL.revokeObjectURL(url); }, [url]);

  const finish = (blob: Blob) => {
    setWav(blob);
    setUrl(URL.createObjectURL(blob));
    setState("review");
  };

  if (!supported) return <p className="text-sm text-ink">This browser can&apos;t record audio. Try Chrome on your phone.</p>;

  return (
    <div className="space-y-2">
      {state === "idle" && (
        <Button className="w-full" onClick={async () => {
          setErr(null);
          try {
            haptic();
            handle.current = await startRecording({ maxMs, onAutoStop: (r) => finish(r.wav16k) });
            setState("recording");
          } catch {
            setErr("Microphone permission is needed to record.");
          }
        }}>● Record</Button>
      )}
      {state === "recording" && (
        <Button variant="bad" className="w-full" onClick={async () => { if (handle.current) finish((await handle.current.stop()).wav16k); }}>■ Stop</Button>
      )}
      {state === "review" && url && (
        <div className="space-y-2">
          <audio controls src={url} className="w-full" />
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => { setState("idle"); setWav(null); }}>Redo</Button>
            <Button variant="good" className="flex-1" disabled={busy} onClick={async () => { if (wav) { await onKeep(wav); setState("idle"); setWav(null); } }}>{busy ? "Saving…" : keepLabel}</Button>
          </div>
        </div>
      )}
      {err && <p className="text-sm text-bad">{err}</p>}
    </div>
  );
}
