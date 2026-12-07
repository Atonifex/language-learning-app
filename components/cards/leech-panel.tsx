"use client";
/**
 * Leeches: cards failed 8 times, auto-suspended. For each: get a mnemonic + a fresh
 * example (Claude, mocked offline), flag it for a story placement, or put it back.
 */
import { useState } from "react";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { ApiError } from "@/lib/client/api";
import { applyLeechKit, fetchLeechKit, flagForStory, reviveLeech, STORY_TAG, type LeechItem } from "@/lib/srs/leech";
import { useUi } from "@/lib/store/ui";
import { AudioButton } from "./parts";
import { TYPE_LABEL } from "./card-front";

export function LeechPanel({ items, onChange }: { items: LeechItem[]; onChange: () => void }) {
  const toast = useUi((s) => s.toast);
  const [busy, setBusy] = useState<string>();
  const [kits, setKits] = useState<Record<string, { mnemonic: string; storyHook: string }>>({});

  if (items.length === 0) return <p className="text-base text-ink-soft">No leeches. Cards you fail 8 times land here with a rescue kit.</p>;

  const rescue = async (it: LeechItem) => {
    setBusy(it.card.id);
    try {
      const kit = await fetchLeechKit(it.note);
      await applyLeechKit(it.note, kit);
      setKits((k) => ({ ...k, [it.card.id]: { mnemonic: kit.mnemonic, storyHook: kit.storyHook } }));
      onChange();
    } catch (e) {
      toast(e instanceof ApiError && e.isOffline ? "Offline: the rescue kit needs a connection." : "Couldn't get a rescue kit right now.", "warn");
    } finally { setBusy(undefined); }
  };

  return (
    <div className="space-y-3">
      {items.map((it) => {
        const kit = kits[it.card.id];
        const flagged = it.note.tags.includes(STORY_TAG);
        return (
          <Card key={it.card.id} className="space-y-3 p-4">
            <div className="flex items-center gap-3">
              <AudioButton text={it.note.payload.zh} />
              <div className="min-w-0 flex-1">
                <div lang="zh-CN" className="zh text-2xl">{it.note.payload.zh}</div>
                <div className="text-base text-ink">{it.note.payload.pinyin} · {it.note.payload.en}</div>
              </div>
              <Chip tone="red">{it.card.fsrs.lapses} lapses</Chip>
            </div>
            <div className="text-sm text-ink-soft">{TYPE_LABEL[it.card.cardType]} card{it.card.suspended ? " · suspended" : " · back in rotation"}</div>
            {kit && (
              <div className="space-y-1 rounded-xl bg-gold-tint p-3 text-ink">
                <p className="text-base"><b>Mnemonic:</b> {kit.mnemonic}</p>
                <p className="text-base"><b>Story idea:</b> {kit.storyHook}</p>
              </div>
            )}
            {!kit && it.note.payload.usageNote?.startsWith("Mnemonic:") && <p className="rounded-xl bg-gold-tint p-3 text-base text-ink">{it.note.payload.usageNote}</p>}
            <div className="grid grid-cols-3 gap-2">
              <Button size="sm" variant="secondary" disabled={busy === it.card.id} onClick={() => void rescue(it)}>{busy === it.card.id ? "…" : "Rescue kit"}</Button>
              <Button size="sm" variant={flagged ? "good" : "secondary"} onClick={() => void flagForStory(it.note, !flagged).then(onChange)}>{flagged ? "In story ✓" : "Put in story"}</Button>
              <Button size="sm" variant="secondary" disabled={!it.card.suspended} onClick={() => void reviveLeech(it.card).then(() => { toast("Back in rotation.", "good"); onChange(); })}>Revive</Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
