"use client";
/**
 * App chrome: a slim top bar (language toggle, mock-mode badge) and a bottom tab bar
 * within thumb reach (spec: one-thumb reachable controls). Five tabs max, labels
 * always visible, 56 px tall targets.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { useQuery } from "@tanstack/react-query";
import { useUi } from "@/lib/store/ui";
import { saveProfile } from "@/lib/local/profile";

const TABS = [
  { href: "/", label: "Today", icon: "☀️" },
  { href: "/cards", label: "Cards", icon: "🃏" },
  { href: "/story", label: "Story", icon: "📖" },
  { href: "/accent", label: "Accent", icon: "🎵" },
  { href: "/more", label: "More", icon: "☰" },
] as const;

function useStatus() {
  return useQuery({
    queryKey: ["status"],
    queryFn: async () => (await fetch("/api/status")).json() as Promise<{ providers: Record<string, string> }>,
    staleTime: 5 * 60_000,
  });
}

export function TopBar() {
  const lang = useUi((s) => s.lang);
  const setLang = useUi((s) => s.setLang);
  const { data } = useStatus();
  const mocked = data && Object.entries(data.providers).filter(([k, v]) => v === "mock" && k !== "images").length > 0;
  return (
    <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-paper/95 px-4 py-2 backdrop-blur">
      <Link href="/" className="flex min-h-11 items-center gap-2 font-extrabold tracking-tight text-ink">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-white zh">启</span>
        Primer
      </Link>
      <div className="flex items-center gap-2">
        {mocked && (
          // The pill stays small; the link around it is a full 44 px tap target.
          <Link href="/more/settings" className="inline-flex min-h-11 items-center" title="Some AI services are running on mocks until keys are added" aria-label="Mock mode: some AI services use sample answers. Open settings">
            <span className="rounded-full border border-warn/30 bg-warn-tint px-2.5 py-1 text-xs font-bold text-warn">MOCK</span>
          </Link>
        )}
        <div role="radiogroup" aria-label="Language" className="flex rounded-full border border-line bg-canvas p-0.5">
          {(["zh", "es"] as const).map((l) => (
            <button
              key={l}
              role="radio"
              aria-checked={lang === l}
              onClick={() => { setLang(l); void saveProfile({ activeLang: l }); }}
              className={clsx("min-h-11 min-w-12 rounded-full px-3 text-sm font-bold", lang === l ? "bg-accent text-white" : "text-ink-soft")}
            >
              {l === "zh" ? "中文" : "ES"}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}

export function BottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 pb-safe backdrop-blur">
      <ul className="mx-auto flex max-w-lg">
        {TABS.map((t) => {
          const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} aria-current={active ? "page" : undefined} className={clsx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold", active ? "text-accent-ink" : "text-ink-soft")}>
                <span aria-hidden className={clsx("text-xl transition", active && "scale-110")}>{t.icon}</span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
