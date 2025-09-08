export type StoryChoice = {
  id: string
  label: string
  tags?: string[]
}

export type Assessment = {
  type: "speak" | "write" | "puzzle" | "vocabulary_flashcards" | "grammar_quiz" | "comprehension" | "pronunciation_practice"
  prompt: string
  tags?: string[]
  level?: "A1" | "A2" | "B1" | "B2" | "C1" | "C2"
  maxAttempts?: number      // default 3
  successThreshold?: number // default 70
  instructions?: string     // rubric hints to evaluator
}

export type StoryScene = {
  id: string
  narrative: string
  language_focus?: string[]
  image_prompt_seed?: string
  image_url?: string // For generated images
  assessment?: Assessment
  choices: StoryChoice[]
  isGenerated?: boolean // Track if AI-generated
}

export type Character = {
  id: string
  name: string
  image: string
  personality: string
}

// Simplified story structure matching our JSON
export type Story = {
  id: string
  title: string
  difficulty: string
  setting: string
  character: Character
  scenes: StoryScene[]
}

export type StoryRun = {
  storyId: string
  currentSceneId: string
  history: Array<{ sceneId: string; choiceId?: string }>
}

/* PHASE 2: Enhanced data structure for character memory (future)
As of 9/7/2025, this is not being used, but don't delete this yet because this has some helpful aspects that could be used in the future.
type CharacterMemory = {
  characterId: string
  userId: string
  characterName: string
  characterDescription: string
  characterImage?: string
  characterVideo?: string
  characterVoice?: string
  characterQuotes?: string[]
  characterPersonality?: string[]
  characterBackground?: string[]
  relationshipLevel: number //0-100
  lastInteraction: Date
  interactions: Array<{
    storyId: string
    sceneId: string
    userChoices: string[] // Array of important user choices for the story
    characterResponses: string[] // Array of character responses for the story
    timestamp: Date
    relationship_level: number // 0-100
    learned_facts: string[] // "user likes coffee", "user is studying Spanish"
  }>
}

// PHASE 2: Dynamic scene type (future)
export type DynamicScene = {
  id: string
  narrative: string
  generated: true
  character_memory_context: string[] // References to relevant memories
  media_assets: {
    character_image?: string // Pre-generated or user-specific
    scene_image?: string    // Generated on-demand
    scene_video?: string    // Pre-generated loops only
  }
}*/

// PHASE 1: Story loading for static stories with better error handling
export async function loadStory(storyId: string): Promise<Story> {
  try {
    const res = await fetch(`/content/stories/${storyId}.json`, { cache: "no-store" })
    if (!res.ok) {
      throw new Error(`Failed to load story ${storyId}: ${res.status} ${res.statusText}`)
    }
    const story = (await res.json()) as Story
    
    // Validate required fields
    if (!story.id || !story.scenes || !Array.isArray(story.scenes) || !story.character) {
      throw new Error(`Invalid story structure for ${storyId}`)
    }
    
    return story
  } catch (error) {
    console.error(`Error loading story ${storyId}:`, error)
    throw error
  }
}

export function getScene(story: Story, sceneId: string): StoryScene | undefined {
  return story.scenes.find((s) => s.id === sceneId)
}

export function startRun(story: Story): StoryRun {
  const first = story.scenes[0]?.id
  if (!first) {
    throw new Error(`Story ${story.id} has no scenes`)
  }
  return { storyId: story.id, currentSceneId: first, history: [{ sceneId: first }] }
}

export function applyChoice(story: Story, run: StoryRun, choiceId: string): StoryRun {
  const scene = getScene(story, run.currentSceneId)
  if (!scene) return run
  
  const choice = scene.choices.find((c) => c.id === choiceId)
  if (!choice) return run
  
  // For now, just track the choice - next scene will be AI generated
  const updated: StoryRun = {
    storyId: run.storyId,
    currentSceneId: run.currentSceneId, // Will be updated when AI generates next scene
    history: [...run.history, { sceneId: run.currentSceneId, choiceId }],
  }
  return updated
}

// Add a new scene to the story (for AI-generated content)
export function addSceneToStory(story: Story, scene: StoryScene): Story {
  return {
    ...story,
    scenes: [...story.scenes, scene]
  }
}

// Build scene history context for AI generation
export function buildSceneHistory(story: Story, run: StoryRun): string {
  const lastScenes = story.scenes.slice(-4) // Last 4 scenes
  
  return lastScenes.map((scene, index) => {
    const historyEntry = run.history[index]
    const userChoice = historyEntry?.choiceId 
      ? scene.choices.find(c => c.id === historyEntry.choiceId)?.label || "Unknown choice"
      : "No choice made"
    
    return `
PREVIOUS SCENE ${index + 1}:
Setting: ${story.setting}
What happened: ${scene.narrative}
User's choice: "${userChoice}"
Language focus: ${scene.language_focus?.join(', ') || 'General conversation'}
---`
  }).join('\n')
}

// Placeholder for AI scene generation (will implement next)
export async function generateNextScene(
  story: Story, 
  run: StoryRun, 
  userChoice: string,
  userMemory: string[] = []
): Promise<StoryScene> {
  // TODO: Implement AI generation
  // For now, return a placeholder
  return {
    id: `generated-${Date.now()}`,
    narrative: "AI scene generation coming soon...",
    language_focus: ["placeholder"],
    choices: [
      {
        id: "continue",
        label: "Continuar...",
        tags: ["continue"]
      }
    ]
  }
} 