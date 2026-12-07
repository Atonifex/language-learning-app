/**
 * More menu: everything that isn't one of the four main tabs. Big tiles in a
 * two-column grid so each is an easy thumb target on a 412 px phone.
 */
import Link from "next/link";

const TILES = [
  { href: "/news", icon: "📰", title: "News Desk", zh: "新闻", sub: "3 real stories a day at your level" },
  { href: "/progress", icon: "📈", title: "Progress", zh: "进步", sub: "Skills, words, accent, can-dos" },
  { href: "/arcade", icon: "🎮", title: "Arcade", zh: "游戏", sub: "Quick mini-games" },
  { href: "/talk", icon: "💬", title: "Free Talk", zh: "聊天", sub: "Open conversation, live voice" },
  { href: "/more/life-hooks", icon: "🪝", title: "Life Hooks", zh: "生活预演", sub: "Rehearse a real event" },
  { href: "/partner", icon: "🤝", title: "Partner Mode", zh: "伙伴", sub: "Recordings and ratings from a native ear" },
  { href: "/story/remix", icon: "🎲", title: "Story Remix", zh: "故事混搭", sub: "A short new story from your words" },
  { href: "/more/settings", icon: "⚙️", title: "Settings", zh: "设置", sub: "Voices, pinyin, spend, export" },
] as const;

export default function MorePage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">More <span className="zh text-ink-soft">更多</span></h1>
      <ul className="grid grid-cols-2 gap-3">
        {TILES.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="flex h-full min-h-32 flex-col gap-1 rounded-3xl border border-line bg-paper p-4 shadow-sm transition hover:border-accent active:scale-[0.98]">
              <span aria-hidden className="text-3xl">{t.icon}</span>
              <span className="font-bold text-ink">{t.title} <span className="zh text-sm font-semibold text-ink-soft">{t.zh}</span></span>
              <span className="text-sm text-ink-soft">{t.sub}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
