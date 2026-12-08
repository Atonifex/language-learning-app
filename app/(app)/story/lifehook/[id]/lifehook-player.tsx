"use client";
/**
 * Loads a Life Hook from db().lifeHooks and plays its chapter with the M3 story player.
 *
 * The hook's `chapter` field holds the signed PlayableStory that POST /api/lifehook
 * returned (slug `lifehook-<id>`). The HMAC can only be checked on the server (the
 * secret never reaches the phone), and it is: every route that uses the content (live
 * scenes, generated beats) verifies it with server/story/sign.ts and rejects anything
 * edited. Here we check the shape and that it is the right hook's story, register it
 * in the local story store the player reads (lib/story/run-store), and mark the hook
 * "rehearsed".
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { db, localWrite } from "@/lib/local/db";
import { getRemix, saveRemix } from "@/lib/story/run-store";
import { lifeHookStoryOf } from "@/lib/session/lifehook";
import { Card } from "@/components/ui/primitives";
import { StoryPlayer } from "@/components/story/story-player";

export function LifeHookPlayer({ id }: { id: string }) {
  const [slug, setSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const hook = await db().lifeHooks.get(id);
      if (!hook) { if (alive) setError("This Life Hook isn't on this device."); return; }
      const story = lifeHookStoryOf(hook);
      if (!story) { if (alive) setError("This rehearsal chapter is incomplete. Make a new one from Life Hooks."); return; }
      // Only rewrite the local copy when it changed (keeps the run and its updatedAt stable).
      const existing = await getRemix(story.slug);
      if (!existing || existing.sig !== story.sig) await saveRemix(story);
      if (hook.status === "planned") await localWrite("lifeHooks", { ...hook, status: "rehearsed" as const });
      if (alive) setSlug(story.slug);
    })().catch(() => alive && setError("Couldn't open this rehearsal."));
    return () => { alive = false; };
  }, [id]);

  if (error) {
    return (
      <Card className="space-y-2">
        <p className="text-base text-ink">{error}</p>
        <Link href="/more/life-hooks" className="inline-flex min-h-11 items-center font-semibold text-accent-ink">← Life Hooks</Link>
      </Card>
    );
  }
  if (!slug) return <div className="h-40 animate-pulse rounded-3xl bg-line" aria-busy="true" aria-label="Opening the rehearsal" />;
  return <StoryPlayer slug={slug} />;
}
