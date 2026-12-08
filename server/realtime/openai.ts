/**
 * Mints short-lived OpenAI Realtime client secrets (GA API, see API_NOTES §1).
 * The browser only ever receives the ephemeral `ek_…` value, never OPENAI_API_KEY.
 * Instructions are built on the server from trusted story data (the client sends ids,
 * not prompts) so the endpoint can't be used as an open proxy.
 */
import "server-only";
import { env } from "../env";
import { assertBudget, recordCall } from "../ai/budget";
import { estimateCost } from "../ai/pricing";
import { signToken } from "../security/keys";
import { randomUUID } from "node:crypto";

export type RealtimeMintArgs = {
  instructions: string;
  voice?: string;
  premium?: boolean;
  speed?: number;
};

export type RealtimeMintResult =
  | { mode: "live"; clientSecret: string; expiresAt: number; model: string; maxSeconds: number; idleSeconds: number; usageTicket: string }
  | { mode: "mock"; maxSeconds: number; idleSeconds: number };

export const SCENE_MAX_SECONDS = 15 * 60; // spec: cap at 15 minutes
export const IDLE_SECONDS = 90; // spec: auto-close after 90 s of silence

export async function mintRealtimeSecret(a: RealtimeMintArgs): Promise<RealtimeMintResult> {
  if (!env.openaiKey) return { mode: "mock", maxSeconds: SCENE_MAX_SECONDS, idleSeconds: IDLE_SECONDS };
  await assertBudget();
  const model = a.premium ? env.realtimePremiumModel : env.realtimeModel;
  const started = Date.now();
  const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      expires_after: { anchor: "created_at", seconds: 60 }, // only limits when the call can START
      session: {
        type: "realtime",
        model,
        instructions: a.instructions,
        output_modalities: ["audio"],
        max_output_tokens: 1024,
        audio: {
          input: {
            format: { type: "audio/pcm", rate: 24000 },
            noise_reduction: { type: "near_field" },
            transcription: { model: "gpt-4o-mini-transcribe", language: "zh" },
            turn_detection: { type: "semantic_vad", eagerness: "low", create_response: true, interrupt_response: true },
          },
          output: { voice: a.voice ?? "cedar", speed: a.speed ?? 0.95 },
        },
      },
    }),
  });
  if (!res.ok) {
    await recordCall({ route: "realtime.mint", provider: "openai", model, inputUnits: 0, outputUnits: 0, estCostUsd: 0, latencyMs: Date.now() - started, ok: false });
    throw new Error(`Realtime mint failed (${res.status})`);
  }
  // Reserve the worst case (a full capped session) NOW, on the server (security audit
  // H1/H2). The hang-up report refunds the unused part, but only with this signed
  // ticket, only once, and never for more time than has passed since the mint. A
  // session whose report never arrives stays charged at the cap: we fail expensive,
  // not open.
  const reservedUsd = estimateCost(model, { minutes: SCENE_MAX_SECONDS / 60 });
  await recordCall({ route: "realtime.reserve", provider: "openai", model, inputUnits: 0, outputUnits: 0, estCostUsd: reservedUsd, latencyMs: Date.now() - started, ok: true });
  const json = (await res.json()) as { value: string; expires_at: number };
  const usageTicket = signToken("realtime-usage", { id: randomUUID(), model, mintedAt: Date.now(), reservedUsd, maxSeconds: SCENE_MAX_SECONDS } satisfies UsageTicket);
  return { mode: "live", clientSecret: json.value, expiresAt: json.expires_at, model, maxSeconds: SCENE_MAX_SECONDS, idleSeconds: IDLE_SECONDS, usageTicket };
}

/** Contents of the signed usage ticket handed out at mint. */
export type UsageTicket = { id: string; model: string; mintedAt: number; reservedUsd: number; maxSeconds: number };

/**
 * Seconds that may be billed for a ticket: what the client reports, but never more
 * than the time since mint (plus a little slack for clock skew) or the session cap.
 */
export function billableSeconds(t: UsageTicket, reported: number, now = Date.now()): number {
  const elapsed = (now - t.mintedAt) / 1000 + 5;
  return Math.max(0, Math.min(reported, elapsed, t.maxSeconds));
}
