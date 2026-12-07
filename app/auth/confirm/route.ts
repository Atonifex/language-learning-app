/**
 * Magic-link and OAuth landing route. Verifies the token hash (email) or exchanges the
 * code (OAuth), then redirects to `next` (same-origin paths only, to prevent open
 * redirects).
 */
import { type EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { getServerClient } from "@/server/db/supabase";
import { safeNext } from "@/server/http/redirect";

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const next = safeNext(sp.get("next"));
  const sb = await getServerClient();
  if (!sb) redirect("/login");
  const tokenHash = sp.get("token_hash");
  const type = sp.get("type") as EmailOtpType | null;
  const code = sp.get("code");
  if (tokenHash && type) {
    const { error } = await sb.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect(next);
  } else if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) redirect(next);
  }
  redirect("/login?error=link");
}
