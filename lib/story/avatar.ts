/**
 * Tasteful text avatars for cast members: a colour from the character id, the first
 * Han character of their name as the initial, and an emoji chosen from their role.
 * Images are optional (PRIMER_ENABLE_IMAGES); these always work, offline, for free.
 */
import type { Character } from "@/lib/schemas";

const ROLE_EMOJI: [RegExp, string][] = [
  [/grand ?ma|奶奶|外婆|阿婆|elder woman|old woman/i, "👵"],
  [/grand ?pa|爷爷|外公|old man/i, "👴"],
  [/partner|girlfriend|coach/i, "💞"],
  [/mother|mom|mum|妈/i, "👩‍🍳"],
  [/father|dad|爸|engineer.*retired/i, "👨"],
  [/uncle|舅|logistics/i, "🧔"],
  [/cousin|gamer|表弟/i, "🎮"],
  [/neighbou?r|gossip/i, "🗣️"],
  [/sound engineer|singer|musician|band|drummer|bass/i, "🎧"],
  [/hotpot|restaurant|chef|cook/i, "🍲"],
  [/antique|collector/i, "🏺"],
  [/police|officer|警/i, "👮"],
  [/driver|师傅|taxi/i, "🚕"],
  [/founder|chairman|ceo|boss|总/i, "👔"],
  [/coo|mba|executive/i, "💼"],
  [/analyst|junior/i, "📊"],
  [/guide|扎西/i, "🧭"],
  [/teacher|school/i, "📚"],
  [/doctor|clinic|pharmac/i, "🩺"],
  [/clerk|shop|vendor|seller/i, "🛍️"],
  [/postmaster|letter|post/i, "✉️"],
];

export function characterEmoji(c: Pick<Character, "role" | "id" | "name" | "age"> & { voice?: { gender: "male" | "female" } }): string {
  const hay = `${c.role} ${c.id} ${c.name}`;
  for (const [re, e] of ROLE_EMOJI) if (re.test(hay)) return e;
  const female = c.voice?.gender === "female";
  if (c.age >= 65) return female ? "👵" : "👴";
  return female ? "👩" : "🧑";
}

/** First meaningful character of a display name (skips placeholders and brackets). */
export function initialOf(name: string): string {
  const han = [...name].find((ch) => /\p{Script=Han}/u.test(ch) && ch !== "老" && ch !== "小" && ch !== "阿");
  return han ?? [...name.replace(/[{}（）()]/g, "")][0]?.toUpperCase() ?? "?";
}

// Each tint pairs with dark text for AA contrast.
const PALETTE = ["bg-accent-tint text-accent-ink", "bg-good-tint text-good", "bg-warn-tint text-warn", "bg-bad-tint text-bad", "bg-gold-tint text-gold"];

export function avatarTone(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}
