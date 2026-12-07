/**
 * Settings (spec 6.11). A server component only so it can hand the client the list
 * of Azure voices straight from server/speech (one source of truth, no extra API).
 */
import Link from "next/link";
import { VOICES } from "@/server/speech/azure";
import { SettingsView } from "@/components/settings/settings-view";

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <Link href="/more" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink">← More</Link>
      <h1 className="text-2xl font-extrabold">Settings <span className="zh text-ink-soft">设置</span></h1>
      <SettingsView voices={{ male: [...VOICES.male], female: [...VOICES.female] }} />
    </div>
  );
}
