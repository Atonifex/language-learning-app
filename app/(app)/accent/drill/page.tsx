"use client";
/** Drill list: the 11 accent drill sets, with where each stands in the error log. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Chip } from "@/components/ui/primitives";
import { DRILLS, isSoundDrill } from "@/lib/accent/drills";
import { accentErrorLog } from "@/lib/accent/log";
import type { ErrorLogEntry } from "@/lib/schemas";

export default function DrillList() {
  const [log, setLog] = useState<Map<string, ErrorLogEntry>>(new Map());
  useEffect(() => {
    void accentErrorLog().then((rows) => setLog(new Map(rows.map((r) => [r.key, r])))).catch(() => undefined);
  }, []);
  return (
    <div className="space-y-4">
      <header>
        <Link href="/accent" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Accent Lab</Link>
        <h1 className="text-2xl font-extrabold">Drills</h1>
        <p className="text-base text-ink-soft">Each set: listen, record, see your pitch, fix one thing. Sound sets add listening rounds.</p>
      </header>
      <ul className="space-y-2">
        {DRILLS.map((d) => {
          const e = log.get(`sound:${d.target}`);
          return (
            <li key={d.id}>
              <Link href={`/accent/drill/${d.id}`} className="flex min-h-16 items-center gap-3 rounded-3xl border border-line bg-paper px-4 py-3 shadow-sm hover:border-accent">
                <span className="flex-1">
                  <span className="block font-bold text-ink">{d.title}</span>
                  <span className="block text-sm text-ink-soft">{d.items.length} items · {isSoundDrill(d.target) ? "sound + listening" : "tones from pitch"}</span>
                </span>
                {e && <Chip tone={e.status === "active" ? "red" : e.status === "improving" ? "amber" : "green"}>{e.status}</Chip>}
                <span aria-hidden className="text-xl text-ink-soft">›</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
