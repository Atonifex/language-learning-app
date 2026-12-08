/**
 * Server-side signing keys (HMAC) for content and tickets the server hands to the
 * client and must recognise later: signed Remix/Life Hook stories, realtime usage
 * tickets.
 *
 * Key choice (security audit L5):
 *  - PRIMER_SIGNING_SECRET when set (recommended; any long random string).
 *  - Otherwise a key DERIVED from another server secret (HMAC of a label), so the raw
 *    secret is never reused directly and each purpose gets its own key.
 *  - With no secret at all (keyless local dev), a random per-process key. Signed items
 *    then stop verifying after a restart, which is harmless in dev and never a public
 *    constant that anyone could use to forge content.
 */
import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

let devKey: Buffer | null = null;

function rootSecret(): Buffer {
  const s = process.env.PRIMER_SIGNING_SECRET ?? process.env.SUPABASE_SECRET_KEY ?? process.env.CRON_SECRET ?? process.env.ANTHROPIC_API_KEY;
  if (s && s.trim()) return Buffer.from(s.trim());
  devKey ??= randomBytes(32);
  return devKey;
}

/** A purpose-specific key: HMAC(root, "primer:<purpose>"). */
export function keyFor(purpose: string): Buffer {
  return createHmac("sha256", rootSecret()).update(`primer:${purpose}`).digest();
}

export function hmac(purpose: string, data: string): string {
  return createHmac("sha256", keyFor(purpose)).update(data).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Sign a small JSON payload as "<base64url json>.<mac>". */
export function signToken(purpose: string, payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmac(purpose, body)}`;
}

/** Verify and decode a token from signToken; null if tampered or malformed. */
export function verifyToken<T>(purpose: string, token: string): T | null {
  const [body, mac] = token.split(".");
  if (!body || !mac || !safeEqual(mac, hmac(purpose, body))) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T; } catch { return null; }
}
