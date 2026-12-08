"use client";
/**
 * Magic-link sign-in. Optional for Ivan (the app is local-first) and required for a
 * partner using Partner Mode. Google sign-in appears once the provider is enabled
 * in the Supabase dashboard.
 */
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { Button, Card } from "@/components/ui/primitives";

function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error" | "unconfigured">("idle");
  const sb = supabaseBrowser();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) { setState("unconfigured"); return; }
    setState("sending");
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`, shouldCreateUser: true },
    });
    setState(error ? "error" : "sent");
  }

  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <h1 className="text-3xl font-extrabold">Sign in</h1>
      <p className="text-ink-soft">Signing in syncs your progress across devices and unlocks Partner Mode. Everything else works without an account.</p>
      <Card>
        <form onSubmit={send} className="space-y-3">
          <label className="block text-sm font-semibold" htmlFor="email">Email</label>
          <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-12 w-full rounded-2xl border border-line px-4 text-base" placeholder="you@example.com" />
          <Button type="submit" className="w-full" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Email me a magic link"}</Button>
        </form>
        {sb && (
          <Button variant="secondary" className="mt-3 w-full" onClick={() => void sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}` } })}>
            Continue with Google
          </Button>
        )}
        {state === "sent" && <p className="mt-3 rounded-xl bg-good-tint p-3 text-good">Check your inbox for the link.</p>}
        {state === "error" && <p className="mt-3 rounded-xl bg-bad-tint p-3 text-bad">That didn&apos;t work. Try again in a minute.</p>}
        {state === "unconfigured" && <p className="mt-3 rounded-xl bg-warn-tint p-3 text-warn">Cloud sign-in isn&apos;t set up yet (no Supabase keys). Your progress is saved on this phone.</p>}
      </Card>
      {/* Sign-in is optional, so this page must never be a dead end (e.g. after tapping Partner Mode). */}
      <Link href="/" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Back to Primer without signing in</Link>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
