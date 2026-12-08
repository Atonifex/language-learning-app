/**
 * Microphone recorder that produces both:
 *  - raw Float32 samples at the device rate (for the pitch tuner), and
 *  - a 16 kHz mono 16-bit WAV (what Azure pronunciation assessment expects).
 * It uses an AudioWorklet loaded from an inline Blob so there is no extra file to
 * serve or cache, and no deprecated ScriptProcessorNode.
 *
 * Testing: Playwright runs Chrome with --use-fake-device-for-media-stream and a WAV
 * file, so this exact code path is exercised end to end.
 */
import { encodeWav, resample } from "./wav";

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("primer-tap", Tap);
`;

export type Recording = {
  samples: Float32Array; // device-rate mono
  sampleRate: number;
  wav16k: Blob;
  durationMs: number;
};

export type RecorderHandle = {
  stop: () => Promise<Recording>;
  cancel: () => void;
  /** Live level 0..1 for a mic meter. */
  level: () => number;
  /** Latest chunk for live pitch display. */
  latest: () => Float32Array | null;
};

export async function startRecording(opts: { maxMs?: number; onAutoStop?: (r: Recording) => void } = {}): Promise<RecorderHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "primer-tap");
  const chunks: Float32Array[] = [];
  let lastLevel = 0;
  let last: Float32Array | null = null;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    chunks.push(e.data);
    last = e.data;
    let sum = 0;
    for (let i = 0; i < e.data.length; i++) sum += e.data[i]! * e.data[i]!;
    lastLevel = Math.min(1, Math.sqrt(sum / e.data.length) * 6);
  };
  src.connect(node);
  const started = performance.now();
  let stopped = false;

  const cleanup = () => {
    stopped = true;
    src.disconnect();
    node.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };

  const stop = async (): Promise<Recording> => {
    if (!stopped) cleanup();
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const samples = new Float32Array(total);
    let off = 0;
    for (const c of chunks) { samples.set(c, off); off += c.length; }
    const sr = ctx.sampleRate;
    const wav16k = encodeWav(resample(samples, sr, 16000), 16000);
    return { samples, sampleRate: sr, wav16k, durationMs: performance.now() - started };
  };

  if (opts.maxMs) {
    setTimeout(async () => { if (!stopped) opts.onAutoStop?.(await stop()); }, opts.maxMs);
  }

  return { stop, cancel: cleanup, level: () => lastLevel, latest: () => last };
}

export function micSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== "undefined";
}
