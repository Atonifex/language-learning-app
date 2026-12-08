/**
 * Cast portrait: a coloured circle with the character's initial and a role emoji.
 * Tasteful, consistent, offline and free; generated portraits stay optional
 * (PRIMER_ENABLE_IMAGES) and are not required anywhere in the player.
 */
import { clsx } from "clsx";
import { avatarTone, initialOf } from "@/lib/story/avatar";

export function Avatar({ id, name, emoji, size = "md" }: { id: string; name: string; emoji?: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={clsx("relative inline-grid shrink-0 place-items-center rounded-full font-bold zh", avatarTone(id), size === "sm" && "h-9 w-9 text-base", size === "md" && "h-11 w-11 text-lg", size === "lg" && "h-16 w-16 text-2xl")} aria-label={name} title={name}>
      {initialOf(name)}
      {emoji && <span aria-hidden className={clsx("absolute -bottom-1 -right-1 rounded-full bg-paper leading-none shadow-sm", size === "lg" ? "p-1 text-lg" : "p-0.5 text-xs")}>{emoji}</span>}
    </span>
  );
}
