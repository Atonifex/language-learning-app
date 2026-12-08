/**
 * Daily and monthly AI budget guard. Every provider call goes through `recordCall`,
 * which logs model, units, estimated cost and latency (to Supabase `ai_calls` when
 * configured, always to an in-process ledger). `assertBudget` runs before a paid call;
 * past the cap it throws BudgetExceededError and routes fall back to cached/offline
 * activities.
 *
 * Why an in-process ledger too: on Vercel each lambda instance has its own memory,
 * so the DB is the source of truth when available; the ledger keeps local dev and
 * tests working with no database.
 */
import "server-only";
import { env } from "../env";
import { estimateCost, type Units } from "./pricing";
import { getAdminClient } from "../db/supabase";

export class BudgetExceededError extends Error {
  constructor(public scope: "daily" | "monthly", public spent: number, public cap: number) {
    super(`AI ${scope} budget reached ($${spent.toFixed(2)} of $${cap.toFixed(2)})`);
    this.name = "BudgetExceededError";
  }
}

export type AiProvider = "anthropic" | "openai" | "azure" | "gemini" | "mock";

export type AiCallRecord = {
  route: string;
  provider: AiProvider;
  model: string;
  inputUnits: number;
  outputUnits: number;
  estCostUsd: number;
  latencyMs: number;
  ok: boolean;
  createdAt: string;
  userId?: string;
  /** Idempotency key (e.g. a realtime ticket id): a second record with the same ref is rejected. */
  ref?: string;
};

const ledger: AiCallRecord[] = [];

function startOfDay(d = new Date()) { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; }
function startOfMonth(d = new Date()) { const x = startOfDay(d); x.setUTCDate(1); return x; }

async function spendSince(since: Date): Promise<number> {
  // This instance's own calls, including DB inserts that may still be in flight.
  const local = ledger.filter((r) => new Date(r.createdAt) >= since).reduce((s, r) => s + r.estCostUsd, 0);
  const admin = getAdminClient();
  if (admin) {
    // Summed in Postgres (security audit M1: selecting rows capped at 1000 undercounted).
    const { data, error } = await admin.rpc("ai_spend_since", { since: since.toISOString() });
    // max(): the DB covers every instance, the ledger covers writes not yet landed.
    if (!error && data !== null) return Math.max(Number(data), local);
  }
  return local;
}

export async function getSpend() {
  // Clamped at 0: refunds (realtime settlements) must never create negative "credit".
  const [today, month] = (await Promise.all([spendSince(startOfDay()), spendSince(startOfMonth())])).map((v) => Math.max(0, v)) as [number, number];
  return { today, month, dailyCap: env.dailyBudgetUsd, monthlyCap: env.monthlyBudgetUsd };
}

/** Throws if either cap is already reached. Cheap enough to call before every paid request. */
export async function assertBudget(): Promise<void> {
  const s = await getSpend();
  if (s.today >= s.dailyCap) throw new BudgetExceededError("daily", s.today, s.dailyCap);
  if (s.month >= s.monthlyCap) throw new BudgetExceededError("monthly", s.month, s.monthlyCap);
}

export type RecordInput = Omit<AiCallRecord, "createdAt" | "estCostUsd"> & { estCostUsd?: number; units?: Units };

/**
 * Log one provider call. The DB insert is awaited (security audit M1: fire-and-forget
 * writes could be lost, so other instances never saw the spend); a provider call takes
 * seconds, the insert milliseconds. A logging failure still never breaks the request.
 * With `ref`, a duplicate (unique index on ai_calls.ref) returns `duplicate: true` and
 * is not counted, which is how realtime tickets settle exactly once across instances.
 */
export async function recordCall(r: RecordInput): Promise<AiCallRecord & { duplicate?: boolean }> {
  const { units, ...rest } = r;
  const rec: AiCallRecord = {
    ...rest,
    estCostUsd: r.estCostUsd ?? (units ? estimateCost(r.model, units) : 0),
    createdAt: new Date().toISOString(),
  };
  if (rec.ref && ledger.some((x) => x.ref === rec.ref)) return { ...rec, duplicate: true };
  const admin = getAdminClient();
  if (admin && rec.provider !== "mock") {
    try {
      const { error } = await admin.from("ai_calls").insert({
        route: rec.route, provider: rec.provider, model: rec.model,
        input_units: rec.inputUnits, output_units: rec.outputUnits,
        est_cost_usd: rec.estCostUsd, latency_ms: rec.latencyMs, ok: rec.ok, user_id: rec.userId ?? null, ref: rec.ref ?? null,
      });
      if (error?.code === "23505") return { ...rec, duplicate: true };
    } catch {
      /* logging must never break the learner's request; the local ledger still counts it */
    }
  }
  ledger.push(rec);
  if (ledger.length > 5000) ledger.splice(0, ledger.length - 5000);
  return rec;
}

/** Recent calls for the Settings spend panel and tests. */
export function recentCalls(limit = 50): AiCallRecord[] { return ledger.slice(-limit).reverse(); }

/** Test helper. */
export function _resetLedger() { ledger.length = 0; }
