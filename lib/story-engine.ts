export type StoryChoice = {
  id: string
  label: string
  tags?: string[]
  next?: string
}

export type Assessment = {
  type: "speak" | "write" | "puzzle" | "vocabulary" | "grammar" | "comprehension"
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
  assessment?: Assessment
  choices: StoryChoice[]
}

export type Story = {
  id: string
  title: string
  difficulty: string
  setting: string
  personas: string[]
  sceneIds: string[]
  scenes: StoryScene[]
}

export type StoryRun = {
  storyId: string
  currentSceneId: string
  history: Array<{ sceneId: string; choiceId?: string }>
}

export async function loadStory(storyId: string): Promise<Story> {
  const res = await fetch(`/content/stories/${storyId}.json`, { cache: "no-store" })
  if (!res.ok) throw new Error(`Failed to load story ${storyId}`)
  return (await res.json()) as Story
}

export function getScene(story: Story, sceneId: string): StoryScene | undefined {
  return story.scenes.find((s) => s.id === sceneId)
}

export function startRun(story: Story): StoryRun {
  const first = story.sceneIds[0]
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