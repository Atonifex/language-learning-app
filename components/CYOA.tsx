"use client"

import { useEffect, useMemo, useState } from "react"
import type { Story, StoryRun, StoryScene } from "@/lib/story-engine"
import { loadStory, startRun, getScene, applyChoice, addDynamicScene, generateNextScene } from "@/lib/story-engine"
import type { AssessResponse } from "@/lib/types"
import { updateCharacterMemory, getCharacterMemory, getMemorySummary, type CharacterMemory } from "@/lib/character-memory"
import { storage } from "@/lib/storage"

// TODO: move to a database / shouldn't this just load dynamically?
const storyMeta = [
  { id: "cafe-b1", title: "Café en Barcelona", difficulty: "B1" },
  { id: "backpacking-b1", title: "Mochila por Latinoamérica", difficulty: "B1" },
  { id: "cia-b2", title: "Operativo en CDMX", difficulty: "B2" },
]

const imgCache: Record<string, string> = {}

type Props = {
  speakNarrator?: (line: string) => void
}

export default function CYOA({ speakNarrator }: Props) {
  const [selectedDifficulty, setSelectedDifficulty] = useState<"B1" | "B2">("B1")
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null)
  const [story, setStory] = useState<Story | null>(null)
  const [run, setRun] = useState<StoryRun | null>(null)
  const [imgB64, setImgB64] = useState<string | null>(null)
  const [assessResult, setAssessResult] = useState<AssessResponse | null>(null)
  const [assessLoading, setAssessLoading] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState("")
  const [loadingError, setLoadingError] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [characterMemory, setCharacterMemory] = useState<CharacterMemory | null>(null)

  const available = useMemo(() => storyMeta.filter((s) => s.difficulty === selectedDifficulty), [selectedDifficulty])
  const currentScene: StoryScene | null = useMemo(() => {
    if (!story || !run) return null
    return getScene(story, run.currentSceneId) ?? null
  }, [story, run])

  // Get character image from current scene's media_assets or fallback to default
  const characterImage = useMemo(() => {
    // First check if scene has character image in media_assets
    if (currentScene?.media_assets?.character_image) {
      return currentScene.media_assets.character_image
    }
    
    // Fallback to default character images based on story personas
    if (story && story.characters && story.characters.length > 0) {
      const primaryCharacter = story.characters[0].characterName
      // Default character image mapping for Phase 1
      const defaultCharacterImages: Record<string, string> = {
        "sofia": "/stories_and_characters/barcelona_barista_square.png",
        "valentina": "/stories_and_characters/barcelona_barista_square.png", // Fallback until we have more images
        "camila": "/stories_and_characters/barcelona_barista_square.png", // Fallback until we have more images
      }
      return defaultCharacterImages[primaryCharacter] || null
    }
    
    return null
  }, [story, currentScene])

  // PHASE 1: Static story loading with comprehensive error handling
  useEffect(() => {
    if (!activeStoryId) return
    
    ;(async () => {
      try {
        setLoadingError(null)
        const s = await loadStory(activeStoryId)
        setStory(s)
        setRun(startRun(s))
        setAttempt(0)
        setAssessResult(null)
        setAnswer("")
      } catch (error) {
        console.error("Failed to load story:", error)
        const errorMessage = error instanceof Error ? error.message : "Unknown error occurred"
        setLoadingError(`Failed to load story: ${errorMessage}`)
        setStory(null)
        setRun(null)
      }
    })()
  }, [activeStoryId])

  // Reset per-scene UI state
  useEffect(() => {
    setAssessResult(null)
    setAttempt(0)
    setAnswer("")
  }, [currentScene?.id])

  // Load scene image with client cache
  useEffect(() => {
    if (!story || !currentScene) return
    const key = `sceneimg:${story.id}:${currentScene.id}`
    const cached = imgCache[key] || (typeof window !== "undefined" ? localStorage.getItem(key) || "" : "")
    if (cached) {
      setImgB64(cached)
      return
    }
    setImgB64(null)
    const prompt = `Create a realistic image of the following scene:${story.setting}, ${currentScene.image_prompt_seed || "scene illustration"}`
    ;(async () => {
      try {
        const res = await fetch("/api/scene-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storyId: story.id, sceneId: currentScene.id, prompt })
        })
        const data = await res.json()
        if (data?.b64) {
          const b64uri = `data:image/png;base64,${data.b64}`
          setImgB64(b64uri)
          imgCache[key] = b64uri
          try { localStorage.setItem(key, b64uri) } catch {}
        }
      } catch (error) {
        console.error("Failed to load scene image:", error)
      }
    })()
  }, [story, currentScene])

  // Load character memory when story starts
  useEffect(() => {
    if (story && story.characters.length > 0) {
      const userId = storage.load().id
      const characterId = story.characters[0].characterId
      
      getCharacterMemory(userId, characterId).then(memory => {
        setCharacterMemory(memory)
      })
    }
  }, [story])

  const doAssess = async (text: string) => {
    if (!story || !currentScene) return
    setAssessLoading(true)
    setAssessResult(null)
    const maxAttempts = currentScene.assessment?.maxAttempts ?? 3
    const successThreshold = currentScene.assessment?.successThreshold ?? 70
    try {
      const res = await fetch("/api/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: currentScene.assessment?.type ?? "vocabulary_flashcards",
          text,
          tags: currentScene.language_focus || [],
          level: story.difficulty || "B1",
          locale: "es-ES",
          attempt: attempt + 1,
          maxAttempts,
          successThreshold,
          instructions: currentScene.assessment?.instructions ?? "",
          context: { storyId: story.id, sceneId: currentScene.id },
        })
      })
      const data = (await res.json()) as AssessResponse
      setAssessResult(data)
      setAttempt((a) => a + 1)
      // Speak narrator encouragement nudges via Realtime with voice override
      if (speakNarrator) {
        const line = data.ok
          ? `Excelente. ${data.feedback}`
          : `Casi. ${data.next_hint || data.retry_prompt || data.feedback}`
        speakNarrator(line)
      }
    } catch (error) {
      console.error("Assessment failed:", error)
    } finally {
      setAssessLoading(false)
    }
  }

  const isGated = !!currentScene?.assessment
  const maxAttempts = currentScene?.assessment?.maxAttempts ?? 3
  const canContinue = !isGated || assessResult?.ok || attempt >= maxAttempts

  const beginNextScene = async () => {
    if (!story || !currentScene) return
    
    setIsGenerating(true)
    try {
      const newScene = await generateNextScene(
        story,
        run || startRun(story),
        "Continue the adventure", // Or track last choice
        [] // TODO: Add user memory
      )
      
      // Add scene to story
      const updatedStory = addDynamicScene(story, newScene)
      setStory(updatedStory)
      
      // Navigate to new scene
      setRun(prev => prev ? {
        ...prev,
        currentSceneId: newScene.id,
        history: [...prev.history, { sceneId: newScene.id }]
      } : prev)
      
    } catch (error) {
      console.error("Failed to generate scene:", error)
    } finally {
      setIsGenerating(false)
    }
  }

  const handleChoice = async (choiceId: string) => {
    if (!story || !run || !currentScene) return
    
    const choice = currentScene.choices.find(c => c.id === choiceId)
    if (!choice) return
    
    // Apply choice to story
    const newRun = applyChoice(story, run, choiceId)
    setRun(newRun)
    
    // Update character memory
    if (characterMemory) {
      try {
        const userId = storage.load().id
        const updatedMemory = await updateCharacterMemory(
          userId,
          story.characters[0].characterId,
          {
            narrative: currentScene.narrative,
            userChoice: choice.label,
            assessmentResult: assessResult
          }
        )
        setCharacterMemory(updatedMemory)
      } catch (error) {
        console.error('Failed to update character memory:', error)
      }
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      <h2 className="text-xl font-semibold mb-3">Choose Your Adventure</h2>

      {!story && (
        <div className="mb-4 flex items-center gap-2">
          <button onClick={() => setSelectedDifficulty("B1")} className={`px-3 py-1 rounded-full border ${selectedDifficulty === "B1" ? "bg-black text-white" : "bg-white"}`}>Intermediate B1</button>
          <button onClick={() => setSelectedDifficulty("B2")} className={`px-3 py-1 rounded-full border ${selectedDifficulty === "B2" ? "bg-black text-white" : "bg-white"}`}>Upper-Intermediate B2</button>
        </div>
      )}

      {loadingError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
          {loadingError}
          <button 
            onClick={() => { setLoadingError(null); setActiveStoryId(null); }}
            className="ml-2 text-sm underline"
          >
            Try again
          </button>
        </div>
      )}

      {!story && !loadingError && (
        <div className="grid sm:grid-cols-2 gap-4">
          {available.map((s) => (
            <button key={s.id} onClick={() => setActiveStoryId(s.id)} className="text-left p-4 rounded-xl border hover:shadow transition">
              <div className="text-sm text-gray-500">{s.difficulty}</div>
              <div className="font-medium">{s.title}</div>
            </button>
          ))}
        </div>
      )}

      {story && currentScene && (
        <div className="mt-4 space-y-3">
          <div className="text-sm text-gray-500">{story.title} • {story.difficulty}</div>

          <div className="rounded-xl border bg-white/80 overflow-hidden">
            {/* Image section with character and scene */}
            <div className="h-48 bg-gray-100 flex">
              {/* Character portrait section */}
              {characterImage && (
                <div className="w-1/3 h-48 bg-gradient-to-r from-amber-50 to-orange-50 flex items-center justify-center border-r border-gray-200">
                  <img 
                    src={characterImage} 
                    alt="Character" 
                    className="h-40 w-40 object-cover rounded-lg shadow-sm"
                    onError={(e) => {
                      // Hide character section if image fails to load
                      const target = e.target as HTMLImageElement
                      const parent = target.parentElement
                      if (parent) {
                        parent.style.display = 'none'
                      }
                    }}
                  />
                </div>
              )}
              
              {/* Scene image section */}
              <div className={`${characterImage ? 'w-2/3' : 'w-full'} h-48 bg-gray-100 flex items-center justify-center`}>
                {imgB64 ? (
                  <img src={imgB64} alt="Scene" className="h-48 w-full object-cover" />
                ) : (
                  <div className="h-6 w-2/3 animate-pulse rounded bg-gray-200" />
                )}
              </div>
            </div>
            
            <div className="p-4">
              <div className="mb-3 text-gray-800 whitespace-pre-wrap">{currentScene.narrative}</div>

              {currentScene.assessment && (
                <div className="mb-3 p-3 rounded-lg border bg-white">
                  <div className="text-sm text-gray-600 mb-2">Checkpoint: {currentScene.assessment.prompt}</div>

                  <div className="mt-2 flex items-center gap-2">
                    <input
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      placeholder="Say or type your answer…"
                      className="flex-1 rounded border px-2 py-1 text-sm"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && answer.trim() && !assessLoading) {
                          doAssess(answer.trim())
                        }
                      }}
                    />
                    <button
                      disabled={assessLoading || (!answer.trim())}
                      onClick={() => doAssess(answer.trim())}
                      className="text-xs px-2 py-1 rounded border disabled:opacity-50"
                    >
                      {assessLoading ? "Checking…" : "Check my answer"}
                    </button>
                    <button
                      onClick={() => doAssess(currentScene.assessment!.prompt)}
                      className="text-xs px-2 py-1 rounded border"
                    >
                      Check example
                    </button>
                  </div>

                  {assessResult && (
                    <div className="mt-2 text-sm">
                      <div className={`${assessResult.ok ? "text-green-700" : "text-amber-700"}`}>
                        {assessResult.ok ? "✓ Passed" : "Try again"} • Score: {assessResult.score} • Attempts left: {assessResult.attemptsRemaining}
                      </div>
                      {assessResult.feedback && <div className="mt-1">{assessResult.feedback}</div>}
                      {!assessResult.ok && (assessResult.next_hint || assessResult.retry_prompt) && (
                        <div className="mt-1 text-gray-700">Hint: {assessResult.next_hint || assessResult.retry_prompt}</div>
                      )}
                      <div className="mt-1 text-gray-700">
                        Say <em>{assessResult.correct}</em>
                        {assessResult.incorrect ? <>, not <em>{assessResult.incorrect}</em></> : null}
                        {assessResult.rule ? <> — {assessResult.rule}</> : null}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {currentScene.choices.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => canContinue && handleChoice(c.id)}
                    className={`px-3 py-2 rounded-full border bg-white transition text-sm ${!canContinue ? "opacity-50 cursor-not-allowed" : "hover:shadow-sm hover:scale-[1.02]"}`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {currentScene.choices.length === 0 && (
                <button
                  onClick={beginNextScene}
                  disabled={isGenerating}
                  className="px-4 py-2 bg-blue-500 text-white rounded-lg disabled:opacity-50"
                >
                  {isGenerating ? "Generating next scene..." : "Continue adventure →"}
                </button>
              )}

              <div className="mt-4 text-sm text-gray-500">
                <button
                  onClick={beginNextScene}
                  disabled={isGenerating}
                  className="px-4 py-2 bg-blue-500 text-white rounded-lg disabled:opacity-50"
                >
                  {isGenerating ? "Generating next scene..." : "Continue adventure →"}
                </button>
              </div>
            </div>
          </div>

          <div>
            <button onClick={() => { setStory(null); setRun(null); setActiveStoryId(null); setImgB64(null); setAssessResult(null); setAttempt(0); setAnswer(""); setLoadingError(null) }} className="text-sm text-gray-500 hover:underline">Back to stories</button>
          </div>
        </div>
      )}

      {characterMemory && (
        <div className="mt-4 p-3 bg-gray-50 rounded-lg text-xs">
          <div className="font-semibold">Character Memory:</div>
          <div>Relationship: {characterMemory.relationship.level}/100</div>
          <div>Facts: {characterMemory.facts.map((f: { fact: string }) => f.fact).join(', ')}</div>
        </div>
      )}
    </div>
  )
} 