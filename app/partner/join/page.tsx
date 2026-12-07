/**
 * /partner/join?token=…: the link Ivan sends. The proxy has already sent a
 * signed-out visitor to the magic-link login and back here; this page accepts the
 * invite once she taps the button (a tap, not on load, so link previews in chat apps
 * can't burn the single-use token).
 */
import { Suspense } from "react";
import { isSupabaseConfigured } from "@/server/db/supabase";
import { JoinView } from "@/components/partner/join-view";
import { Card } from "@/components/ui/primitives";

export default function JoinPage() {
  if (!isSupabaseConfigured()) {
    return <Card><p className="text-ink">Partner Mode needs cloud sign-in, and this Primer install isn&apos;t connected to the cloud yet. Ask Ivan to set it up.</p></Card>;
  }
  return <Suspense fallback={<Card><p className="text-ink-soft">Loading…</p></Card>}><JoinView /></Suspense>;
}
