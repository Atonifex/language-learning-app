"use client";
/**
 * Accept a Partner Mode invite. Bilingual because the person opening it is the
 * native speaker. Shows the server's reason when the link is expired, used, or the
 * learner's own.
 */
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Card, haptic } from "@/components/ui/primitives";

export function JoinView() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const [state, setState] = useState<{ kind: "idle" | "busy" } | { kind: "error"; message: string }>({ kind: "idle" });

  async function accept() {
    setState({ kind: "busy" });
    try {
      const r = await fetch("/api/partner/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (r.ok && j.ok) {
        haptic("good");
        router.replace("/partner");
        router.refresh();
        return;
      }
      haptic("bad");
      setState({ kind: "error", message: j.message ?? (r.status === 401 ? "Please sign in first." : "This invite link doesn't work.") });
    } catch {
      setState({ kind: "error", message: "No connection. Try again in a moment." });
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Be a Primer partner <span className="zh text-ink-soft">成为学习伙伴</span></h1>
      <Card className="space-y-3">
        <p className="text-ink">You&apos;ve been invited to help someone learn Mandarin: record a few sentences, tell him how natural he sounds, and voice characters in his stories. About 10 minutes a week.</p>
        <p lang="zh-CN" className="zh text-ink">他在学中文。你可以帮他录几句话，听听他的发音自然不自然，再给故事里的角色配音。每周大概十分钟。</p>
        {!token && <p className="rounded-2xl bg-bad-tint p-3 text-bad">This link is missing its invite code. Ask him to send it again.</p>}
        {state.kind === "error" && <p role="alert" className="rounded-2xl bg-bad-tint p-3 text-bad">{state.message}</p>}
        <Button className="w-full" size="lg" disabled={!token || state.kind === "busy"} onClick={() => void accept()}>
          {state.kind === "busy" ? "Joining…" : "Accept · 接受邀请"}
        </Button>
      </Card>
    </div>
  );
}
