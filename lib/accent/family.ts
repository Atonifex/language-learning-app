/**
 * Family-accent listening (spec 6.7, recognition only, never trained for production).
 * The partner's family (small town in eastern Anhui) speaks mostly standard Mandarin
 * with two features worth decoding by ear:
 *  - n/l merger: n- is often said as l- (牛奶 niúnǎi → liúlǎi),
 *  - -eng heard as -en (生日 shēngrì → shēnrì); -ing → -in tends to travel with it.
 *
 * Each item stores the standard word and the accented pronunciation as Azure SAPI
 * phonemes (pinyin + tone digit, e.g. "liu 2 lai 3"), which the allowlisted SSML route
 * wraps in <phoneme alphabet="sapi">. In mock mode there is no SSML voice, so the
 * browser voice reads `respell`: real characters that sound like the accented form
 * (tones may be off; the initial/final is what matters here).
 *
 * `trap` is a real word the accented form collides with, used as a distractor so the
 * quiz trains "context tells me it's 脑子, not 老子".
 */
export type FamilyFeature = "n_l" | "eng_en";

export type FamilyItem = {
  id: string;
  zh: string; // standard word
  pinyin: string; // standard pinyin
  en: string;
  accented: string; // accented pinyin for display
  sapi: string; // accented pronunciation, SAPI phonemes
  respell: string; // characters a browser voice can read to approximate the accent
  features: FamilyFeature[];
  trap?: { zh: string; en: string };
  context?: string; // a typical family sentence where you'd hear it
};

export const FAMILY_ITEMS: FamilyItem[] = [
  { id: "fa-niunai", zh: "牛奶", pinyin: "niúnǎi", en: "milk", accented: "liúlǎi", sapi: "liu 2 lai 3", respell: "刘来", features: ["n_l"], context: "早上喝点牛奶吧。" },
  { id: "fa-nanren", zh: "男人", pinyin: "nánrén", en: "man", accented: "lánrén", sapi: "lan 2 ren 2", respell: "蓝人", features: ["n_l"], context: "男人要多吃点！" },
  { id: "fa-ni", zh: "你好", pinyin: "nǐ hǎo", en: "hello", accented: "lí hǎo", sapi: "li 2 hao 3", respell: "离好", features: ["n_l"] },
  { id: "fa-naozi", zh: "脑子", pinyin: "nǎozi", en: "brain, head", accented: "lǎozi", sapi: "lao 3 zi 5", respell: "老子", features: ["n_l"], trap: { zh: "老子", en: "'yours truly' (rude); Laozi" }, context: "这孩子脑子真好使。" },
  { id: "fa-nan", zh: "很难", pinyin: "hěn nán", en: "very hard", accented: "hěn lán", sapi: "hen 3 lan 2", respell: "很蓝", features: ["n_l"], trap: { zh: "很蓝", en: "very blue" } },
  { id: "fa-guonian", zh: "过年", pinyin: "guònián", en: "Spring Festival, New Year", accented: "guòlián", sapi: "guo 4 lian 2", respell: "过连", features: ["n_l"], context: "过年回来吗？" },
  { id: "fa-nver", zh: "女儿", pinyin: "nǚ'ér", en: "daughter", accented: "lǚ'ér", sapi: "lv 3 er 2", respell: "旅儿", features: ["n_l"] },
  { id: "fa-nongcun", zh: "农村", pinyin: "nóngcūn", en: "countryside", accented: "lóngcūn", sapi: "long 2 cun 1", respell: "龙村", features: ["n_l"] },
  { id: "fa-nali", zh: "哪里", pinyin: "nǎlǐ", en: "where", accented: "lálǐ", sapi: "la 2 li 3", respell: "拉里", features: ["n_l"] },
  { id: "fa-shengri", zh: "生日", pinyin: "shēngrì", en: "birthday", accented: "shēnrì", sapi: "shen 1 ri 4", respell: "身日", features: ["eng_en"], context: "奶奶八十大寿，生日快乐！" },
  { id: "fa-pengyou", zh: "朋友", pinyin: "péngyou", en: "friend", accented: "pényou", sapi: "pen 2 you 5", respell: "盆友", features: ["eng_en"] },
  { id: "fa-chengshi", zh: "城市", pinyin: "chéngshì", en: "city", accented: "chénshì", sapi: "chen 2 shi 4", respell: "陈氏", features: ["eng_en"], trap: { zh: "陈氏", en: "the Chen family" } },
  { id: "fa-shengyin", zh: "声音", pinyin: "shēngyīn", en: "voice, sound", accented: "shēnyīn", sapi: "shen 1 yin 1", respell: "身音", features: ["eng_en"] },
  { id: "fa-zhengzai", zh: "正在", pinyin: "zhèngzài", en: "in the middle of (doing)", accented: "zhènzài", sapi: "zhen 4 zai 4", respell: "镇在", features: ["eng_en"] },
  { id: "fa-fengjing", zh: "风景", pinyin: "fēngjǐng", en: "scenery", accented: "fēnjǐn", sapi: "fen 1 jin 3", respell: "分紧", features: ["eng_en"] },
  { id: "fa-xingqi", zh: "星期", pinyin: "xīngqī", en: "week", accented: "xīnqī", sapi: "xin 1 qi 1", respell: "新期", features: ["eng_en"], trap: { zh: "新期", en: "new issue" } },
  { id: "fa-nanjing", zh: "南京", pinyin: "Nánjīng", en: "Nanjing", accented: "Lánjīn", sapi: "lan 2 jin 1", respell: "兰金", features: ["n_l", "eng_en"] },
  { id: "fa-buneng", zh: "不能", pinyin: "bù néng", en: "can't", accented: "bù lén", sapi: "bu 4 len 2", respell: "不仑", features: ["n_l", "eng_en"], trap: { zh: "不冷", en: "not cold" } },
];

export function getFamilyItem(id: string): FamilyItem | undefined {
  return FAMILY_ITEMS.find((i) => i.id === id);
}

export function featureLabel(f: FamilyFeature): string {
  return f === "n_l" ? "n → l" : "-eng → -en";
}

/**
 * Four answer options: the standard word, its trap (if any), and other items' words
 * (preferring the same feature so the options sound plausible). Deterministic per seed.
 */
export function familyOptions(item: FamilyItem, seed = 0): { zh: string; en: string; correct: boolean }[] {
  const others = FAMILY_ITEMS.filter((i) => i.id !== item.id)
    .sort((a, b) => Number(b.features[0] === item.features[0]) - Number(a.features[0] === item.features[0]) || ((a.id.length * 31 + seed) % 7) - ((b.id.length * 31 + seed) % 7));
  const opts = [{ zh: item.zh, en: item.en, correct: true }];
  if (item.trap) opts.push({ ...item.trap, correct: false });
  for (const o of others) {
    if (opts.length >= 4) break;
    if (!opts.some((x) => x.zh === o.zh)) opts.push({ zh: o.zh, en: o.en, correct: false });
  }
  // Rotate so the right answer isn't always first.
  const k = (seed + item.id.length) % opts.length;
  return [...opts.slice(k), ...opts.slice(0, k)];
}
