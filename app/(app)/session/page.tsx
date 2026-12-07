/**
 * /session: the Daily 15 (spec 6.2). Resumes today's unfinished session exactly where
 * it stopped, or opens with the 1-tap mood check. ?done=<id> shows that session's end
 * screen (so a reload after finishing doesn't start over).
 */
import { Suspense } from "react";
import { SessionRunner } from "@/components/session/session-runner";

export const metadata = { title: "Daily 15 · Primer" };

export default function SessionPage() {
  // useSearchParams (in the runner) needs a Suspense boundary for static rendering.
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-line" aria-busy="true" aria-label="Opening your session" />}>
      <SessionRunner />
    </Suspense>
  );
}
