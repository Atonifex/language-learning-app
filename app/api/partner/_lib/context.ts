/**
 * Shared auth helpers for Partner Mode routes. Every route resolves the signed-in
 * user from the Supabase session cookie (getClaims, never getSession: API_NOTES §6)
 * and their profile role. Reads the partner is entitled to that RLS doesn't expose
 * (the learner's notes, signed audio URLs) use the admin client, but only AFTER this
 * module has proven the caller is that learner's accepted partner.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient, getServerClient } from "@/server/db/supabase";
import { HttpError } from "@/server/http/route";

export type Profile = { id: string; role: "learner" | "partner"; learner_id: string | null; display_name: string; partner_name: string };

export async function requireUser(): Promise<{ sb: SupabaseClient; userId: string; profile: Profile }> {
  const sb = await getServerClient();
  if (!sb) throw new HttpError(503, "cloud_not_configured");
  const { data } = await sb.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  if (!userId) throw new HttpError(401, "sign_in_required");
  const { data: profile } = await sb.from("profiles").select("id, role, learner_id, display_name, partner_name").eq("id", userId).maybeSingle();
  return { sb, userId, profile: (profile as Profile | null) ?? { id: userId, role: "learner", learner_id: null, display_name: "", partner_name: "" } };
}

export async function requirePartner() {
  const u = await requireUser();
  if (u.profile.role !== "partner" || !u.profile.learner_id) throw new HttpError(403, "not_a_partner");
  const admin = getAdminClient();
  if (!admin) throw new HttpError(503, "cloud_not_configured");
  // RLS policy "partner reads learner profile" lets her read his display name.
  const { data: learner } = await u.sb.from("profiles").select("display_name, partner_name").eq("id", u.profile.learner_id).maybeSingle();
  return { ...u, admin, learnerId: u.profile.learner_id, learnerName: (learner as { display_name?: string } | null)?.display_name ?? "Ivan" };
}

export async function requireLearner() {
  const u = await requireUser();
  if (u.profile.role === "partner") throw new HttpError(403, "partners_cannot_do_this");
  return u;
}

/**
 * Is `path` an object inside `owner`'s folder (and, if given, one of its sections)?
 * Security audit H3/N1: the service-role key can sign ANY path, and rows that hold
 * paths are written by users. A split-and-compare check was bypassable with "%2e%2e"
 * or backslashes, which the storage client normalises AFTER our check. So the path
 * must match a strict shape: plain [A-Za-z0-9_-] segments and an audio file name.
 * No dots except the extension, no "%", no "\\", nothing to normalise.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SAFE_REST = /^(?:[A-Za-z0-9_-]{1,64}\/){1,3}[A-Za-z0-9_-]{1,64}\.(?:wav|webm|mp3|ogg|m4a)$/;

export function audioPathAllowed(path: string, owner: string, sections?: string[]): boolean {
  if (!UUID.test(owner) || !path.startsWith(`${owner}/`)) return false;
  const rest = path.slice(owner.length + 1);
  if (!SAFE_REST.test(rest)) return false;
  return !sections || sections.includes(rest.split("/")[0]!);
}

/** Short-lived (1 h) signed URL for a private audio object in `owner`'s folder, or null. */
export async function signedAudioUrl(admin: SupabaseClient, path: string | null | undefined, owner: string, sections?: string[]): Promise<string | null> {
  if (!path || !audioPathAllowed(path, owner, sections)) return null;
  const { data } = await admin.storage.from("audio").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
