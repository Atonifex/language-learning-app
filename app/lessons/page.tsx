"use client"

import { useEffect, useMemo, useState } from "react"
import type { Story, StoryRun, StoryScene } from "@/lib/story-engine"
import { loadStory, startRun, getScene, applyChoice } from "@/lib/story-engine"

const storyMeta = [
  { id: "cafe-b1", title: "Café en Barcelona", difficulty: "B1" },
  { id: "backpacking-b1", title: "Mochila por Latinoamérica", difficulty: "B1" },
  { id: "cia-b2", title: "Operativo en CDMX", difficulty: "B2" },
]

export default function LessonsPage() {
  const [selectedDifficulty, setSelectedDifficulty] = useState<"B1" | "B2">("B1")
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null)
  const [story, setStory] = useState<Story | null>(null)
  const [run, setRun] = useState<StoryRun | null>(null)

  const available = useMemo(() => storyMeta.filter((s) => s.difficulty === selectedDifficulty), [selectedDifficulty])
  const currentScene: StoryScene | null = useMemo(() => {
    if (!story || !run) return null
    return getScene(story, run.currentSceneId) ?? null
  }, [story, run])

  useEffect(() => {
    if (!activeStoryId) return
    ;(async () => {
      try {
        const s = await loadStory(activeStoryId)
        setStory(s)
        setRun(startRun(s))
      } catch (error) {
        console.error("Failed to load story:", error)
      }
    })()
  }, [activeStoryId])

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-semibold mb-4">Choose Your Adventure</h1>

      {!story && (
        <div className="mb-6 flex items-center gap-2">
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
        <div className="mt-6 space-y-4">
          <div className="text-sm text-gray-500">{story.title} • {story.difficulty}</div>
          <div className="rounded-xl border bg-white/80 p-4">
            <div className="mb-3 text-gray-800 whitespace-pre-wrap">{currentScene.narrative}</div>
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

          <div>
            <button onClick={() => { setStory(null); setRun(null); setActiveStoryId(null) }} className="text-sm text-gray-500 hover:underline">Back to stories</button>
          </div>
        </div>
      )}
    </div>
  )
} 