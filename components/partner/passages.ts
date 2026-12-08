/**
 * Weekly accent-check passages (spec 6.10): Ivan reads 3 short passages, his partner
 * marks the 3 most foreign-sounding things. Original texts, each loaded with the
 * sounds he struggles with (half third tone, neutral tone, -n/-ng, ü, unaspirated
 * b/d/g) inside natural family and travel talk, so the check rehearses real life.
 */
export type Passage = { id: string; title: string; zh: string; en: string; focus: string };

export const PASSAGES: Passage[] = [
  { id: "p1", title: "见面打招呼", zh: "叔叔阿姨好！我是她的男朋友。路上有点儿堵，不好意思来晚了。这是我给你们带的一点儿小礼物，希望你们喜欢。", en: "Hello uncle and auntie! I'm her boyfriend. Sorry I'm late, the traffic was bad. Here's a little gift for you; I hope you like it.", focus: "neutral tone (的, 了, 们), half third (我是, 有点儿, 你们)" },
  { id: "p2", title: "在饭桌上", zh: "这个红烧鱼做得真好吃！阿姨，您的手艺比饭店还好。我已经吃得很饱了，真的吃不下了，谢谢您。", en: "This braised fish is delicious! Auntie, your cooking beats a restaurant. I'm really full, I can't eat any more, thank you.", focus: "-n/-ng (饭店, 红烧, 真的), unaspirated b/d (比, 饱, 得)" },
  { id: "p3", title: "聊工作", zh: "我在一家科技公司工作，主要负责产品设计。最近我们在做一个新项目，虽然很忙，但是我觉得挺有意思的。", en: "I work at a tech company, mainly on product design. Lately we're on a new project; it's busy but I find it quite interesting.", focus: "half third (主要, 我们, 我觉得), rhythm in a long sentence" },
  { id: "p4", title: "去旅游", zh: "下个月我们打算去成都玩儿，吃火锅、看熊猫。听说那边的人说话特别有意思，我想多学几句四川话。", en: "Next month we plan to go to Chengdu: hotpot and pandas. I hear people there talk in a really fun way; I want to learn a few phrases of Sichuanese.", focus: "ü-free contrasts (去, 句), -n/-ng (成都, 熊猫, 听说), erhua (玩儿)" },
  { id: "p5", title: "打电话", zh: "喂，妈，我们刚到。路上挺顺利的，就是高铁上人有点儿多。您别担心，晚上我们再给您打视频。", en: "Hello Mum, we just arrived. The trip went smoothly, just a lot of people on the train. Don't worry, we'll video-call you tonight.", focus: "fast speech (我们 → m'men), neutral tone (的, 了), unaspirated d/g (担心, 刚)" },
  { id: "p6", title: "表达意见", zh: "我理解你的意思，不过我觉得这件事不用太着急。咱们先想清楚，再决定也不迟。", en: "I get what you mean, but I don't think we need to rush this. Let's think it through first; deciding later isn't too late.", focus: "half third (理解, 也不), male register (咱们), rhythm" },
];

/** ISO-ish week key (Monday date, UTC) used to group one week's check. */
export function weekKey(d = new Date()): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}

/** Three passages for the week, rotating so consecutive weeks differ. */
export function passagesForWeek(week: string): Passage[] {
  const n = Math.floor(Date.parse(`${week}T00:00:00Z`) / (7 * 86_400_000));
  const start = ((n * 3) % PASSAGES.length + PASSAGES.length) % PASSAGES.length;
  return [0, 1, 2].map((i) => PASSAGES[(start + i) % PASSAGES.length]!);
}
