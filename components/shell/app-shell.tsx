"use client";
/**
 * App chrome: a slim top bar (language toggle, mock-mode badge) and a bottom tab bar
 * within thumb reach (spec: one-thumb reachable controls). Five tabs max, labels
 * always visible at 14 px (fits five tabs on a 360 px phone), 56 px tall targets.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { useQuery } from "@tanstack/react-query";
import { useUi } from "@/lib/store/ui";
import { useSignInPrompt } from "@/lib/client/api";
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
            <span className="rounded-full border border-warn/30 bg-warn-tint px-2 py-0.5 text-sm font-bold text-warn">MOCK</span>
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
              <Link href={t.href} aria-current={active ? "page" : undefined} className={clsx("flex min-h-14 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-sm font-semibold", active ? "text-accent-ink" : "text-ink-soft")}>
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

/**
 * One app-wide prompt when the owner gate answers 401 sign_in (lib/client/api.ts):
 * "Sign in to use the AI features" → /login, coming back to the current page.
 * Dismissible; cached practice keeps working underneath it.
 */
export function SignInBanner({ belowBar = true }: { belowBar?: boolean }) {
  const path = usePathname();
  const needed = useSignInPrompt((s) => s.needed && !s.dismissed);
  const dismiss = useSignInPrompt((s) => s.dismiss);
  if (!needed) return null;
  const next = typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : path;
  return (
    <div role="status" data-testid="sign-in-banner" className={clsx("sticky z-30 mx-auto", belowBar ? "top-[61px]" : "top-0", "flex max-w-lg items-center gap-2 border-b border-warn/30 bg-warn-tint px-4 py-2 text-ink")}>
      <p className="flex-1 text-base font-semibold">Sign in to use the AI features</p>
      <Link href={`/login?next=${encodeURIComponent(next || "/")}`} className="inline-flex min-h-11 items-center rounded-xl bg-accent px-3 text-base font-bold text-white">Sign in</Link>
      <button type="button" onClick={dismiss} aria-label="Dismiss the sign-in prompt" className="grid min-h-11 min-w-11 place-items-center rounded-xl text-xl text-ink">×</button>
    </div>
  );
}
