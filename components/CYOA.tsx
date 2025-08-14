"use client"

import { useEffect, useMemo, useState } from "react"
import type { Story, StoryRun, StoryScene } from "@/lib/story-engine"
import { loadStory, startRun, getScene, applyChoice } from "@/lib/story-engine"

// TODO: move to a database / shouldn't this just load dynamically?
const storyMeta = [
  { id: "cafe-b1", title: "Café en Barcelona", difficulty: "B1" },
  { id: "backpacking-b1", title: "Mochila por Latinoamérica", difficulty: "B1" },
  { id: "cia-b2", title: "Operativo en CDMX", difficulty: "B2" },
]

const imgCache: Record<string, string> = {}

export default function CYOA() {
  const [selectedDifficulty, setSelectedDifficulty] = useState<"B1" | "B2">("B1")
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null)
  const [story, setStory] = useState<Story | null>(null)
  const [run, setRun] = useState<StoryRun | null>(null)
  const [imgB64, setImgB64] = useState<string | null>(null)
  const [assessResult, setAssessResult] = useState<any>(null)
  const [assessLoading, setAssessLoading] = useState(false)

  const available = useMemo(() => storyMeta.filter((s) => s.difficulty === selectedDifficulty), [selectedDifficulty])
  const currentScene: StoryScene | null = useMemo(() => {
    if (!story || !run) return null
    return getScene(story, run.currentSceneId) ?? null
  }, [story, run])

  useEffect(() => {
    if (!activeStoryId) return
    ;(async () => {
      const s = await loadStory(activeStoryId)
      setStory(s)
      setRun(startRun(s))
    })()
  }, [activeStoryId])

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
    const prompt = `${story.setting}, ${currentScene.image_prompt_seed || "scene illustration"}`
    ;(async () => {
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
    })()
  }, [story, currentScene])

  const doAssess = async (text: string) => {
    setAssessLoading(true)
    setAssessResult(null)
    try {
      const res = await fetch("/api/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, tags: currentScene?.language_focus || [], level: story?.difficulty || "B1", locale: "es-ES" })
      })
      const data = await res.json()
      setAssessResult(data)
    } finally {
      setAssessLoading(false)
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

      {!story && (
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
            <div className="h-48 bg-gray-100 flex items-center justify-center">
              {imgB64 ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imgB64} alt="Scene" className="h-48 w-full object-cover" />
              ) : (
                <div className="h-6 w-2/3 animate-pulse rounded bg-gray-200" />
              )}
            </div>
            <div className="p-4">
              <div className="mb-3 text-gray-800 whitespace-pre-wrap">{currentScene.narrative}</div>

              {currentScene.assessment && (
                <div className="mb-3 p-3 rounded-lg border bg-white">
                  <div className="text-sm text-gray-600 mb-2">Checkpoint: {currentScene.assessment.prompt}</div>
                  <button onClick={() => doAssess(currentScene.assessment!.prompt)} className="text-xs px-2 py-1 rounded border">Check example</button>
                  {assessLoading && <div className="text-xs text-gray-500 mt-2">Evaluating…</div>}
                  {assessResult && (
                    <div className="mt-2 text-sm">
                      {assessResult.ok ? (
                        <div className="text-green-700">¡Bien!</div>
                      ) : (
                        <div className="text-amber-700">Casi…</div>
                      )}
                      <div>
                        Say <em>{assessResult.correct}</em>, not <em>{assessResult.incorrect}</em> because {assessResult.rule}. Try saying it one more time!
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {currentScene.choices.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setRun((r) => (r && story ? applyChoice(story, r, c.id) : r))}
                    className="px-3 py-2 rounded-full border bg-white hover:shadow-sm hover:scale-[1.02] transition text-sm"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <button onClick={() => { setStory(null); setRun(null); setActiveStoryId(null); setImgB64(null); setAssessResult(null) }} className="text-sm text-gray-500 hover:underline">Back to stories</button>
          </div>
        </div>
      )}
    </div>
  )
} 