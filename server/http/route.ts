/**
 * Route-handler helpers shared by every API route:
 * - per-client rate limiting (token bucket in memory),
 * - zod validation of the JSON body,
 * - uniform error responses that never leak upstream error text or prompts,
 * - budget-exceeded responses that tell the client to fall back to offline work.
 *
 * Why in-memory rate limiting: one learner, low traffic. It resets per lambda
 * instance, which is fine as a safety net against loops and abuse; the budget guard
 * is the real cost ceiling. Swap for Upstash/Vercel KV if Primer ever goes multi-user.
 */
import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { BudgetExceededError } from "../ai/budget";

type Bucket = { tokens: number; updated: number };
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, perMinute: number): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: perMinute, updated: now };
  const refill = ((now - b.updated) / 60_000) * perMinute;
  b.tokens = Math.min(perMinute, b.tokens + refill);
  b.updated = now;
  if (b.tokens < 1) { buckets.set(key, b); return false; }
  b.tokens -= 1;
  buckets.set(key, b);
  return true;
}

export function _resetRateLimits() { buckets.clear(); }

function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type HandlerOptions<S extends z.ZodType> = {
  name: string;
  schema: S;
  perMinute?: number;
  maxBytes?: number;
};

/**
 * Wraps a POST handler: rate limit → size check → JSON parse → zod validate → run.
 * The handler returns plain data; we serialize it.
 */
export function jsonRoute<S extends z.ZodType, R>(opts: HandlerOptions<S>, handler: (body: z.output<S>, req: Request) => Promise<R>) {
  return async (req: Request): Promise<Response> => {
    if (!rateLimit(`${opts.name}:${clientKey(req)}`, opts.perMinute ?? 30)) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    const bytes = await readBodyLimited(req, opts.maxBytes ?? 200_000);
    if (!bytes) return NextResponse.json({ error: "too_large" }, { status: 413 });
    let raw: unknown;
    try { raw = JSON.parse(new TextDecoder().decode(bytes)); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
    const parsed = opts.schema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
    }
    try {
      const out = await handler(parsed.data, req);
      return NextResponse.json(out);
    } catch (err) {
      return errorResponse(opts.name, err);
    }
  };
}

/**
 * Read a request body, stopping as soon as it passes `max` bytes (security audit L2).
 * Content-Length alone can't be trusted: a chunked upload has none, and the old check
 * let any size through. Returns null when the body is too large.
 */
export async function readBodyLimited(req: Request, max: number): Promise<Uint8Array | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

export function errorResponse(name: string, err: unknown): Response {
  if (err instanceof BudgetExceededError) {
    return NextResponse.json({ error: "budget_exceeded", scope: err.scope, message: "Today's AI budget is used up. Offline practice still works." }, { status: 402 });
  }
  if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
  // Log only the error name/message, never request bodies or prompts.
  console.error(`[${name}]`, err instanceof Error ? err.message : "unknown error");
  return NextResponse.json({ error: "server_error" }, { status: 500 });
}

/** Rate-limit check for GET handlers or routes with non-JSON bodies (audio uploads). */
export function checkRate(req: Request, name: string, perMinute = 30): Response | null {
  return rateLimit(`${name}:${clientKey(req)}`, perMinute) ? null : NextResponse.json({ error: "rate_limited" }, { status: 429 });
}
