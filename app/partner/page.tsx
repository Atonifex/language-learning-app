/**
 * /partner: one URL for both sides of Partner Mode. The server resolves who is
 * signed in (getClaims, via requireUser) and renders the partner's task pages or
 * Ivan's panel. Without Supabase there is no shared place for her recordings, so the
 * page says plainly that Partner Mode needs cloud sign-in.
 */
import Link from "next/link";
import { isSupabaseConfigured } from "@/server/db/supabase";
import { requireUser } from "@/app/api/partner/_lib/context";
import { PartnerHome } from "@/components/partner/partner-home";
import { LearnerPanel } from "@/components/partner/learner-panel";
import { Card } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function PartnerPage() {
  if (!isSupabaseConfigured()) return <NeedsCloud />;
  let user: Awaited<ReturnType<typeof requireUser>> | null = null;
  try {
    user = await requireUser();
  } catch {
    user = null;
  }
  if (!user) return <SignIn />;
  const { profile, userId, sb } = user;
  if (profile.role === "partner" && profile.learner_id) {
    const { data: learner } = await sb.from("profiles").select("display_name").eq("id", profile.learner_id).maybeSingle();
    return <PartnerHome learnerId={profile.learner_id} learnerName={(learner as { display_name?: string } | null)?.display_name || "Ivan"} />;
  }
  return <LearnerPanel userId={userId} partnerName={profile.partner_name} />;
}

function NeedsCloud() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Partner Mode needs cloud sign-in</h1>
      <Card className="space-y-3">
        <p className="text-ink">Partner Mode lets a native speaker record sentences for you, rate your attempts and voice story characters. Her recordings have to live somewhere you can both reach, so it needs Primer&apos;s cloud account (Supabase), which isn&apos;t set up on this install.</p>
        <p className="text-ink">Everything else in Primer works offline on your phone without it.</p>
        <p className="text-sm text-ink-soft">To turn it on: add NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY to the environment, apply the migrations, then sign in.</p>
      </Card>
      <Link href="/more" className="inline-flex min-h-12 items-center rounded-2xl border border-line bg-paper px-5 font-semibold text-ink">Back to More</Link>
    </div>
  );
}

function SignIn() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Sign in for Partner Mode</h1>
      <Card className="space-y-3">
        <p className="text-ink">Partner Mode shares recordings between two accounts, so it needs you to sign in with your email first. 请先用邮箱登录。</p>
        <Link href="/login?next=/partner" className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-accent px-5 font-semibold text-white">Sign in · 登录</Link>
      </Card>
    </div>
  );
}
