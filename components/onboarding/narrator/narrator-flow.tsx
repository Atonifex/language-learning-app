"use client";
/**
 * Step 1, Meet the Narrator (spec 6.1). 说书人 introduces himself in short spoken
 * Chinese lines with English support, then sets five things in quick,
 * conversation-style cards: partner name, ranked goals, daily minutes, pinyin mode
 * and the model voice. Target: under 3 minutes.
 *
 * Every card saves to the profile as soon as he moves on, and the card index plus the
 * draft go into the onboarding state, so closing the app mid-way resumes on the same
 * card with his answers. Each line reacts to the previous answer (his partner's name,
 * his top goal, his minutes), which is what makes it feel like a conversation and not
 * a settings form.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { getProfile, saveProfile } from "@/lib/local/profile";
import { speak } from "@/lib/audio/speak";
import { MODEL_VOICES, DEFAULT_MODEL_VOICE, isMaleVoice, voiceLabel } from "@/lib/accent/voices";
import { useUi } from "@/lib/store/ui";
import type { PinyinMode, Profile } from "@/lib/schemas";
import { NarratorSays, type Line } from "../narrator-says";
import { loadOnboarding, NARRATOR_CARDS, setNarratorCard, setStep, updateOnboarding, type NarratorDraft } from "../onboarding-state";
import { GoalRanker, GOAL_LABEL } from "./goal-ranker";

type Draft = Required<NarratorDraft>;
type GoalId = Draft["goals"][number];

const MINUTES = [5, 10, 15, 20] as const;
const PINYIN: { value: PinyinMode; label: string; note: string }[] = [
  { value: "off", label: "Off", note: "Characters only. Tap a word to define it." },
  { value: "tap", label: "On tap", note: "Pinyin when you tap a word (recommended)." },
  { value: "always", label: "Always", note: "Pinyin above every character." },
];
const PREVIEW_LINE = "你好，咱们今天聊点儿什么？";

const GOAL_REACTION: Record<GoalId, Line> = {
  family: { zh: "见家人排第一？好，那“叔叔阿姨好”我们要练到完美。", en: "Family first? Then we'll polish \"Hello, Uncle, Auntie\" until it's perfect." },
  travel: { zh: "旅行第一？成都的火锅、西藏的山，我都给你准备好了。", en: "Travel first? Chengdu hotpot and Tibetan mountains, coming right up." },
  business: { zh: "生意第一？那我们得学会怎么客气地说“不”。", en: "Business first? Then you'll learn to say \"no\" politely." },
  social_media: { zh: "社交媒体第一？那网上的新词儿，我教你。", en: "Social media first? I'll teach you the slang nobody puts in textbooks." },
  news: { zh: "新闻第一？很好，我们从标题开始。", en: "News first? Good, we'll start with headlines." },
};

const MINUTES_REACTION: Record<number, Line> = {
  5: { zh: "五分钟也行，地铁一站就够了。", en: "Five works: one subway stop." },
  10: { zh: "十分钟，一杯咖啡的时间。", en: "Ten minutes: one coffee's worth." },
  15: { zh: "十五分钟，刚好一个故事。", en: "Fifteen minutes: exactly one story." },
  20: { zh: "二十分钟？你是认真的，我喜欢。", en: "Twenty? You mean business. I like that." },
};

function lineFor(card: string, d: Draft): Line {
  switch (card) {
    case "hello":
      return { zh: "你好！我是说书人。从今天起，你的故事由我来讲。", en: "Hello! I'm the Narrator. From today on, I tell your story." };
    case "partner":
      return { zh: "先说最重要的人：你的另一半叫什么？", en: "First, the most important person: what's your partner's name?" };
    case "goals":
      return { zh: `${d.partnerName}，好名字，我记住了。你学中文最想用在哪儿？按顺序点一点。`, en: `${d.partnerName}. Lovely name, noted. What do you want Chinese for most? Tap them in order.` };
    case "minutes": {
      const r = GOAL_REACTION[d.goals[0] ?? "family"];
      return { zh: `${r.zh}每天给我几分钟？`, en: `${r.en} How many minutes a day can you give me?` };
    }
    case "pinyin": {
      const r = MINUTES_REACTION[d.dailyMinutes] ?? MINUTES_REACTION[15]!;
      return { zh: `${r.zh}拼音要不要？`, en: `${r.en} Do you want pinyin?` };
    }
    case "voice":
      return { zh: "你想跟谁学发音？", en: "Whose voice do you want to copy when you practise?" };
    default:
      return d.preferMale
        ? { zh: "男声，好。学说话，先学节奏。我都记住了。现在让我听听你的中文，五分钟左右。", en: "Male voice, good: rhythm first. I've got everything. Now let me hear your Chinese: about five minutes." }
        : { zh: "女声也行，不过我会提醒你别说得太“嗲”。现在让我听听你的中文，五分钟左右。", en: "A female voice works too, though I'll nudge you away from sounding too sweet. Now let me hear your Chinese: about five minutes." };
  }
}

function fromProfile(p: Profile, saved: NarratorDraft): Draft {
  return {
    partnerName: saved.partnerName ?? p.partnerName,
    goals: saved.goals ?? p.goals,
    dailyMinutes: saved.dailyMinutes ?? p.dailyMinutes,
    pinyinMode: saved.pinyinMode ?? p.pinyinMode,
    modelVoice: saved.modelVoice ?? p.voicePrefs.modelVoice,
    preferMale: saved.preferMale ?? p.voicePrefs.preferMale,
  };
}

/** The profile patch each card writes when he moves on. */
function patchFor(card: string, d: Draft, p: Profile): Partial<Profile> {
  switch (card) {
    case "partner": return { partnerName: d.partnerName.trim() || "小雨" };
    case "goals": return { goals: d.goals };
    case "minutes": return { dailyMinutes: d.dailyMinutes };
    case "pinyin": return { pinyinMode: d.pinyinMode };
    case "voice": return { voicePrefs: { ...p.voicePrefs, modelVoice: d.modelVoice, preferMale: d.preferMale } };
    default: return {};
  }
}

export function NarratorFlow() {
  const router = useRouter();
  const setPinyinMode = useUi((s) => s.setPinyinMode);
  const [card, setCard] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [spoken, setSpoken] = useState(false); // autoplay only after his first tap

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [s, p] = await Promise.all([loadOnboarding(), getProfile()]);
      if (!alive) return;
      setProfile(p);
      setDraft(fromProfile(p, s.narrator.draft));
      // Finished before? Open on the recap; "Change my answers" walks back through.
      setCard(s.steps.narrator === "done" ? NARRATOR_CARDS.length - 1 : s.narrator.card);
    })();
    return () => { alive = false; };
  }, []);

  const id = card === null ? "hello" : NARRATOR_CARDS[card]!;
  const line = useMemo(() => (draft ? lineFor(id, draft) : null), [id, draft]);

  if (card === null || !draft || !profile || !line) return <p className="py-10 text-center text-ink-soft">Loading…</p>;
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  const go = async (to: number) => {
    haptic();
    setSpoken(true);
    const patch = patchFor(id, draft, profile);
    if (Object.keys(patch).length) {
      const p = await saveProfile(patch);
      setProfile(p);
      if (patch.pinyinMode) setPinyinMode(patch.pinyinMode);
    }
    const last = to >= NARRATOR_CARDS.length - 1;
    await updateOnboarding((s) => {
      const next = setNarratorCard(s, to, draft);
      return last ? setStep(next, "narrator", "done") : next;
    });
    setCard(to);
  };

  const skipAll = async () => {
    haptic();
    await updateOnboarding((s) => setStep(s, "narrator", "skipped"));
    router.push("/onboarding");
  };

  const voices = draft.preferMale ? MODEL_VOICES.male : MODEL_VOICES.female;
  const isLast = card === NARRATOR_CARDS.length - 1;

  return (
    <div className="flex min-h-[calc(100dvh-5rem)] flex-col gap-4" data-testid="narrator-flow" data-card={id}>
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5" aria-label={`Card ${card + 1} of ${NARRATOR_CARDS.length}`}>
          {NARRATOR_CARDS.map((c, i) => <span key={c} className={clsx("h-2.5 w-6 rounded-full", i <= card ? "bg-accent" : "bg-line")} />)}
        </div>
        {!isLast && <Button variant="ghost" size="sm" onClick={() => void skipAll()} data-testid="skip-intro">Skip intro</Button>}
      </div>

      <NarratorSays key={id} line={line} autoPlay={spoken} pinyinMode={draft.pinyinMode}
        sub={id === "hello" ? "Five quick questions, then a short check-up. Under three minutes for this part, promise." : undefined} />

      <div className="flex-1 space-y-3">
        {id === "partner" && (
          <label className="block space-y-2">
            <span className="text-base font-semibold">Partner&apos;s name</span>
            <input value={draft.partnerName} onChange={(e) => set({ partnerName: e.target.value.slice(0, 16) })} maxLength={16} lang="zh-CN"
              className="zh min-h-12 w-full rounded-2xl border border-line bg-paper px-4 text-xl" data-testid="partner-name" />
            <span className="block text-base text-ink-soft">Used in stories and practice lines. Change it any time in Settings.</span>
          </label>
        )}

        {id === "goals" && <GoalRanker value={draft.goals} onChange={(goals) => set({ goals })} />}

        {id === "minutes" && (
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Daily minutes">
            {MINUTES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={draft.dailyMinutes === m} onClick={() => { haptic(); set({ dailyMinutes: m }); }}
                className={clsx("min-h-16 rounded-2xl border text-xl font-bold", draft.dailyMinutes === m ? "border-accent bg-accent text-white" : "border-line bg-paper text-ink")}
                data-testid={`minutes-${m}`}>
                {m} min{m === 15 ? " ★" : ""}
              </button>
            ))}
          </div>
        )}

        {id === "pinyin" && (
          <div className="space-y-3">
            <div className="grid gap-2" role="radiogroup" aria-label="Pinyin mode">
              {PINYIN.map((o) => (
                <button key={o.value} type="button" role="radio" aria-checked={draft.pinyinMode === o.value} onClick={() => { haptic(); set({ pinyinMode: o.value }); }}
                  className={clsx("min-h-12 rounded-2xl border px-4 py-2 text-left", draft.pinyinMode === o.value ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}
                  data-testid={`pinyin-${o.value}`}>
                  <span className="font-bold">{o.label}</span> <span className="text-base">· {o.note}</span>
                </button>
              ))}
            </div>
            <div className="rounded-2xl border border-line bg-paper p-3">
              <p className="mb-1 text-sm font-bold uppercase tracking-wide text-ink-soft">Preview</p>
              <ZhText text="我们明天去成都吃火锅。" pinyinMode={draft.pinyinMode} size="lg" />
            </div>
          </div>
        )}

        {id === "voice" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Model voice gender">
              {([true, false] as const).map((male) => (
                <button key={String(male)} type="button" role="radio" aria-checked={draft.preferMale === male}
                  onClick={() => { haptic(); set({ preferMale: male, modelVoice: male ? (isMaleVoice(draft.modelVoice) ? draft.modelVoice : DEFAULT_MODEL_VOICE) : MODEL_VOICES.female[0].id }); }}
                  className={clsx("min-h-16 rounded-2xl border px-3 text-lg font-bold", draft.preferMale === male ? "border-accent bg-accent text-white" : "border-line bg-paper text-ink")}
                  data-testid={`voice-${male ? "male" : "female"}`}>
                  {male ? "男声 Male" : "女声 Female"}
                </button>
              ))}
            </div>
            <p className="text-base text-ink">{draft.preferMale ? "Recommended: copying a male voice gives you male rhythm, fillers and register." : "Characters still speak in their own voices; this is the voice you imitate in drills."}</p>
            <ul className="space-y-2">
              {voices.map((v) => (
                <li key={v.id} className={clsx("flex items-center gap-2 rounded-2xl border p-2", draft.modelVoice === v.id ? "border-accent bg-accent-tint" : "border-line bg-paper")}>
                  <button type="button" className="min-h-11 flex-1 px-2 text-left" onClick={() => set({ modelVoice: v.id })} aria-pressed={draft.modelVoice === v.id}>
                    <span className="font-bold text-ink">{v.label}</span> <span className="text-base text-ink-soft">· {v.note}</span>
                  </button>
                  <button type="button" className="grid min-h-11 min-w-11 place-items-center rounded-full bg-paper text-lg" aria-label={`Preview ${v.label}`}
                    onClick={() => { set({ modelVoice: v.id }); void speak(PREVIEW_LINE, { voice: v.id }); }}>▶</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {id === "ready" && (
          <ul className="space-y-1 rounded-2xl border border-line bg-paper p-4 text-base text-ink" data-testid="narrator-recap">
            <li>Partner: <span lang="zh-CN" className="zh font-semibold">{profile.partnerName}</span></li>
            <li>Goals: {profile.goals.map((g) => GOAL_LABEL[g].en).join(" › ")}</li>
            <li>Daily: {profile.dailyMinutes} minutes · Pinyin: {PINYIN.find((p) => p.value === profile.pinyinMode)?.label}</li>
            <li>Model voice: {voiceLabel(profile.voicePrefs.modelVoice)} ({profile.voicePrefs.preferMale ? "male" : "female"})</li>
          </ul>
        )}
      </div>

      {/* Bottom action bar: one-thumb reach. */}
      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-line bg-paper/95 px-4 py-3 pb-safe backdrop-blur">
        {isLast ? (
          <>
            <Button variant="secondary" onClick={() => void go(1)} data-testid="narrator-change">Change answers</Button>
            <Button className="flex-1" onClick={() => { haptic(); router.push("/onboarding/placement"); }} data-testid="start-placement">Start the check-up</Button>
          </>
        ) : (
          <>
            {card > 0 && <Button variant="secondary" onClick={() => void go(card - 1)} aria-label="Back">←</Button>}
            <Button className="flex-1" onClick={() => void go(card + 1)} data-testid="narrator-next">
              {id === "hello" ? "你好！Nice to meet you" : "Next"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
