"use client";
/**
 * The mini-game catalog (spec 6.5): GameId → title, skill, emoji, time budget and a
 * lazily loaded component, plus <GameHost>, which every caller (story challenge
 * beats, the Arcade) uses to run a game. The host fills {partnerName}/{learnerName}
 * into the config so authored content stays personal everywhere.
 */
import dynamic from "next/dynamic";
import { useMemo, type ComponentType } from "react";
import type { GameId } from "@/lib/schemas";
import { personalizeConfig } from "./personalize";
import type { GameProps } from "./kit";

export type GameMeta = { id: GameId; title: string; skill: string; emoji: string; seconds: number; blurb: string; component: ComponentType<GameProps> };

const Loading = () => <div className="h-64 animate-pulse rounded-3xl bg-line" aria-busy="true" aria-label="Loading game" />;
const load = (f: () => Promise<{ default: ComponentType<GameProps> }>) => dynamic(f, { ssr: false, loading: Loading });

export const GAMES: Record<GameId, GameMeta> = {
  menu_rush: { id: "menu_rush", title: "Menu Rush", skill: "Reading", emoji: "🥟", seconds: 30, blurb: "Order the right dishes before time runs out.", component: load(() => import("./menu-rush")) },
  tone_sniper: { id: "tone_sniper", title: "Tone Sniper", skill: "Tones", emoji: "🎯", seconds: 90, blurb: "Hear it, tap each tone. Streaks build combos.", component: load(() => import("./tone-sniper")) },
  sentence_forge: { id: "sentence_forge", title: "Sentence Forge", skill: "Structure", emoji: "🔨", seconds: 90, blurb: "Build the sentence from chunks, then say it.", component: load(() => import("./sentence-forge")) },
  upgrade_it: { id: "upgrade_it", title: "Upgrade It", skill: "Complexity", emoji: "⬆️", seconds: 90, blurb: "Rewrite a plain line with a B2 pattern.", component: load(() => import("./upgrade-it")) },
  say_it_like_a_local: { id: "say_it_like_a_local", title: "Say It Like a Local", skill: "Register", emoji: "🗨️", seconds: 60, blurb: "Pick the natural reply and see why.", component: load(() => import("./say-it-like-a-local")) },
  speed_decoder: { id: "speed_decoder", title: "Speed Decoder", skill: "Fast speech", emoji: "⚡", seconds: 90, blurb: "Decode natural-speed speech, see the reductions.", component: load(() => import("./speed-decoder")) },
  shadow_chase: { id: "shadow_chase", title: "Shadow Chase", skill: "Accent", emoji: "🗣️", seconds: 90, blurb: "Shadow a line against the pitch overlay.", component: load(() => import("./shadow-chase")) },
  toast_master: { id: "toast_master", title: "Toast Master", skill: "Culture", emoji: "🥂", seconds: 60, blurb: "Give a banquet toast with the right formulas.", component: load(() => import("./toast-master")) },
  haggle: { id: "haggle", title: "Haggle", skill: "Numbers", emoji: "💰", seconds: 90, blurb: "Bargain politely for a better price.", component: load(() => import("./haggle")) },
  directions_dash: { id: "directions_dash", title: "Directions Dash", skill: "Listening", emoji: "🧭", seconds: 90, blurb: "Follow spoken directions on the map.", component: load(() => import("./directions-dash")) },
  gist_grab: { id: "gist_grab", title: "Gist Grab", skill: "Comprehension", emoji: "👂", seconds: 60, blurb: "One clip, three questions.", component: load(() => import("./gist-grab")) },
  debate_corner: { id: "debate_corner", title: "Debate Corner", skill: "Argument", emoji: "🎤", seconds: 60, blurb: "Argue a side for 60 seconds with connectors.", component: load(() => import("./debate-corner")) },
  retell: { id: "retell", title: "Retell", skill: "Narrative", emoji: "📖", seconds: 45, blurb: "Retell it in 45 seconds: 先…然后…最后.", component: load(() => import("./retell")) },
  phone_call: { id: "phone_call", title: "Phone Call", skill: "Audio only", emoji: "📞", seconds: 120, blurb: "No visuals: sort it out on the phone.", component: load(() => import("./phone-call")) },
  chengyu_duel: { id: "chengyu_duel", title: "Chengyu Duel", skill: "Idioms", emoji: "⚔️", seconds: 60, blurb: "Match chengyu to situations.", component: load(() => import("./chengyu-duel")) },
  family_tree: { id: "family_tree", title: "Family Tree", skill: "Kinship", emoji: "🌳", seconds: 60, blurb: "Who's 舅舅 and who's 叔叔?", component: load(() => import("./family-tree")) },
  forms_of_address: { id: "forms_of_address", title: "Forms of Address", skill: "Register", emoji: "🙇", seconds: 60, blurb: "Call everyone the right thing, fast.", component: load(() => import("./forms-of-address")) },
  slang_decode: { id: "slang_decode", title: "Slang Decode", skill: "Slang", emoji: "😎", seconds: 60, blurb: "What does 绝绝子 actually mean?", component: load(() => import("./slang-decode")) },
  accent_listening: { id: "accent_listening", title: "Accent Listening", skill: "Regional ears", emoji: "🗺️", seconds: 60, blurb: "Understand real regional accents.", component: load(() => import("./accent-listening")) },
};

export { personalizeConfig };

export function GameHost({ game, config, names, ...rest }: Omit<GameProps, "config" | "partnerName"> & { game: GameId; config: Record<string, unknown>; names: { partnerName: string; learnerName: string } }) {
  const meta = GAMES[game];
  const filled = useMemo(() => personalizeConfig(config, names), [config, names]);
  const C = meta.component;
  return <div data-testid={`game-${game}`}><C config={filled} partnerName={names.partnerName} {...rest} /></div>;
}
