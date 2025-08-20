export type StoryChoice = {
  id: string
  label: string
  tags?: string[]
  next?: string
}

export type Assessment = {
  type: "speak" | "write" | "puzzle" | "vocabulary_flashcards" | "grammar_quiz" | "comprehension" | "pronunciation_practice"
  prompt: string
  tags?: string[]
  level?: "A1" | "A2" | "B1" | "B2" | "C1" | "C2"
  maxAttempts?: number      // default 3
  successThreshold?: number // default 70
  instructions?: string     // rubric hints to evaluator

  // Show progress: "Creating your scene... 45% complete"
  progress?: string
  // Estimated time: "About 30 more seconds"
  estimated_time?: string

  media_assets?: {
    character_image?: string // Pre-generated or user-specific
    scene_image?: string    // Generated on-demand
    scene_video?: string    // Pre-generated loops only
  }
}

export type StoryScene = {
  id: string
  narrative: string
  language_focus?: string[]
  image_prompt_seed?: string
  media_assets?: {
    character_image?: string
    scene_image?: string
    scene_video?: string
  }
  assessment?: Assessment
  choices: StoryChoice[]
}

export type Story = {
  id: string
  title: string
  difficulty: string
  setting: string
  characters: CharacterMemory[] // Full character data with memory
  sceneIds: string[]
  scenes: (StoryScene)[] //Add |DynamicScene later on.
  character_memory_context: string[] // References to relevant memories
  media_assets: {
    character_image?: string // Pre-generated or user-specific
    scene_image?: string    // Generated on-demand
    scene_video?: string    // Pre-generated loops only
  }
}

export type StoryRun = {
  storyId: string
  currentSceneId: string
  history: Array<{ sceneId: string; choiceId?: string }>
}

// PHASE 2: Enhanced data structure for character memory (future)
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
}

// PHASE 1: Story loading for static stories with better error handling
export async function loadStory(storyId: string): Promise<Story> {
  try {
    const res = await fetch(`/content/stories/${storyId}.json`, { cache: "no-store" })
    if (!res.ok) {
      throw new Error(`Failed to load story ${storyId}: ${res.status} ${res.statusText}`)
    }
    const story = (await res.json()) as Story
    
    // Validate required fields
    if (!story.id || !story.scenes || !Array.isArray(story.scenes)) {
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
  const first = story.sceneIds[0]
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
  
  const next = choice.next ?? run.currentSceneId
  const updated: StoryRun = {
    storyId: run.storyId,
    currentSceneId: next,
    history: [...run.history, { sceneId: next, choiceId }],
  }
  return updated
} 

export async function generateNextScene(
  story: Story, 
  run: StoryRun, 
  userChoice: string,
  userMemory: string[] = []
): Promise<StoryScene> {
  const currentScene = getScene(story, run.currentSceneId)
  const storyContext = `Story: ${story.title}. Setting: ${story.setting}. Current scene: ${currentScene?.narrative}`
  
  const response = await fetch("/api/generate-scene", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      storyContext,
      userChoice,
      characterId: story.characters[0]?.characterId, // Primary character
      userMemory,
      difficulty: story.difficulty
    })
  })

  if (!response.ok) {
    throw new Error("Failed to generate scene")
  }

  const { scene } = await response.json()
  return scene as StoryScene
}

// Add dynamic scene to story
export function addDynamicScene(story: Story, scene: StoryScene): Story {
  return {
    ...story,
    scenes: [...story.scenes, scene],
    sceneIds: [...story.sceneIds, scene.id]
  }
} 