"use client"

import { useEffect, useMemo, useState } from "react"
import type { Story, StoryRun, StoryScene } from "@/lib/story-engine"
import { loadStory, startRun, getScene, applyChoice } from "@/lib/story-engine"
import type { AssessResponse } from "@/lib/types"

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

  const available = useMemo(() => storyMeta.filter((s) => s.difficulty === selectedDifficulty), [selectedDifficulty])
  const currentScene: StoryScene | null = useMemo(() => {
    if (!story || !run) return null
    return getScene(story, run.currentSceneId) ?? null
  }, [story, run])

  // Get character image - simplified to always use the character image from story
  const characterImage = useMemo(() => {
    if (story?.character?.image) {
      return story.character.image
    }
    return null
  }, [story])

  // Load story when selected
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

  // Load scene image with client cache (for future AI-generated images)
  useEffect(() => {
    if (!story || !currentScene) return
    const key = `sceneimg:${story.id}:${currentScene.id}`
    const cached = imgCache[key] || (typeof window !== "undefined" ? localStorage.getItem(key) || "" : "")
    if (cached) {
      setImgB64(cached)
      return
    }
    setImgB64(null)
    /*
    TODO NEXT: This currently uses /api/scene-image, but I now want to use gemini-2.5-flash-image-preview which will require a different backend endpoint., but the code here may end up being somewhat similar so you can reeference this if helpful then delete afterwards;.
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
    })()*/
  }, [story, currentScene])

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
          type: currentScene.assessment?.type ?? "speak",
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

  // Handle choice selection - simplified for now
  const handleChoice = async (choiceId: string) => {
    if (!story || !run || !currentScene) return
    
    const choice = currentScene.choices.find(c => c.id === choiceId)
    if (!choice) return
    
    // For now, just apply the choice (later we'll generate next scene with AI)
    const newRun = applyChoice(story, run, choiceId)
    setRun(newRun)
    
    // TODO: Generate next scene with AI based on user choice
    console.log(`User chose: ${choice.label}`)
  }

  const isGated = !!currentScene?.assessment
  const maxAttempts = currentScene?.assessment?.maxAttempts ?? 3
  const canContinue = !isGated || assessResult?.ok || attempt >= maxAttempts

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
            <button key={s.id} onClick={() => setActiveStoryId(s.id)} className="text-left p-4 rounded-xl bg-orange-500 text-white border hover:shadow transition hover:bg-orange-600 hover:scale-105">
              <div className="text-sm text-orange-100">{s.difficulty}</div>
              <div className="font-medium">{s.title}</div>
            </button>
          ))}
        </div>
      )}

      {story && currentScene && (
        <div className="mt-4 space-y-3">
          <div className="text-sm text-gray-500">{story.title} • {story.difficulty}</div>

          <div className="rounded-xl border bg-white/80 overflow-hidden">
            {/* Character image section */}
            <div className="h-48 bg-gradient-to-r from-amber-50 to-orange-50 flex items-center justify-center">
              {characterImage ? (
                <img 
                  src={characterImage} 
                  alt={story.character.name}
                  className="h-44 w-44 object-cover rounded-lg shadow-lg"
                  onError={(e) => {
                    console.error("Failed to load character image:", characterImage)
                    const target = e.target as HTMLImageElement
                    target.style.display = 'none'
                  }}
                />
              ) : (
                <div className="h-44 w-44 bg-gray-200 rounded-lg flex items-center justify-center">
                  <span className="text-gray-400">No Image</span>
                </div>
              )}
            </div>
            
            <div className="p-4">
              <div className="mb-3">
                <div className="text-sm text-gray-600 mb-1">
                  {story.character.name} • {story.setting}
                </div>
                <div className="text-gray-800 whitespace-pre-wrap font-medium">
                  {currentScene.narrative}
                </div>
              </div>

              {currentScene.assessment && (
                <div className="mb-3 p-3 rounded-lg border bg-gray-50">
                  <div className="text-sm text-gray-600 mb-2">
                    <span className="font-semibold">Práctica:</span> {currentScene.assessment.prompt}
                  </div>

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
                      className="text-xs px-3 py-1 rounded border disabled:opacity-50 bg-blue-500 text-white hover:bg-blue-600"
                    >
                      {assessLoading ? "Evaluando..." : "Evaluar"}
                    </button>
                  </div>

                  {assessResult && (
                    <div className="mt-2 text-sm">
                      <div className={`${assessResult.ok ? "text-green-700" : "text-amber-700"}`}>
                        {assessResult.ok ? "✓ ¡Bien hecho!" : "Inténtalo de nuevo"} • Puntuación: {assessResult.score} • Intentos restantes: {assessResult.attemptsRemaining}
                      </div>
                      {assessResult.feedback && <div className="mt-1">{assessResult.feedback}</div>}
                      {!assessResult.ok && (assessResult.next_hint || assessResult.retry_prompt) && (
                        <div className="mt-1 text-gray-700">Pista: {assessResult.next_hint || assessResult.retry_prompt}</div>
                      )}
                      <div className="mt-1 text-gray-700">
                        Respuesta correcta: <em>{assessResult.correct}</em>
                        {assessResult.incorrect ? <>, no <em>{assessResult.incorrect}</em></> : null}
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
                    className={`px-4 py-2 rounded-full border bg-white transition text-sm ${!canContinue ? "opacity-50 cursor-not-allowed" : "hover:shadow-md hover:scale-[1.02] hover:bg-blue-50 border-blue-200"}`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {currentScene.choices.length === 0 && (
                <div className="text-center py-4 text-gray-500">
                  <p className="mb-2">¡Historia completada!</p>
                  <button 
                    onClick={() => { setStory(null); setRun(null); setActiveStoryId(null); setImgB64(null); setAssessResult(null); setAttempt(0); setAnswer(""); setLoadingError(null) }}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    Volver a las historias
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            <button onClick={() => { setStory(null); setRun(null); setActiveStoryId(null); setImgB64(null); setAssessResult(null); setAttempt(0); setAnswer(""); setLoadingError(null) }} className="text-sm text-gray-500 hover:underline">← Volver a las historias</button>
          </div>
        </div>
      )}
    </div>
  )
} 