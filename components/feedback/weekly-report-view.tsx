"use client";
/**
 * <WeeklyReportView>: the Narrator's weekly letter (spec 6.6 layer 5): intro in 说书人's
 * voice, errors fixed, structures used unprompted, accent trend, next week's focus and
 * a prompt for a partner check. Read-only; the caller fetches it with getWeeklyReport.
 */
import { clsx } from "clsx";
import type { WeeklyReport } from "@/lib/schemas";
import { Card, SectionTitle } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { hasHan } from "@/lib/zh/text";

function Line({ text }: { text: string }) {
  // Lines mix English and Chinese; only route them through ZhText when there is Han text
  // so tap-to-define works on the Chinese without breaking English word wrapping.
  return hasHan(text) ? <ZhText text={text} size="sm" className="text-ink" /> : <span className="text-base text-ink">{text}</span>;
}

function List({ items, empty, tone }: { items: string[]; empty: string; tone?: "good" | "gold" }) {
  if (items.length === 0) return <p className="text-base text-ink-soft">{empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((t, i) => (
        <li key={i} className={clsx("rounded-2xl border p-3", tone === "good" ? "border-good/30 bg-good-tint" : tone === "gold" ? "border-gold/30 bg-gold-tint" : "border-line bg-paper")}>
          <Line text={t} />
        </li>
      ))}
    </ul>
  );
}

export function WeeklyReportView({ report, className }: { report: WeeklyReport; className?: string }) {
  return (
    <section className={clsx("space-y-2", className)} aria-label="Weekly Report">
      <Card className="bg-gold-tint">
        <div className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gold">
          <span lang="zh-CN" className="zh text-base">说书人</span> The Narrator
        </div>
        <div className="text-lg leading-relaxed text-ink"><Line text={report.narratorIntro} /></div>
      </Card>

      <SectionTitle>Fixed this week</SectionTitle>
      <List items={report.errorsFixed} empty="No habit retired yet. One is close." tone="good" />

      <SectionTitle>Structures you started using</SectionTitle>
      <List items={report.newStructuresUsed} empty="None new this week. Try one target pattern per scene." tone="gold" />

      <SectionTitle>Accent</SectionTitle>
      <Card><p className="text-base text-ink">{report.accentTrend}</p></Card>

      <SectionTitle>Next week</SectionTitle>
      <ol className="list-decimal space-y-2 pl-5">
        {report.nextFocus.map((f, i) => <li key={i} className="text-base text-ink"><Line text={f} /></li>)}
      </ol>

      <SectionTitle>Partner check</SectionTitle>
      <Card className="border-accent/30 bg-accent-tint"><Line text={report.partnerCheckPrompt} /></Card>
    </section>
  );
}
