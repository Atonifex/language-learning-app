"use client";
/**
 * The Arcade (spec 6.5): every mini-game, playable without a story. Each tap picks a
 * random config from the game's pool (authored story challenges plus configs built
 * from the curriculum packs, patterns and fast-speech library), so replays vary.
 * Results flow to cards and the error log exactly as they do inside stories.
 */
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import type { GameId } from "@/lib/schemas";
import { getProfile } from "@/lib/local/profile";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { DIALS } from "@/lib/story/difficulty";
import { useUi } from "@/lib/store/ui";
import { GAMES, GameHost } from "./registry";
import type { GameResult } from "./kit";

type Pools = Partial<Record<GameId, Record<string, unknown>[]>>;
/** Random pick lives outside the component: only ever called from a tap handler. */
const pick = <T,>(xs: T[]): T | undefined => xs[Math.floor(Math.random() * xs.length)];

const ORDER: GameId[] = ["tone_sniper", "menu_rush", "say_it_like_a_local", "speed_decoder", "sentence_forge", "upgrade_it", "shadow_chase", "haggle", "directions_dash", "gist_grab", "toast_master", "debate_corner", "retell", "phone_call", "chengyu_duel", "family_tree", "forms_of_address", "slang_decode", "accent_listening"];

export function Arcade({ pools }: { pools: Pools }) {
  const lang = useUi((s) => s.lang) === "es" ? "es" : "zh";
  const [names, setNames] = useState({ partnerName: "小雨", learnerName: "Ivan" });
  const [playing, setPlaying] = useState<{ id: GameId; config: Record<string, unknown>; n: number } | null>(null);
  const [last, setLast] = useState<GameResult | null>(null);
  useEffect(() => { void getProfile().then((p) => setNames({ partnerName: p.partnerName || "小雨", learnerName: p.displayName || "Ivan" })).catch(() => undefined); }, []);

  const play = (id: GameId) => {
    const pool = pools[id] ?? [];
    const config = pick(pool) ?? {};
    setLast(null);
    setPlaying((p) => ({ id, config, n: (p?.n ?? 0) + 1 }));
    window.scrollTo({ top: 0 });
  };

  if (playing) {
    const meta = GAMES[playing.id];
    const from = typeof playing.config._from === "string" ? playing.config._from : null;
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setPlaying(null)} className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Arcade</button>
        {from && <p className="text-sm text-ink-soft">From: {from}</p>}
        {!last ? (
          <GameHost key={playing.n} game={playing.id} config={playing.config} names={names} lang={lang} dial={DIALS["B1+"]} onDone={setLast} />
        ) : (
          <Card className="space-y-3 p-4 text-center">
            <div className="text-4xl" aria-hidden>{last.passed ? "🏆" : "💪"}</div>
            <div className="text-lg font-bold">{meta.title}: {Math.round(last.score * 100)}%</div>
            <p className="text-base">{last.missed.length ? `${last.missed.length} item${last.missed.length > 1 ? "s" : ""} went to your cards for review.` : "Clean run."}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => play(playing.id)}>Play again</Button>
              <Button variant="secondary" onClick={() => setPlaying(null)}>All games</Button>
            </div>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="arcade">
      <h1 className="text-2xl font-extrabold">Arcade</h1>
      <p className="text-base">Quick games, 90 seconds or less. Every miss becomes a card.</p>
      <div className="grid grid-cols-2 gap-2">
        {ORDER.map((id) => {
          const g = GAMES[id];
          const n = pools[id]?.length ?? 0;
          return (
            <button key={id} type="button" onClick={() => play(id)} data-testid={`arcade-${id}`}
              className={clsx("min-h-28 rounded-3xl border border-line bg-paper p-3 text-left shadow-sm transition active:scale-[0.98]")}>
              <div className="text-3xl" aria-hidden>{g.emoji}</div>
              <div className="font-extrabold">{g.title}</div>
              <div className="text-sm text-ink-soft">{g.blurb}</div>
              <div className="mt-1 flex flex-wrap gap-1"><Chip tone="blue" className="whitespace-nowrap">{g.skill}</Chip>{n > 1 && <Chip tone="neutral" className="whitespace-nowrap">{n} sets</Chip>}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
