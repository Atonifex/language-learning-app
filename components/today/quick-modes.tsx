/** Small quick-mode doors under the main button (spec 6.2): one tap into each mode. */
import Link from "next/link";

const MODES = [
  { href: "/cards/rip", icon: "⚡", label: "Rip Cards" },
  { href: "/accent", icon: "🎵", label: "Accent Lab" },
  { href: "/news", icon: "📰", label: "News Desk" },
  { href: "/talk", icon: "💬", label: "Free Talk" },
  { href: "/arcade", icon: "🎮", label: "Arcade" },
] as const;

export function QuickModes() {
  return (
    <nav aria-label="Quick modes" className="grid grid-cols-5 gap-2" data-testid="quick-modes">
      {MODES.map((m) => (
        <Link key={m.href} href={m.href} className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-paper px-1 text-center hover:border-accent">
          <span className="text-2xl" aria-hidden>{m.icon}</span>
          <span className="text-sm font-semibold leading-tight text-ink">{m.label}</span>
        </Link>
      ))}
    </nav>
  );
}
