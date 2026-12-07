/**
 * Builds the offline dictionary data Primer ships with:
 *
 *  - data/lexicon/hsk30.json       HSK 3.0 word list (11k words) with level, pinyin and a
 *                                   short CC-CEDICT gloss. Loaded in the browser by the
 *                                   Pleco triage ("Sort the Pile") and level estimation.
 *  - data/lexicon/cedict-lite.json  A trimmed CC-CEDICT: simplified → { p, e, h?, t? } for
 *                                   HSK words plus common everyday words of ≤ 4 characters.
 *                                   Loaded lazily on the server by server/lexicon.ts for
 *                                   tap-to-define.
 *
 * Sources (both free to redistribute; see data/lexicon/LICENSES.md):
 *  - CC-CEDICT (CC BY-SA 4.0) from MDBG
 *  - ivankra/hsk30 (MIT), the cleaned HSK 3.0 list ("expanded" variant: one row per variant)
 *
 * Usage: npm run data:lexicon            (downloads, caches in the OS temp dir)
 *        npm run data:lexicon -- --fresh (ignore the download cache)
 *
 * Why "lite": the full CEDICT JSON is ~15 MB. Ivan's phone never needs rare proper
 * nouns or classical variants, and the server cold start should stay fast, so we keep
 * only what a B1→B2 learner will meet and cap the file at roughly 4 MB.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { numberedToMarks } from "../lib/zh/text";

const CEDICT_URL = "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz";
const HSK_URL = "https://raw.githubusercontent.com/ivankra/hsk30/master/hsk30-expanded.csv";
const OUT_DIR = path.resolve(import.meta.dirname, "..", "data", "lexicon");
const CACHE_DIR = path.join(os.tmpdir(), "primer-lexicon-cache");
const MAX_BYTES = 4_200_000;
const fresh = process.argv.includes("--fresh");

async function download(url: string, file: string): Promise<Buffer> {
  const cached = path.join(CACHE_DIR, file);
  if (!fresh && fs.existsSync(cached)) return fs.readFileSync(cached);
  console.log(`downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(cached, buf);
  return buf;
}

type CedictEntry = { trad: string; simp: string; pinyinNum: string; senses: string[] };

/** Parse one CEDICT line: `傳統 传统 [chuan2 tong3] /tradition/traditional/`. */
function parseCedictLine(line: string): CedictEntry | null {
  const m = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/.exec(line);
  if (!m) return null;
  return { trad: m[1]!, simp: m[2]!, pinyinNum: m[3]!, senses: m[4]!.split("/").filter(Boolean) };
}

/** Numbered CEDICT pinyin → compact tone-marked pinyin ("ai4 hao4" → "àihào"), the Pleco/HSK style. */
export function cedictPinyin(num: string): string {
  const syls = num.split(/\s+/).filter(Boolean).map((s) => numberedToMarks(s));
  // Insert an apostrophe before a syllable starting with a vowel (xī'ān), as standard pinyin does.
  return syls.reduce((acc, s, i) => acc + (i > 0 && /^[aeoāáǎàēéěèōóǒò]/i.test(s) ? "'" : "") + s, "");
}

// Senses that are noise for a learner: classifiers (shown separately in good dictionaries,
// but our UI has no slot), cross-references and variant pointers.
const NOISE = [/^CL:/, /^(old |archaic |Japanese |)variant of /i, /^see [^ ]+\[/i, /^also written /i, /^used in /i, /^erhua variant/i];

function cleanSenses(senses: string[]): string[] {
  const kept = senses.filter((s) => !NOISE.some((r) => r.test(s)));
  // "surname Li" is the first sense of many characters; push it to the back unless it's all we have.
  const nonSurname = kept.filter((s) => !/^surname /i.test(s));
  const out = nonSurname.length > 0 ? nonSurname : kept;
  // Shorten the embedded "word[pin1 yin1]" references CEDICT uses: keep just the word.
  return out.map((s) => s.replace(/([\p{Script=Han}|]+)\[[^\]]+\]/gu, (_m, w: string) => w.split("|").pop() ?? w).trim()).filter(Boolean);
}

/**
 * First N sense parts joined, trimmed to a max length on a part boundary where possible.
 * Current CEDICT packs related meanings into one slash-sense with "; ", so we split on
 * both separators and count parts, which keeps short glosses really short.
 */
function gloss(senses: string[], n: number, max: number): string {
  const parts = senses.flatMap((s) => s.split(/;\s+/)).map((s) => s.replace(/\s*\(CL:[^)]*\)/g, "").trim()).filter((s) => s && !/^CL:/.test(s));
  let out = "";
  for (const s of parts.slice(0, n)) {
    const next = out ? `${out}; ${s}` : s;
    if (next.length > max && out) break;
    out = next;
  }
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

const HAN_ONLY = /^\p{Script=Han}+$/u;

/** Heuristic "is this an everyday word?" for non-HSK entries (CEDICT has no frequency data). */
function isCommonish(e: CedictEntry, senses: string[], hskChars: Set<string>): boolean {
  if (!HAN_ONLY.test(e.simp) || [...e.simp].length > 4) return false;
  if (/^[A-Z]/.test(e.pinyinNum)) return false; // proper nouns: places, people, brands
  if (senses.length === 0) return false;
  if (senses.every((s) => /\((archaic|old|classical|literary|Cantonese|Taiwan|Tw|dialect|Buddhism|botany|zoology|chemistry|medicine|TCM|physics|math|geology|anatomy)\)/i.test(s))) return false;
  // Every character must be a reasonably common one (in the 3,000-character HSK set).
  return [...e.simp].every((c) => hskChars.has(c));
}

async function main() {
  const [gz, hskCsv] = await Promise.all([download(CEDICT_URL, "cedict.txt.gz"), download(HSK_URL, "hsk30-expanded.csv")]);
  const cedictText = zlib.gunzipSync(gz).toString("utf8");

  // ---- CEDICT: group entries by simplified headword ----
  const bySimp = new Map<string, CedictEntry[]>();
  const byKey = new Map<string, CedictEntry>(); // "trad|simp[pinyin]" → entry (HSK file uses these keys)
  let cedictCount = 0;
  for (const line of cedictText.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const e = parseCedictLine(line);
    if (!e) continue;
    cedictCount++;
    const list = bySimp.get(e.simp) ?? [];
    list.push(e);
    bySimp.set(e.simp, list);
    byKey.set(`${e.trad}|${e.simp}[${e.pinyinNum}]`, e);
  }

  /** Pick the most learner-relevant reading: lowercase pinyin, most real senses. */
  function bestEntry(simp: string): CedictEntry | undefined {
    const list = bySimp.get(simp);
    if (!list) return undefined;
    return [...list].sort((a, b) => score(b) - score(a))[0];
    function score(e: CedictEntry) {
      return (/^[a-z]/.test(e.pinyinNum) ? 100 : 0) + cleanSenses(e.senses).length;
    }
  }

  // ---- HSK 3.0 ----
  type HskRow = { zh: string; trad: string; pinyin: string; level: number; cedictKey: string; example: boolean };
  const lines = hskCsv.toString("utf8").split(/\r?\n/).filter(Boolean);
  const header = lines[0]!.split(",");
  const col = (name: string) => header.indexOf(name);
  const rows: HskRow[] = [];
  for (const line of lines.slice(1)) {
    const f = line.split(","); // the expanded file has no quoted fields (checked)
    const lvl = f[col("Level")]!;
    rows.push({
      zh: f[col("Simplified")]!,
      trad: f[col("Traditional")]!,
      pinyin: f[col("Pinyin")]!,
      level: lvl === "7-9" ? 7 : Number(lvl),
      cedictKey: (f[col("CEDICT")] ?? "").split("/")[0] ?? "",
      example: (f[col("Example")] ?? "") !== "",
    });
  }

  const hskChars = new Set<string>();
  const hskOut: { zh: string; pinyin: string; hsk: number; en: string }[] = [];
  const hskLevel = new Map<string, number>();
  for (const r of rows) {
    if (r.example || !HAN_ONLY.test(r.zh)) continue; // "第二" is only an example of 第
    for (const c of r.zh) hskChars.add(c);
    if (hskLevel.has(r.zh)) continue; // same word listed twice (two senses): keep the lowest level
    hskLevel.set(r.zh, r.level);
    const entry = byKey.get(r.cedictKey) ?? bestEntry(r.zh);
    const senses = entry ? cleanSenses(entry.senses) : [];
    hskOut.push({ zh: r.zh, pinyin: r.pinyin, hsk: r.level, en: gloss(senses, 3, 48) });
  }

  // ---- cedict-lite ----
  type Lite = { p: string; e: string; h?: number; t?: string };
  const lite: Record<string, Lite> = {};
  const add = (simp: string, entry: CedictEntry, h?: number) => {
    const senses = cleanSenses(entry.senses);
    if (senses.length === 0) return;
    const v: Lite = { p: cedictPinyin(entry.pinyinNum), e: gloss(senses, 5, 90) };
    if (h) v.h = h;
    if (entry.trad !== simp) v.t = entry.trad;
    lite[simp] = v;
  };
  // 1) every HSK word (using the exact CEDICT reading the HSK list points at)
  for (const r of rows) {
    if (r.example || !HAN_ONLY.test(r.zh) || lite[r.zh]) continue;
    const entry = byKey.get(r.cedictKey) ?? bestEntry(r.zh);
    if (entry) add(r.zh, entry, hskLevel.get(r.zh));
  }
  // 2) common non-HSK words, shortest first (shorter words are more frequent), until the size cap.
  const candidates = [...bySimp.keys()].filter((s) => !lite[s]).sort((a, b) => [...a].length - [...b].length || a.localeCompare(b));
  let bytes = Buffer.byteLength(JSON.stringify(lite));
  let extra = 0;
  for (const simp of candidates) {
    const entry = bestEntry(simp);
    if (!entry || !isCommonish(entry, cleanSenses(entry.senses), hskChars)) continue;
    add(simp, entry);
    const v = lite[simp];
    if (!v) continue;
    bytes += Buffer.byteLength(JSON.stringify({ [simp]: v })) ;
    extra++;
    if (bytes > MAX_BYTES) { delete lite[simp]; extra--; break; }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  // One entry per line keeps diffs readable when the data is rebuilt.
  fs.writeFileSync(path.join(OUT_DIR, "hsk30.json"), `[\n${hskOut.map((w) => JSON.stringify(w)).join(",\n")}\n]\n`);
  fs.writeFileSync(path.join(OUT_DIR, "cedict-lite.json"), `{\n${Object.entries(lite).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`);

  const perLevel: Record<number, number> = {};
  for (const w of hskOut) perLevel[w.hsk] = (perLevel[w.hsk] ?? 0) + 1;
  const size = (f: string) => `${(fs.statSync(path.join(OUT_DIR, f)).size / 1e6).toFixed(2)} MB`;
  console.log(`CEDICT entries parsed: ${cedictCount}`);
  console.log(`hsk30.json: ${hskOut.length} words ${JSON.stringify(perLevel)} (${size("hsk30.json")}); missing gloss: ${hskOut.filter((w) => !w.en).length}`);
  console.log(`cedict-lite.json: ${Object.keys(lite).length} entries (${extra} non-HSK) (${size("cedict-lite.json")})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
