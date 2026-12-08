/**
 * Who may call which API route (security audit H1/H2).
 *
 * Primer is a one-learner app. Once deployed with real API keys, every route that can
 * spend money (Claude, OpenAI Realtime, Azure) is reserved for the owner: a signed-in
 * Supabase user whose email is in PRIMER_OWNER_EMAILS. Otherwise anyone who found the
 * URL could drain the budget (one forged usage report used to lock AI out for a day).
 *
 * Stays open, on purpose:
 *  - `next dev` (local development on Ivan's laptop);
 *  - keyless/mock mode (nothing costs money);
 *  - routes with their own auth or no cost: status, cron (Bearer secret), partner
 *    (partner/learner checks), sync (signed-in user's own rows), define (dictionary),
 *    and the read-only story/accent content routes (files on disk, no AI).
 *
 * Pure and dependency-free so proxy.ts can import it and tests can cover every branch.
 */

const PUBLIC_API = [
  /^\/api\/status$/, /^\/api\/cron\//, /^\/api\/partner\//, /^\/api\/sync$/, /^\/api\/define$/,
  // Free, read-only story content from disk (no AI): signed-out play must still work.
  /^\/api\/story\/(list|patterns|companions)$/, /^\/api\/story\/content\/[a-z0-9-]+$/, /^\/api\/accent\/shadow-lines$/,
];

export function isGuardedApi(pathname: string): boolean {
  return pathname.startsWith("/api/") && !PUBLIC_API.some((r) => r.test(pathname));
}

export function parseOwnerEmails(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/** True when any provider that costs money has a key (mirrors server/env.ts). */
export function paidProvidersLive(e: Record<string, string | undefined>): boolean {
  const forced = e.PRIMER_FORCE_MOCKS === "1" || e.PRIMER_FORCE_MOCKS === "true";
  return !forced && [e.ANTHROPIC_API_KEY, e.OPENAI_API_KEY, e.AZURE_SPEECH_KEY, e.GEMINI_API_KEY].some((k) => !!k && k.trim().length > 0);
}

export type AccessDecision = "allow" | "sign_in" | "forbidden" | "owner_not_configured";

export function decideApiAccess(a: { pathname: string; dev: boolean; paidLive: boolean; email: string | null; owners: string[] }): AccessDecision {
  if (!isGuardedApi(a.pathname)) return "allow";
  if (a.dev || !a.paidLive) return "allow";
  if (a.owners.length === 0) return "owner_not_configured";
  if (!a.email) return "sign_in";
  return a.owners.includes(a.email.toLowerCase()) ? "allow" : "forbidden";
}

/** Whether this request is the owner's (or a dev/mock request with nothing to protect). */
export function isOwnerRequest(a: { dev: boolean; paidLive: boolean; email: string | null; owners: string[] }): boolean {
  if (a.dev || !a.paidLive) return true;
  return !!a.email && a.owners.includes(a.email.toLowerCase());
}

export const OWNER_HEADER = "x-primer-owner";
