/**
 * Authored placement content (spec 6.1 placement, steps b-e). All lines are original,
 * short and everyday, so the check feels like the app, not an exam. Every question
 * carries its "why": the exact phrase that answers it and what it means, shown the
 * instant he answers (design principle 1: feedback with the why, never a bare score).
 *
 * Difficulty ladder for listening: B1− (one contrast, 本来想…可是…), B1 (inference
 * from two numbers), B1+ (不在于…而在于… and 就算…也…, the kind of structure his
 * production needs). The reading sits at about B1 with a few HSK 5 words he can tap.
 */

export type Choice = { id: string; en: string };

export type McqItem = {
  id: string;
  zh: string; // the clip (listening) or the passage (reading)
  en: string; // English translation, revealed after answering
  question: string;
  choices: Choice[];
  answer: string; // choice id
  why: string; // the evidence, quoted from the text
  keyPhrase: string; // highlighted in the transcript reveal
};

export type ListeningClip = McqItem & { difficulty: "B1-" | "B1" | "B1+"; voice: string; rate: number };

export const LISTENING: ListeningClip[] = [
  {
    id: "L1",
    difficulty: "B1-",
    voice: "zh-CN-YunxiNeural",
    rate: 0.95,
    zh: "我本来想周六去爬山，可是天气预报说要下大雨，所以我们改成去看电影了。",
    en: "I'd planned to go hiking on Saturday, but the forecast said heavy rain, so we switched to seeing a film.",
    question: "What did they end up doing on Saturday?",
    choices: [
      { id: "a", en: "Went hiking in the rain" },
      { id: "b", en: "Went to see a film" },
      { id: "c", en: "Stayed home and checked the weather" },
      { id: "d", en: "Went shopping instead" },
    ],
    answer: "b",
    why: "本来想… \"had planned to…\", then 改成去看电影了 \"switched to seeing a film\". 本来 flags a plan that didn't happen.",
    keyPhrase: "改成去看电影",
  },
  {
    id: "L2",
    difficulty: "B1",
    voice: "zh-CN-YunjianNeural",
    rate: 1,
    zh: "师傅，麻烦您开快一点儿。我八点的火车，现在已经七点半了，要是赶不上，就得等到明天早上了。",
    en: "Driver, could you go a bit faster please? My train's at eight and it's already half seven. If I miss it, I'll have to wait until tomorrow morning.",
    question: "Why is the speaker in a hurry?",
    choices: [
      { id: "a", en: "Their train leaves in about 30 minutes" },
      { id: "b", en: "They're late for an 8 o'clock meeting" },
      { id: "c", en: "The driver took a wrong turn" },
      { id: "d", en: "Their flight was moved to tomorrow" },
    ],
    answer: "a",
    why: "八点的火车 \"an eight o'clock train\" + 已经七点半了 \"already 7:30\"; 赶不上 means \"not make it in time\".",
    keyPhrase: "八点的火车",
  },
  {
    id: "L3",
    difficulty: "B1+",
    voice: "zh-CN-YunyangNeural",
    rate: 1.05,
    zh: "说实话，这个项目的问题不在于预算，而在于时间。就算老板再给我们一百万，下个月也做不完。",
    en: "Honestly, this project's problem isn't the budget, it's time. Even if the boss gave us another million, we couldn't finish it next month.",
    question: "What does the speaker say the real problem is?",
    choices: [
      { id: "a", en: "Not enough money" },
      { id: "b", en: "Not enough time" },
      { id: "c", en: "The boss won't approve it" },
      { id: "d", en: "Not enough staff" },
    ],
    answer: "b",
    why: "不在于预算，而在于时间: \"lies not in the budget but in time\". 就算…也… \"even if… still\" rules out money as the fix.",
    keyPhrase: "而在于时间",
  },
];

export type ReadingQuestion = Omit<McqItem, "zh" | "en">;

export const READING = {
  id: "R1",
  title: "老周的老家",
  zh: "老周的老家在一个小城，离上海大概两个小时。城不大，可是很热闹。每天早上，街口的早点摊一开门，就排起了长队。老周的爸爸最爱吃那儿的烧饼，他常说，外面的烧饼再贵，也没有家门口的香。每次老周回家，他妈妈都会提前一个星期开始准备，做一大桌子菜，好像要请全城的人吃饭一样。",
  en: "Lao Zhou's hometown is a small city about two hours from Shanghai. It isn't big, but it's lively. Every morning, the moment the breakfast stall at the corner opens, a long queue forms. Lao Zhou's dad loves the sesame flatbreads there most; he often says that however expensive the ones elsewhere are, none smell as good as the ones by his door. Every time Lao Zhou goes home, his mum starts preparing a week early and cooks a huge table of dishes, as if she were feeding the whole town.",
  questions: [
    {
      id: "R1a",
      question: "What does Lao Zhou's father think of the flatbreads elsewhere?",
      choices: [
        { id: "a", en: "They're better because they're more expensive" },
        { id: "b", en: "However pricey, they're not as good as the local ones" },
        { id: "c", en: "He's never tried them" },
        { id: "d", en: "They're cheaper and just as good" },
      ],
      answer: "b",
      why: "外面的烧饼再贵，也没有家门口的香: 再…也… \"however… still\", and A 没有 B 香 \"A isn't as good as B\".",
      keyPhrase: "再贵，也没有家门口的香",
    },
    {
      id: "R1b",
      question: "What does his mother do when he comes home?",
      choices: [
        { id: "a", en: "Takes him out to the breakfast stall" },
        { id: "b", en: "Invites the whole town to dinner" },
        { id: "c", en: "Starts preparing a week ahead and cooks a feast" },
        { id: "d", en: "Queues for flatbreads every morning" },
      ],
      answer: "c",
      why: "提前一个星期开始准备 \"starts preparing a week early\"; 好像要请全城的人 is 好像…一样 \"as if\", not a real invitation.",
      keyPhrase: "提前一个星期开始准备",
    },
  ] satisfies ReadingQuestion[],
};

export type SpeakingPrompt = { id: "weekend" | "hometown"; zh: string; en: string; hint: string };

/** {partnerName} is filled from the profile (never a hard-coded person). */
export const SPEAKING_PROMPTS: SpeakingPrompt[] = [
  { id: "weekend", zh: "说说你的周末吧：做了什么？跟谁？感觉怎么样？", en: "Tell me about your weekend: what you did, who with, how it was.", hint: "Aim for 4-6 sentences. Try to link them: 因为…所以…, 虽然…但是…, 然后…" },
  { id: "hometown", zh: "介绍一下{partnerName}的老家吧：在哪儿？是什么样的地方？", en: "Describe {partnerName}'s hometown: where it is, what kind of place it is.", hint: "Aim for 4-6 sentences: where, how big, what it's known for, what you like about it." },
];

export const SPEAKING_SECONDS = 60;

/**
 * Read-aloud sentences for the accent baseline, each aimed at a known weak spot (spec
 * learner profile): third-tone chains and the half third, neutral tones, -n vs -ng,
 * ü and unaspirated b/d/g. Short, so a take is under 5 seconds.
 */
export const READ_ALOUD: { id: string; zh: string; en: string; focus: string }[] = [
  { id: "A1", zh: "我想买两本好书。", en: "I want to buy two good books.", focus: "Third-tone chain: 我想买 changes to 2-2-3, and 两本好 needs half thirds." },
  { id: "A2", zh: "朋友们都喜欢听他唱歌。", en: "His friends all love hearing him sing.", focus: "Neutral tones (们, 欢) and -ng endings (朋, 听, 唱)." },
  { id: "A3", zh: "别着急，明天我们去银行问问。", en: "Don't worry, we'll ask at the bank tomorrow.", focus: "Unaspirated b in 别, ü in 去, -n vs -ng in 银行, light second 问." },
];
