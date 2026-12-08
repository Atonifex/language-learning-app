/**
 * Tiny answer sounds for micro feedback (spec 6.6 layer 1: "sound and haptic").
 * Synthesised with WebAudio instead of audio files: zero bytes to download or cache,
 * instant on first tap, and works offline. A rising two-note chime for right, a soft
 * low double tone for wrong (never a harsh buzzer: wrong answers are normal).
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(ac: AudioContext, freq: number, start: number, dur: number, gain = 0.08) {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, ac.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, ac.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + start + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(ac.currentTime + start);
  osc.stop(ac.currentTime + start + dur + 0.02);
}

export function playAnswerSound(kind: "good" | "bad"): void {
  const ac = audio();
  if (!ac) return;
  if (kind === "good") {
    tone(ac, 660, 0, 0.12);
    tone(ac, 990, 0.09, 0.18);
  } else {
    tone(ac, 220, 0, 0.14, 0.06);
    tone(ac, 196, 0.12, 0.2, 0.06);
  }
}
