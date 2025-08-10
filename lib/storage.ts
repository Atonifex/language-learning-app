export type MasteryLevel = 1 | 2 | 3 | 4 | 5

export type VocabularyItem = {
  id: string
  word: string
  translation: string
  notes?: string
  mastery: MasteryLevel
  lastReviewedAt?: string
  timesCorrect?: number
  timesIncorrect?: number
}

export type GrammarConcept = {
  id: string
  name: string
  description?: string
  examples?: string[]
  mastery: MasteryLevel
  lastReviewedAt?: string
}

export type CulturalConcept = {
  id: string
  name: string
  description?: string
  mastery: MasteryLevel
}

export type ConversationMessage = {
  id: string
  role: "user" | "assistant" | "system"
  content: string
  timestamp: string
}

export type UserProfile = {
  id: string
  displayName: string
  selectedPersonaId: string
  vocabulary: VocabularyItem[]
  grammar: GrammarConcept[]
  culture: CulturalConcept[]
  history: ConversationMessage[]
}

const KEY = "ll_user_profile_v1"

function getDefaultProfile(): UserProfile {
  return {
    id: crypto.randomUUID(),
    displayName: "",
    selectedPersonaId: "sofia",
    vocabulary: [],
    grammar: [],
    culture: [],
    history: [],
  }
}

export const storage = {
  load(): UserProfile {
    if (typeof window === "undefined") return getDefaultProfile()
    const raw = localStorage.getItem(KEY)
    if (!raw) return getDefaultProfile()
    try {
      return JSON.parse(raw) as UserProfile
    } catch {
      return getDefaultProfile()
    }
  },
  save(profile: UserProfile) {
    if (typeof window === "undefined") return
    localStorage.setItem(KEY, JSON.stringify(profile))
  },
  update(updates: Partial<UserProfile>): UserProfile {
    const current = this.load()
    const next = { ...current, ...updates }
    this.save(next)
    return next
  },
  addMessage(message: Omit<ConversationMessage, "id" | "timestamp">) {
    const current = this.load()
    const next: UserProfile = {
      ...current,
      history: [
        ...current.history,
        { id: crypto.randomUUID(), timestamp: new Date().toISOString(), ...message },
      ],
    }
    this.save(next)
    return next
  },
  upsertVocabulary(item: Omit<VocabularyItem, "id"> & { id?: string }) {
    const current = this.load()
    const id = item.id ?? crypto.randomUUID()
    const existingIndex = current.vocabulary.findIndex((v) => v.id === id)
    const updated: VocabularyItem = {
      id,
      timesCorrect: 0,
      timesIncorrect: 0,
      lastReviewedAt: new Date().toISOString(),
      ...item,
    }
    if (existingIndex >= 0) current.vocabulary[existingIndex] = updated
    else current.vocabulary.push(updated)
    this.save(current)
    return current
  },
  upsertGrammar(concept: Omit<GrammarConcept, "id"> & { id?: string }) {
    const current = this.load()
    const id = concept.id ?? crypto.randomUUID()
    const existingIndex = current.grammar.findIndex((g) => g.id === id)
    const updated: GrammarConcept = { id, ...concept, lastReviewedAt: new Date().toISOString() }
    if (existingIndex >= 0) current.grammar[existingIndex] = updated
    else current.grammar.push(updated)
    this.save(current)
    return current
  },
} 