/**
 * Profile and learner-model access with sensible defaults, so every screen can read
 * them without null checks. Partner name and every other personal detail live here
 * as settings, never hard-coded into content.
 */
import { DEFAULT_LEARNER_MODEL, LearnerModel, Profile } from "@/lib/schemas";
import { db, localWrite } from "./db";

export async function getProfile(): Promise<Profile> {
  const row = await db().profile.get("me");
  if (row) {
    const { key: _key, ...rest } = row;
    return Profile.parse(rest);
  }
  return Profile.parse({ id: "local" });
}

export async function saveProfile(patch: Partial<Profile>): Promise<Profile> {
  const next = Profile.parse({ ...(await getProfile()), ...patch });
  await localWrite("profile", { ...next, key: "me" });
  return next;
}

export async function getLearnerModel(): Promise<LearnerModel> {
  const row = await db().learner.get("me");
  if (row) {
    const { key: _key, ...rest } = row;
    return LearnerModel.parse(rest);
  }
  return DEFAULT_LEARNER_MODEL;
}

export async function saveLearnerModel(patch: Partial<LearnerModel>): Promise<LearnerModel> {
  const next = LearnerModel.parse({ ...(await getLearnerModel()), ...patch, updatedAt: new Date().toISOString() });
  await localWrite("learner", { ...next, key: "me" });
  return next;
}

/** Fill {partnerName} placeholders in authored content. */
export function personalize(text: string, profile: Pick<Profile, "partnerName" | "displayName">): string {
  return text.replaceAll("{partnerName}", profile.partnerName).replaceAll("{learnerName}", profile.displayName);
}

/** Known-word set used for comprehensibility checks (lexicon entries marked known/learning). */
export async function knownWordSet(): Promise<Set<string>> {
  const rows = await db().lexicon.where("status").anyOf("known", "learning").primaryKeys();
  return new Set(rows as string[]);
}
