"use client";
/**
 * Step 1: pick the Pleco export (.xml or .txt), parse it in the browser (nothing is
 * uploaded: the file and its Pleco definitions stay on the phone), show what's in it,
 * then store it in the local lexicon.
 */
import { useRef, useState } from "react";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { parsePleco, type ParseResult } from "@/lib/pleco/parse";

export function UploadStep({ onImport, busy }: { onImport: (r: ParseResult, fileName: string) => void; busy: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<{ r: ParseResult; name: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string>();

  const onFile = async (f: File) => {
    setError(undefined);
    setReading(true);
    // Let the "Reading…" state paint before the (≤ 1 s) parse blocks the main thread.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const r = parsePleco(await f.arrayBuffer());
      if (r.cards.length === 0) setError("No flashcards found. In Pleco: Import/Export → Export Cards, as XML or text.");
      else setParsed({ r, name: f.name });
    } catch {
      setError("Couldn't read that file. Is it a Pleco flashcard export (.xml or .txt)?");
    } finally {
      setReading(false);
    }
  };

  const s = parsed?.r.stats;
  const hsk = s ? Object.entries(s.hskLevels).filter(([k]) => k !== "none").sort() : [];
  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h2 className="text-xl font-extrabold">Sort the Pile</h2>
        <p className="text-base text-ink">Bring your old Pleco flashcards. Primer estimates what you already know with a 40-word quiz, then you swipe through only the words worth deciding on.</p>
        <p className="text-sm text-ink-soft">The file is read on your phone and never uploaded.</p>
        <input ref={input} type="file" accept=".xml,.txt,text/xml,text/plain" className="sr-only" aria-label="Pleco export file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
        <Button size="lg" className="w-full" disabled={reading || busy} onClick={() => input.current?.click()}>{reading ? "Reading…" : parsed ? "Choose a different file" : "Choose Pleco export"}</Button>
        {error && <p className="rounded-xl bg-bad-tint p-3 text-base text-bad">{error}</p>}
      </Card>
      {parsed && s && (
        <Card className="space-y-3">
          <div className="text-lg font-bold">{s.cards.toLocaleString()} {s.cards === 1 ? "word" : "words"} in {parsed.name}</div>
          <div className="flex flex-wrap gap-2">
            {hsk.map(([lvl, n]) => <Chip key={lvl} tone="blue">HSK {lvl === "7" ? "7-9" : lvl}: {n}</Chip>)}
            {s.hskLevels.none ? <Chip tone="gold">Personal decks: {s.hskLevels.none}</Chip> : null}
          </div>
          <p className="text-base text-ink">{s.withHistory} with review history · {s.duplicates} duplicates merged{s.malformed ? ` · ${s.malformed} unreadable lines skipped` : ""}</p>
          <Button size="lg" className="w-full" disabled={busy} onClick={() => onImport(parsed.r, parsed.name)}>{busy ? "Saving to your phone…" : "Start the 40-word estimate"}</Button>
        </Card>
      )}
    </div>
  );
}
