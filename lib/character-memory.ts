// lib/character-memory.ts
export type CharacterMemory = {
  userId: string
  characterId: string
  
  // Essential facts (max 10 to start)
  facts: Array<{
    fact: string
    confidence: number
    lastSeen: Date
  }>
  
  // Relationship tracking
  relationship: {
    level: number        // 0-100, starts at 50
    interactions: number // Count of scenes together
    mood: string        // "friendly", "professional", etc.
  }
  
  // Learning insights
  learning: {
    strengths: string[]
    struggles: string[]
    lastAssessmentScore: number
  }
}

// Storage key for localStorage
const getMemoryKey = (userId: string, characterId: string) => 
  `character_memory_${userId}_${characterId}`

// Get character memory from storage or create default
export async function getCharacterMemory(
  userId: string, 
  characterId: string
): Promise<CharacterMemory> {
  try {
    const key = getMemoryKey(userId, characterId)
    const stored = localStorage.getItem(key)
    
    if (stored) {
      const parsed = JSON.parse(stored)
      // Convert date strings back to Date objects
      parsed.facts = parsed.facts.map((f: any) => ({
        ...f,
        lastSeen: new Date(f.lastSeen)
      }))
      return parsed
    }
  } catch (error) {
    console.warn('Failed to load character memory:', error)
  }
  
  // Return default memory
  return createDefaultMemory(userId, characterId)
}

// Create default character memory
function createDefaultMemory(userId: string, characterId: string): CharacterMemory {
  return {
    userId,
    characterId,
    facts: [],
    relationship: {
      level: 50,
      interactions: 0,
      mood: "friendly"
    },
    learning: {
      strengths: [],
      struggles: [],
      lastAssessmentScore: 0
    }
  }
}

// Save character memory to storage
export async function saveCharacterMemory(memory: CharacterMemory): Promise<void> {
  try {
    const key = getMemoryKey(memory.userId, memory.characterId)
    localStorage.setItem(key, JSON.stringify(memory))
  } catch (error) {
    console.error('Failed to save character memory:', error)
  }
}

// Extract facts from scene data using AI
export async function extractFacts(sceneData: {
  narrative: string
  userChoice: string
  assessmentResult?: any
}): Promise<Array<{ fact: string; confidence: number; lastSeen: Date }>> {
  try {
    const response = await fetch('/api/extract-facts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sceneData)
    })
    
    if (!response.ok) {
      throw new Error('Failed to extract facts')
    }
    
    const { facts } = await response.json()
    return facts.map((fact: string) => ({
      fact,
      confidence: 80, // Default confidence
      lastSeen: new Date()
    }))
  } catch (error) {
    console.warn('Fact extraction failed:', error)
    // Fallback: extract simple facts locally
    return extractFactsLocally(sceneData)
  }
}

// Simple local fact extraction as fallback
function extractFactsLocally(sceneData: {
  narrative: string
  userChoice: string
  assessmentResult?: any
}): Array<{ fact: string; confidence: number; lastSeen: Date }> {
  const facts: string[] = []
  
  // Extract from user choice
  if (sceneData.userChoice) {
    if (sceneData.userChoice.includes('café') || sceneData.userChoice.includes('coffee')) {
      facts.push('User is interested in coffee culture')
    }
    if (sceneData.userChoice.includes('arte') || sceneData.userChoice.includes('art')) {
      facts.push('User enjoys art and culture')
    }
    if (sceneData.userChoice.includes('mercado') || sceneData.userChoice.includes('market')) {
      facts.push('User likes exploring local markets')
    }
  }
  
  // Extract from assessment
  if (sceneData.assessmentResult?.ok) {
    facts.push('User is making progress in Spanish')
  } else if (sceneData.assessmentResult?.score < 50) {
    facts.push('User needs more practice with speaking')
  }
  
  return facts.map(fact => ({
    fact,
    confidence: 60, // Lower confidence for local extraction
    lastSeen: new Date()
  }))
}

// Calculate relationship change based on interaction
export function calculateRelationshipChange(sceneData: {
  narrative: string
  userChoice: string
  assessmentResult?: any
}): number {
  let delta = 1 // Base interaction bonus
  
  // Positive choices
  if (sceneData.userChoice.includes('por favor') || sceneData.userChoice.includes('gracias')) {
    delta += 2 // Polite choices
  }
  
  if (sceneData.userChoice.includes('¡') || sceneData.userChoice.includes('!')) {
    delta += 1 // Enthusiastic choices
  }
  
  // Assessment performance
  if (sceneData.assessmentResult?.ok) {
    delta += 3 // Successful assessment
  } else if (sceneData.assessmentResult?.score > 70) {
    delta += 1 // Good attempt
  }
  
  // Engagement
  if (sceneData.userChoice.length > 20) {
    delta += 1 // Longer, more engaged responses
  }
  
  return Math.min(delta, 5) // Cap at +5 per interaction
}

// Merge new facts with existing facts
export function mergeFacts(
  existingFacts: Array<{ fact: string; confidence: number; lastSeen: Date }>,
  newFacts: Array<{ fact: string; confidence: number; lastSeen: Date }>
): Array<{ fact: string; confidence: number; lastSeen: Date }> {
  const merged = [...existingFacts]
  
  for (const newFact of newFacts) {
    // Check for similar existing facts
    const existingIndex = merged.findIndex(existing => 
      areSimilarFacts(existing.fact, newFact.fact)
    )
    
    if (existingIndex >= 0) {
      // Update existing fact
      merged[existingIndex] = {
        ...merged[existingIndex],
        confidence: Math.min(100, merged[existingIndex].confidence + 10),
        lastSeen: newFact.lastSeen
      }
    } else {
      // Add new fact
      merged.push(newFact)
    }
  }
  
  // Keep only top 10 facts, sorted by confidence and recency
  return merged
    .sort((a, b) => {
      const confidenceWeight = (b.confidence - a.confidence) * 0.7
      const recencyWeight = (b.lastSeen.getTime() - a.lastSeen.getTime()) * 0.3 / (1000 * 60 * 60 * 24) // Days
      return confidenceWeight + recencyWeight
    })
    .slice(0, 10)
}

// Check if two facts are similar
function areSimilarFacts(fact1: string, fact2: string): boolean {
  const normalize = (str: string) => str.toLowerCase().replace(/[^a-z0-9\s]/g, '')
  const normalized1 = normalize(fact1)
  const normalized2 = normalize(fact2)
  
  // Simple similarity check
  const words1 = normalized1.split(' ')
  const words2 = normalized2.split(' ')
  const commonWords = words1.filter(word => words2.includes(word))
  
  return commonWords.length >= Math.min(words1.length, words2.length) * 0.6
}

// Update learning progress based on assessment results
export function updateLearningProgress(
  currentLearning: { strengths: string[]; struggles: string[]; lastAssessmentScore: number },
  assessmentResult?: any
): { strengths: string[]; struggles: string[]; lastAssessmentScore: number } {
  if (!assessmentResult) {
    return currentLearning
  }
  
  const updated = { ...currentLearning }
  updated.lastAssessmentScore = assessmentResult.score || 0
  
  // Update strengths and struggles based on assessment
  if (assessmentResult.ok && assessmentResult.tags) {
    // Add to strengths
    for (const tag of assessmentResult.tags) {
      if (!updated.strengths.includes(tag)) {
        updated.strengths.push(tag)
      }
      // Remove from struggles if it was there
      updated.struggles = updated.struggles.filter(s => s !== tag)
    }
  } else if (assessmentResult.tags) {
    // Add to struggles
    for (const tag of assessmentResult.tags) {
      if (!updated.struggles.includes(tag) && !updated.strengths.includes(tag)) {
        updated.struggles.push(tag)
      }
    }
  }
  
  // Keep only recent items (max 5 each)
  updated.strengths = updated.strengths.slice(-5)
  updated.struggles = updated.struggles.slice(-5)
  
  return updated
}

// Main update function
export async function updateCharacterMemory(
  userId: string,
  characterId: string, 
  sceneData: {
    narrative: string
    userChoice: string
    assessmentResult?: any
  }
): Promise<CharacterMemory> {
  const current = await getCharacterMemory(userId, characterId)
  
  // Extract new facts using AI
  const newFacts = await extractFacts(sceneData)
  
  // Update relationship based on interaction
  const relationshipDelta = calculateRelationshipChange(sceneData)
  
  const updated = {
    ...current,
    facts: mergeFacts(current.facts, newFacts),
    relationship: {
      ...current.relationship,
      level: Math.min(100, current.relationship.level + relationshipDelta),
      interactions: current.relationship.interactions + 1
    },
    learning: updateLearningProgress(current.learning, sceneData.assessmentResult)
  }
  
  // Save updated memory
  await saveCharacterMemory(updated)
  
  return updated
}

// Get memory summary for AI context
export function getMemorySummary(memory: CharacterMemory): string {
  const facts = memory.facts.slice(0, 5).map(f => f.fact).join(', ')
  const relationship = `Relationship level: ${memory.relationship.level}/100 (${memory.relationship.mood})`
  const learning = `Strengths: ${memory.learning.strengths.join(', ')} | Struggles: ${memory.learning.struggles.join(', ')}`
  
  return `${relationship}. Key facts: ${facts}. Learning: ${learning}`
}