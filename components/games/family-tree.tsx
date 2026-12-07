"use client";
/** Family Tree (story mini-game): match each kinship term to its place on the tree. */
import { useMemo } from "react";
import { McqGame, arr, shuffle, type GameProps } from "./kit";

const DEFAULT = [
  { term: "奶奶", en: "father's mother" }, { term: "外婆", en: "mother's mother" }, { term: "舅舅", en: "mother's brother" },
  { term: "叔叔", en: "father's younger brother" }, { term: "姑姑", en: "father's sister" }, { term: "阿姨", en: "mother's sister" },
];

export default function FamilyTree({ config, onDone }: GameProps) {
  const rel = arr<{ term?: string; en?: string }>(config.relations).filter((r) => r.term && r.en) as { term: string; en: string }[];
  const relations = rel.length >= 3 ? rel : DEFAULT;
  const questions = useMemo(() => relations.map((r) => ({
    prompt: <span>Your partner’s <b>{r.en}</b> is called…</span>,
    zhOptions: true,
    options: [r, ...shuffle(relations.filter((x) => x.term !== r.term)).slice(0, 3)].map((o) => ({ label: o.term, correct: o.term === r.term, why: `${o.term} = ${o.en}` })),
    missed: { zh: r.term, en: r.en, why: `${r.term} is your partner's ${r.en}.` },
  })), [relations]);
  return <McqGame game="family_tree" title="Family Tree" emoji="🌳" questions={questions} seconds={75} onDone={onDone}
    intro={<p className="text-base text-ink-soft">Mum’s side and Dad’s side have different words. Tap the right term; you’ll hear it after.</p>} />;
}
