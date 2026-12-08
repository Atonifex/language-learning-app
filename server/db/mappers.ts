/**
 * Maps local (camelCase, IndexedDB) rows to server (snake_case, Postgres) rows.
 * Kept in one place so the local schema can evolve without touching the sync route.
 * Unknown extra fields are dropped; anything structured goes into jsonb columns.
 */
export const SERVER_TABLE = {
  notes: "notes",
  cards: "cards",
  reviewLogs: "review_logs",
  attempts: "attempts",
  feedback: "feedback",
  errorLog: "error_log",
  sessions: "sessions",
  storyRuns: "story_runs",
  characterMemory: "character_memory",
  lifeHooks: "life_hooks",
  profile: "profiles",
  learner: "learner_model",
  lexicon: "lexicon_user",
} as const;
export type LocalTable = keyof typeof SERVER_TABLE;

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? null : String(v));

export function mapRow(table: LocalTable, r: Row, userId: string): Row {
  switch (table) {
    case "notes":
      return { id: r.id, user_id: userId, lang: r.lang, kind: r.kind, payload: r.payload, source: r.source, source_ref: s(r.sourceRef), dedupe_key: r.dedupeKey, tags: r.tags ?? [], hsk: r.hsk ?? null, created_at: r.createdAt };
    case "cards": {
      const f = (r.fsrs ?? {}) as Row;
      return {
        id: r.id, user_id: userId, note_id: r.noteId, card_type: r.cardType, due: f.due, stability: f.stability, difficulty: f.difficulty,
        elapsed_days: f.elapsed_days, scheduled_days: f.scheduled_days, learning_steps: f.learning_steps ?? 0, reps: f.reps, lapses: f.lapses,
        state: f.state, last_review: f.last_review ?? null, suspended: r.suspended ?? false, leech: r.leech ?? false, created_at: r.createdAt,
      };
    }
    case "reviewLogs":
      return { id: r.id, user_id: userId, card_id: r.cardId, rating: r.rating, suggested_rating: r.suggestedRating ?? null, response_ms: r.responseMs, answer_payload: r.answer ?? null, feedback_id: r.feedbackId ?? null, fsrs_before: r.before, fsrs_after: r.after, reviewed_at: r.reviewedAt };
    case "attempts":
      return { id: r.id, user_id: userId, context: r.context, prompt: r.prompt, response_text: r.responseText, transcript: r.transcript ?? null, scores: r.scores ?? null, ref: r.ref ?? null, created_at: r.createdAt };
    case "feedback":
      return { id: r.id, user_id: userId, attempt_id: r.attemptId ?? null, level: r.level, items: r.data, shown_at: r.shownAt, acted_on: r.actedOn ?? null };
    case "errorLog":
      return { id: r.id, user_id: userId, error_type: r.errorType, pattern_or_sound: r.key, example: r.example, correction: r.correction ?? null, count: r.count, hits_since_last_error: r.hitsSinceLastError ?? 0, last_seen: r.lastSeen, status: r.status, source: r.source ?? "engine" };
    case "sessions":
      return { id: r.id, user_id: userId, date: r.date, plan: r, started_at: r.startedAt, ended_at: r.endedAt ?? null, minutes: r.minutes, mood: r.mood, completed_steps: Array.isArray(r.steps) ? (r.steps as Row[]).filter((x) => x.done).length : 0 };
    case "storyRuns":
      return { id: r.id, user_id: userId, story_id: r.storySlug, current_chapter: r.chapterId, current_beat: r.beatIndex, choices: r.choices, flags: r.flags, meters: r.meters, data: { generated: r.generated, completedChapters: r.completedChapters }, outcome: r.outcome ?? null, started_at: r.startedAt, updated_at: r.updatedAt };
    case "characterMemory":
      return { id: r.id, user_id: userId, character_id: r.characterId, story_slug: r.storySlug, facts: r.facts, relationship: r.relationship, learner_insights: r.learnerInsights, updated_at: r.updatedAt };
    case "lifeHooks":
      return { id: r.id, user_id: userId, event: r.event, date: r.date, status: r.status, generated_chapter: r.chapter ?? null, created_at: r.createdAt };
    case "profile":
      return { id: userId, display_name: r.displayName, partner_name: r.partnerName, active_lang: r.activeLang, target_retention: r.targetRetention, new_cards_per_day: r.newCardsPerDay, daily_minutes: r.dailyMinutes, pinyin_mode: r.pinyinMode, voice_prefs: r.voicePrefs, timezone: r.timezone, settings: { goals: r.goals, theme: r.theme, onboardedAt: r.onboardedAt }, updated_at: new Date().toISOString() };
    case "learner":
      return { user_id: userId, est_level: r.estLevel, hsk_band: r.hskBand, known_word_count: r.knownWordCount, skill_scores: r.skillScores, weak_points: r.weakPoints, structures_used: r.structuresUsed, updated_at: r.updatedAt };
    case "lexicon":
      return { user_id: userId, zh: r.zh, status: r.status, hsk: r.hsk ?? null, data: { pinyin: r.pinyin, en: r.en, source: r.source, categories: r.categories, plecoHistory: r.plecoHistory, tags: r.tags }, updated_at: r.updatedAt };
  }
}
