export type MiniGame = {
    id: string
    type: 'vocabulary' | 'grammar' | 'pronunciation' | 'memory_review'
    title: string
    estimatedTime: number // seconds
    difficulty: 'A1' | 'A2' | 'B1' | 'B2'
    
    // Game-specific data
    data: VocabularyGame | GrammarGame | PronunciationGame | MemoryGame
  }
  
 export type VocabularyGame = {
    type: 'vocabulary'
    words: Array<{
      spanish: string
      english: string
      image?: string
    }>
    gameMode: 'flashcards' | 'multiple_choice' | 'typing'
  }
  
  export type MemoryGame = {
    type: 'memory_review'
    character: string
    facts: string[]  // From character memory!
    question: string // "What does Sofia remember about you?"
  }

  export type GrammarGame = {
    type: 'grammar'
    rules: Array<{
      spanish: string
      english: string
      example: string
    }>
    gameMode: 'quiz' | 'fill_in_the_blank'
  }
  
  export type PronunciationGame = {
    type: 'pronunciation'
    words: Array<{
      spanish: string
      english: string
      audio: string
    }>
    gameMode: 'listen_and_repeat' | 'typing'
  }
  