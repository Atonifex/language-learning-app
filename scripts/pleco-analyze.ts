/**
 * Prints statistics about a Pleco export without printing any definitions (they come
 * from Pleco's licensed dictionaries and must never leave Ivan's machine).
 *
 * Usage: npm run pleco:analyze [-- path/to/export.xml]   (default: data/private/pleco-export.xml)
 *
 * Output: format, card counts, duplicates, malformed lines, counts per category, HSK
 * levels, review history summary, and how the file splits against the HSK 3.0 list.
 */
import fs from "node:fs";
import path from "node:path";
import { parsePleco } from "../lib/pleco/parse";

const file = process.argv[2] ?? path.resolve(import.meta.dirname, "..", "data", "private", "pleco-export.xml");
if (!fs.existsSync(file)) {
  console.error(`No file at ${file}`);
  process.exit(1);
}

const bytes = fs.readFileSync(file);
const t0 = performance.now();
const { cards, stats } = parsePleco(new Uint8Array(bytes));
const ms = Math.round(performance.now() - t0);

console.log(`file: ${path.basename(file)} (${(bytes.length / 1e6).toFixed(1)} MB), parsed in ${ms} ms`);
console.log(`format: ${stats.format}`);
console.log(`entries: ${stats.totalEntries}  unique cards: ${stats.cards}  duplicates merged: ${stats.duplicates}  malformed: ${stats.malformed}`);

console.log("\ncards per category:");
for (const [cat, n] of Object.entries(stats.categories).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(6)}  ${cat}`);

console.log("\nHSK 3.0 level (from categories):");
for (const [lvl, n] of Object.entries(stats.hskLevels).sort()) console.log(`  ${lvl === "7" ? "7-9" : lvl}: ${n}`);

const hist = cards.filter((c) => c.history && c.history.reviewed > 0);
const years: Record<string, number> = {};
let correct = 0, incorrect = 0, reviewed = 0;
for (const c of hist) {
  const h = c.history!;
  correct += h.correct; incorrect += h.incorrect; reviewed += h.reviewed;
  const y = h.lastReviewed?.slice(0, 4) ?? "unknown";
  years[y] = (years[y] ?? 0) + 1;
}
console.log(`\nreview history: ${hist.length} cards, ${reviewed} reviews, ${correct} correct / ${incorrect} incorrect`);
console.log(`  last reviewed by year: ${Object.entries(years).sort().map(([y, n]) => `${y}: ${n}`).join(", ")}`);
const strong = hist.filter((c) => c.history!.correct >= 2 && c.history!.incorrect === 0).length;
const weak = hist.filter((c) => c.history!.incorrect > c.history!.correct).length;
console.log(`  strong (≥2 correct, 0 wrong): ${strong}   weak (more wrong than right): ${weak}`);

const hskPath = path.resolve(import.meta.dirname, "..", "data", "lexicon", "hsk30.json");
if (fs.existsSync(hskPath)) {
  const hsk = new Map((JSON.parse(fs.readFileSync(hskPath, "utf8")) as { zh: string; hsk: number }[]).map((w) => [w.zh, w.hsk]));
  const inList = cards.filter((c) => hsk.has(c.simplified)).length;
  const mismatched = cards.filter((c) => c.hskLevel && hsk.get(c.simplified) && hsk.get(c.simplified) !== c.hskLevel).length;
  console.log(`\nagainst hsk30.json: ${inList} in the HSK 3.0 list, ${cards.length - inList} outside it; ${mismatched} with a different level than Pleco's category`);
}
const noDefn = cards.filter((c) => !c.defnShort).length;
console.log(`cards without a usable first sense: ${noDefn}`);
