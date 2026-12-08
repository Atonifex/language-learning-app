/**
 * Tiny Web Audio blips for game feedback (no audio files to download or cache).
 * Right answers get a rising two-note chime, wrong ones a soft low buzz, streaks a
 * little arpeggio that climbs with the streak. Paired with haptic() so feedback is
 * felt as well as heard. Fails silently where audio isn't allowed yet.
 */
let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.08) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, c.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.02);
}

export function blip(kind: "good" | "bad" | "tap" | "streak" | "win", streak = 0) {
  try {
    if (kind === "good") { tone(660, 0, 0.12); tone(990, 0.08, 0.16); }
    if (kind === "bad") tone(180, 0, 0.22, "triangle", 0.06);
    if (kind === "tap") tone(520, 0, 0.05, "sine", 0.04);
    if (kind === "streak") [523, 659, 784, 1047].slice(0, Math.min(4, 1 + streak)).forEach((f, i) => tone(f, i * 0.07, 0.12));
    if (kind === "win") [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.09, 0.2));
  } catch {
    // audio is a bonus; never break a game over it
  }
}
