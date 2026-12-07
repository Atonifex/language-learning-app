/**
 * Feedback sounds synthesised with the Web Audio API: no asset files to download or
 * cache, instant playback, and they work offline. Short (< 300 ms) so they never
 * overlap the Mandarin audio that follows.
 *
 * Musical choices (Ivan is a musician): correct = rising major third, combo = a major
 * arpeggio that climbs a step each milestone, wrong = a soft low two-note fall (not a
 * buzzer: errors are information, not punishment), chest = a sparkly arpeggio.
 */

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(m: boolean) {
  muted = m;
}

function audio(): AudioContext | null {
  if (typeof window === "undefined" || muted) return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.12) {
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  // Fast attack, exponential decay: a "pluck" that sounds clean on phone speakers.
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

const C5 = 523.25;
const semis = (n: number) => C5 * Math.pow(2, n / 12);

export function playCorrect(combo = 0) {
  // Climb a semitone per 5-combo step (capped) so streaks literally sound higher.
  const lift = Math.min(7, Math.floor(combo / 5));
  tone(semis(lift), 0, 0.12, "triangle");
  tone(semis(lift + 4), 0.07, 0.18, "triangle");
}

export function playWrong() {
  tone(semis(-8), 0, 0.14, "sine", 0.1);
  tone(semis(-12), 0.1, 0.2, "sine", 0.1);
}

export function playCombo(combo: number) {
  const base = Math.min(5, Math.floor(combo / 10));
  [0, 4, 7, 12].forEach((n, i) => tone(semis(base + n), i * 0.06, 0.16, "triangle", 0.1));
}

export function playChest() {
  [0, 7, 12, 16, 19, 24].forEach((n, i) => tone(semis(n), i * 0.05, 0.22, "sine", 0.09));
}

export function playSwipe() {
  tone(semis(-5), 0, 0.06, "sine", 0.05);
}
