/**
 * Supabase clients for server code.
 * - `getServerClient()` acts as the signed-in user (row-level security applies),
 *   reading the session from cookies via @supabase/ssr.
 * - `getAdminClient()` uses the secret key and bypasses RLS. Only for trusted
 *   server jobs (cost logging, News Desk cron). Never import it into client code.
 * Both return null when Supabase isn't configured, so callers fall back to local
 * (IndexedDB) storage and the app keeps working.
 */
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "../env";

let admin: SupabaseClient | null | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabasePublishableKey);
}

export function getAdminClient(): SupabaseClient | null {
  if (admin !== undefined) return admin;
  const url = env.supabaseUrl;
  const key = env.supabaseSecretKey;
  admin = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return admin;
}

export async function getServerClient(): Promise<SupabaseClient | null> {
  const url = env.supabaseUrl;
  const key = env.supabasePublishableKey;
  if (!url || !key) return null;
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list, _headers) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component where cookies are read-only; the proxy
          // refreshes the session instead, so this is safe to ignore.
        }
      },
    },
  });
}

/** Returns the signed-in user's id, or null (signed out or Supabase not configured). */
export async function getUserId(): Promise<string | null> {
  const sb = await getServerClient();
  if (!sb) return null;
  // getClaims verifies the JWT locally (no network round-trip); see API_NOTES §6.
  const { data } = await sb.auth.getClaims();
  const sub = data?.claims?.sub;
  return typeof sub === "string" ? sub : null;
}
