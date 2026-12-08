/**
 * Rough per-unit prices used by the cost guard. These are estimates for budgeting,
 * not billing: the guard only needs to be in the right ballpark to stop runaway
 * spend. Update when provider pricing changes (see docs/API_NOTES.md).
 */
export type PriceUnit = { inputPerMTok?: number; outputPerMTok?: number; perMinute?: number; perMChars?: number; perHour?: number };

export const PRICES: Record<string, PriceUnit> = {
  // Anthropic, USD per million tokens
  "claude-sonnet-5-5": { inputPerMTok: 2, outputPerMTok: 10 },
  "claude-haiku-5-5": { inputPerMTok: 0.1, outputPerMTok: 0.5 },
  // OpenAI Realtime, approximate blended USD per minute of conversation
  // (audio-token pricing: mini $10/$20, full $32/$64 per 1M audio tokens ≈ these per-minute figures)
  "gpt-realtime-2.1-mini": { perMinute: 0.05 },
  "gpt-realtime-2.1": { perMinute: 0.16 },
  // Azure Speech
  "azure-tts-neural": { perMChars: 15 },
  "azure-stt-pron": { perHour: 1.3 },
};

export type Units = { input?: number; output?: number; minutes?: number; chars?: number; seconds?: number };

/**
 * Price for a model missing from the table (e.g. a model swapped in via env).
 * Deliberately pessimistic (security audit L6): an unknown model used to cost $0,
 * which would let it bypass the budget guard entirely.
 */
const UNKNOWN_MODEL: PriceUnit = { inputPerMTok: 5, outputPerMTok: 25, perMinute: 0.2, perMChars: 22, perHour: 1.5 };

export function estimateCost(model: string, units: Units): number {
  const p = PRICES[model] ?? (model === "mock" ? undefined : UNKNOWN_MODEL);
  if (!p) return 0;
  let usd = 0;
  if (p.inputPerMTok && units.input) usd += (units.input / 1e6) * p.inputPerMTok;
  if (p.outputPerMTok && units.output) usd += (units.output / 1e6) * p.outputPerMTok;
  if (p.perMinute && units.minutes) usd += units.minutes * p.perMinute;
  if (p.perMChars && units.chars) usd += (units.chars / 1e6) * p.perMChars;
  if (p.perHour && units.seconds) usd += (units.seconds / 3600) * p.perHour;
  return Math.round(usd * 1e6) / 1e6;
}
