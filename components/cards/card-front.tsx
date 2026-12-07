"use client";
/** Picks the right front for a card type. */
import { ClozeCard } from "./cloze-card";
import { ListeningCard } from "./listening-card";
import { ProductionCard } from "./production-card";
import { RecognitionCard } from "./recognition-card";
import { ToneCard } from "./tone-card";
import type { FrontProps } from "./types";

export function CardFront(props: FrontProps) {
  switch (props.item.card.cardType) {
    case "recognition": return <RecognitionCard {...props} />;
    case "listening": return <ListeningCard {...props} />;
    case "cloze": return <ClozeCard {...props} />;
    case "tone": return <ToneCard {...props} />;
    case "say_it":
    case "pattern":
    case "register":
    case "fast_speech":
      return <ProductionCard {...props} type={props.item.card.cardType} />;
  }
}

export const TYPE_LABEL: Record<string, string> = {
  recognition: "Meaning", listening: "Listening", cloze: "Cloze", tone: "Tones", say_it: "Say it", pattern: "Pattern", register: "Register", fast_speech: "Fast speech",
};
