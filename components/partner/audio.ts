/**
 * Partner Mode audio helpers: upload a WAV to the private `audio` bucket (RLS-scoped
 * paths, see migration 20261208000000_partner_storage.sql) and build ids that are
 * safe in storage paths.
 */
import { supabaseBrowser } from "@/lib/supabase/browser";
import { newId } from "@/lib/local/db";

/** Id with only [A-Za-z0-9_-], matching the server's path validation. */
export function safeId(prefix: string): string {
  return newId(prefix).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60);
}

export async function uploadWav(path: string, wav: Blob): Promise<void> {
  const sb = supabaseBrowser();
  if (!sb) throw new Error("cloud_not_configured");
  const { error } = await sb.storage.from("audio").upload(path, wav, { contentType: "audio/wav", upsert: true });
  if (error) throw new Error(error.message);
}
