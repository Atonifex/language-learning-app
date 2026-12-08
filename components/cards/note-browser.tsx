"use client";
/** Browse and search notes (by 汉字, pinyin or English), see their cards, suspend or resume. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Chip, Sheet } from "@/components/ui/primitives";
import { db, type LocalCard } from "@/lib/local/db";
import type { StoredNote } from "@/lib/srs/factory";
import { intervalLabel } from "@/lib/srs/fsrs";
import { setSuspended } from "@/lib/srs/review";
import { TYPE_LABEL } from "./card-front";
import { CardBack } from "./parts";

function plain(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

async function search(q: string): Promise<StoredNote[]> {
  const all = (await db().notes.orderBy("createdAt").reverse().toArray()) as StoredNote[];
  if (!q.trim()) return all.slice(0, 60);
  const t = plain(q.trim());
  return all.filter((n) => n.payload.zh.includes(q.trim()) || plain(n.payload.en).includes(t) || plain(n.payload.pinyin ?? "").replace(/\s/g, "").includes(t.replace(/\s/g, "")) || n.tags.some((g) => g.toLowerCase() === t)).slice(0, 100);
}

export function NoteBrowser() {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q);
  const { data = [], isLoading } = useQuery({ queryKey: ["notes", dq], queryFn: () => search(dq) });
  const [open, setOpen] = useState<StoredNote | null>(null);
  const total = useQuery({ queryKey: ["notes-count"], queryFn: () => db().notes.count() });

  return (
    <div className="space-y-3">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search 汉字, pinyin or English" aria-label="Search notes" className="min-h-12 w-full rounded-2xl border-2 border-line bg-paper px-4 text-lg outline-none focus:border-accent" />
      <p className="text-sm text-ink-soft">{isLoading ? "Searching…" : `${data.length} shown · ${total.data ?? 0} notes in total`}</p>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-paper">
        {data.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => setOpen(n)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-canvas">
              <span lang="zh-CN" className="zh min-w-0 max-w-[60%] shrink-0 truncate text-xl">{n.payload.zh}</span>
              <span className="min-w-0 flex-1 truncate text-base text-ink">{n.payload.en}</span>
              <Chip tone="neutral" className="shrink-0 text-xs">{n.kind}</Chip>
            </button>
          </li>
        ))}
      </ul>
      {open && <NoteSheet note={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function NoteSheet({ note, onClose }: { note: StoredNote; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: cards = [] } = useQuery({ queryKey: ["note-cards", note.id], queryFn: () => db().cards.where("noteId").equals(note.id).toArray() });
  const toggle = async (c: LocalCard) => {
    await setSuspended(c, !c.suspended);
    await qc.invalidateQueries({ queryKey: ["note-cards", note.id] });
  };
  const now = new Date();
  return (
    <Sheet open onClose={onClose} title={<span className="zh text-2xl">{note.payload.zh}</span>}>
      <div className="space-y-3">
        <CardBack note={note} />
        <ul className="space-y-2">
          {cards.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-xl border border-line p-2">
              <span className="flex-1 text-base font-semibold">{TYPE_LABEL[c.cardType]}</span>
              <span className="text-sm text-ink-soft">{c.fsrs.state === 0 ? "new" : new Date(c.due) <= now ? "due" : `in ${intervalLabel(now, new Date(c.due))}`}</span>
              {c.leech && <Chip tone="red">leech</Chip>}
              <button type="button" onClick={() => void toggle(c)} className="min-h-11 rounded-xl border border-line px-3 text-sm font-semibold">{c.suspended ? "Resume" : "Suspend"}</button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
