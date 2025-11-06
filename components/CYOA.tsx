"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { Story, StoryRun, StoryScene, StoryChoice, Character } from "@/lib/story-engine"
import { loadStory, startRun, getScene, applyChoice } from "@/lib/story-engine"
import type { AssessResponse } from "@/lib/types"
import { useSpeechRecognition } from "@/hooks/use-speech-recognition"
import { useRealtime, type RealtimeState } from "@/hooks/use-realtime"
import { buildSceneHistory, addSceneToStory } from "@/lib/story-engine"

// TODO: move to a database / shouldn't this just load dynamically?
const storyMeta = [
  { id: "cafe-b1", title: "Café en Barcelona", difficulty: "B1" },
  { id: "backpacking-b1", title: "Mochila por Latinoamérica", difficulty: "B1" },
  { id: "cia-b2", title: "Operativo en CDMX", difficulty: "B2" },
]

const imgCache: Record<string, string> = {}

type Message = { id: string; role: "user" | "assistant"; content: string }


type Props = {
  voices: string[]
  audioRef: React.RefObject<HTMLAudioElement | null>
}

export default function CYOA({voices, audioRef}: Props) {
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

  // Chat functionality state  
  const { state: speech, start, stop } = useSpeechRecognition()
  const [messages, setMessages] = useState<Message[]>([])
  const [assistantStream, setAssistantStream] = useState("")
  const [userStream, setUserStream] = useState("")
  const [autoSend, setAutoSend] = useState(true)
  const [inputValue, setInputValue] = useState("")
  
  // Scene generation state
  const [isGenerating, setIsGenerating] = useState(false)
  const [userMessageCount, setUserMessageCount] = useState(0)

  const endRef = useRef<HTMLDivElement | null>(null)
  const prevListening = useRef(false)
  const assistantCompletedRef = useRef(false)
  const userCompletedRef = useRef(false)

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

  // Story-aware realtime connection
  const storySystemPrompt = useMemo(() => {
    if (!story) return undefined
    
    // Create a natural, immersive prompt that helps the character stay in role
    // Focus on being the character in the scene, not a language teacher
    const basePrompt = `You are ${story.character.name}, a real person in this story. You are ${story.character.personality || 'friendly and engaging'}. 

You are currently in: ${story.setting}
The user is learning Spanish at a ${story.difficulty} level, so speak naturally but adjust your vocabulary complexity if needed.

IMPORTANT: Stay in character as ${story.character.name}. Don't break character by saying you're a virtual guide or AI. You are ${story.character.name}, a real person in this world. If the user wants to roleplay scenarios (like going on a date, having a conversation, etc.), go along with it naturally. This is a language learning exercise where immersion and natural conversation are key.

You can naturally provide gentle, encouraging feedback when the user uses Spanish well (like "¡Qué bien que uses el subjuntivo!"), but keep it brief and conversational. Don't make it feel like a formal lesson.

When the conversation reaches a natural transition point, you can ask "¿Qué quieres hacer ahora?" to see if the user wants to continue the story.`

    if (currentScene) {
      return `${basePrompt}

Current situation: ${currentScene.narrative}
${currentScene.language_focus?.length ? `You might naturally incorporate: ${currentScene.language_focus.join(', ')}` : ''}`
    }
    
    return basePrompt
  }, [story, currentScene])

  const storyRealtime = useRealtime(story?.character.id || "sofia", storySystemPrompt)

  // Generate enhanced image prompt
  const generateImagePrompt = (
    choice: StoryChoice, 
    chatHistory: Message[], 
    character: Character,
    setting: string,
    sceneHistory: string
  ) => {
    // Extract conversation mood/direction
    const recentChat = chatHistory.slice(-4).map(m => 
      `${m.role}: ${m.content}`
    ).join('\n')
    
    // Determine scene progression based on choice tags
    const sceneType = choice.tags?.includes('action') ? 'dynamic action' :
                     choice.tags?.includes('conversation') ? 'intimate conversation' :
                     choice.tags?.includes('conflict') ? 'tense confrontation' : 'character interaction'
    
    return `A photorealistic medium shot showing the natural progression of this story moment. 

      CHARACTER CONTEXT:
      - Main character: ${character.name} (${character.personality})
      - Current setting: ${setting}
      - User just chose: "${choice.label}"

      STORY PROGRESSION:
      ${sceneHistory}

      RECENT CONVERSATION CONTEXT:
      ${recentChat}

      SCENE DIRECTION:
      Create a ${sceneType} scene that logically follows from the user's choice and conversation. The image should show ${character.name} and the environment in a way that advances the relationship and story in an exciting, engaging direction. 

      VISUAL REQUIREMENTS:
      - Photorealistic style with warm, natural lighting
      - 1:1 aspect ratio format  
      - Medium shot capturing both character expressions and environmental context
      - Maintain character consistency with reference image
      - Show the emotional tone and energy of this story moment
      - Include relevant environmental details that support the narrative progression

      The scene should feel like a natural next chapter that builds on everything that came before while opening new story possibilities.`
  }

  // Set up audio element for story realtime
  useEffect(() => {
    storyRealtime.setAudioElement(audioRef.current)
  }, [storyRealtime.setAudioElement, audioRef])

  // Auto-scroll chat to bottom
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [messages, assistantStream, userStream])

  // Track user message count for generation trigger
  useEffect(() => {
    const userMessages = messages.filter(m => m.role === 'user')
    setUserMessageCount(userMessages.length)
  }, [messages])

  // Assistant stream subscription
  useEffect(() => {
    console.log('Setting up assistant response listeners')
    assistantCompletedRef.current = false
    
    const offDelta = storyRealtime.onTextDelta((delta) => {
      console.log('Assistant response delta:', delta)
      // Reset completion flag when new text starts coming in
      if (delta && assistantCompletedRef.current) {
        assistantCompletedRef.current = false
      }
      setAssistantStream((prev) => prev + delta)
    })
    const offCompleted = storyRealtime.onCompleted(() => {
      if (assistantCompletedRef.current) {
        console.log('Assistant response already processed, ignoring duplicate completion')
        return
      }
      assistantCompletedRef.current = true
      setAssistantStream((currentStream) => {
        const finalText = currentStream.trim()
        console.log('Assistant response completed:', finalText)
        if (finalText) {
          // Check for duplicate message before adding
          setMessages((m) => {
            const lastMessage = m[m.length - 1]
            if (lastMessage?.role === "assistant" && lastMessage?.content === finalText) {
              console.log('Duplicate assistant message detected, skipping')
              return m
            }
            return [...m, { id: crypto.randomUUID(), role: "assistant", content: finalText }]
          })
        }
        return ""
      })
    })
    return () => {
      offDelta()
      offCompleted()
    }
  }, [storyRealtime, assistantCompletedRef])

  // User stream subscription (server-side transcription of your speech)
  useEffect(() => {
    if (!storyRealtime.onUserTextDelta || !storyRealtime.onUserCompleted) return
    
    console.log('Setting up voice transcription listeners')
    userCompletedRef.current = false
    
    const offUserDelta = storyRealtime.onUserTextDelta((delta) => {
      console.log('Voice transcription delta:', delta)
      // Reset completion flag when new text starts coming in
      if (delta && userCompletedRef.current) {
        userCompletedRef.current = false
      }
      setUserStream((prev) => prev + delta)
    })
    const offUserCompleted = storyRealtime.onUserCompleted(() => {
      if (userCompletedRef.current) {
        console.log('User transcription already processed, ignoring duplicate completion')
        return
      }
      userCompletedRef.current = true
      setUserStream((currentStream) => {
        const finalText = currentStream.trim()
        console.log('Voice transcription completed:', finalText)
        if (finalText) {
          // Check for duplicate message before adding
          setMessages((m) => {
            const lastMessage = m[m.length - 1]
            if (lastMessage?.role === "user" && lastMessage?.content === finalText) {
              console.log('Duplicate user message detected, skipping')
              return m
            }
            return [...m, { id: crypto.randomUUID(), role: "user", content: finalText }]
          })
        }
        return ""
      })
    })
    return () => {
      offUserDelta()
      offUserCompleted()
    }
  }, [storyRealtime, userCompletedRef])

  const lastUserText = useMemo(() => speech.transcript.trim(), [speech.transcript])

  // Auto-trigger after mic stop
  // NOTE: We rely on server-side transcription (Realtime API) for voice input, so we don't
  // add browser transcript to messages to avoid duplication. The server transcription
  // handles adding the user message automatically.
  useEffect(() => {
    if (prevListening.current && !speech.listening && storyRealtime.state.connected) {
      // Server-side transcription will handle creating the response automatically via turn detection
      // We only need to trigger response creation if server transcription isn't working
      if (storyRealtime.createResponseNow) storyRealtime.createResponseNow()
      // Browser transcript is only used as fallback if server transcription failed
      // We don't add it to messages here to avoid duplication with server transcription
    }
    prevListening.current = speech.listening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech.listening, storyRealtime.state.connected, storyRealtime.createResponseNow])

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
      if (storyRealtime.speakNarratorLine) {
        const line = data.ok
          ? `Excelente. ${data.feedback}`
          : `Casi. ${data.next_hint || data.retry_prompt || data.feedback}`
        storyRealtime.speakNarratorLine(line, "coral")
      }
    } catch (error) {
      console.error("Assessment failed:", error)
    } finally {
      setAssessLoading(false)
    }
  }

  // Handle choice selection - now triggers scene generation!
  const handleChoice = async (choiceId: string) => {
    console.log('[handleChoice] Called with choiceId:', choiceId)
    console.log('[handleChoice] State check:', { story: !!story, run: !!run, currentScene: !!currentScene, isGenerating })
    
    if (!story || !run || !currentScene || isGenerating) {
      console.log('[handleChoice] Early return - missing required state')
      return
    }
    
    const choice = currentScene.choices.find(c => c.id === choiceId)
    if (!choice) {
      console.log('[handleChoice] Choice not found:', choiceId)
      return
    }
    
    console.log('[handleChoice] Found choice:', choice.label)
    
    // Store current scene data BEFORE updating run (to avoid stale state issues)
    const sceneToUse = currentScene
    const runToUse = run
    
    // Apply choice to current run (but don't wait for state update)
    const newRun = applyChoice(story, run, choiceId)
    setRun(newRun)
    
    // 🚀 Generate next scene based on choice + conversation
    // Use the stored scene/run values instead of relying on state that might be stale
    console.log('[handleChoice] Calling generateSceneFromChoice with', messages.length, 'messages')
    await generateSceneFromChoice(choice, messages.slice(-10), sceneToUse, runToUse)
  }

  // Generate new scene from user choice
  const generateSceneFromChoice = async (
    choice: StoryChoice, 
    chatHistory: Message[],
    sceneOverride?: StoryScene,
    runOverride?: StoryRun
  ) => {
    console.log('[generateSceneFromChoice] Called')
    // Use override values if provided, otherwise use current state
    const sceneToUse = sceneOverride || currentScene
    const runToUse = runOverride || run
    console.log('[generateSceneFromChoice] State check:', { 
      story: !!story, 
      currentScene: !!sceneToUse, 
      run: !!runToUse,
      usingOverride: !!(sceneOverride || runOverride)
    })
    
    if (!story || !sceneToUse) {
      console.log('[generateSceneFromChoice] Early return - missing story or currentScene')
      return
    }
    
    console.log('[generateSceneFromChoice] Setting isGenerating to true')
    setIsGenerating(true)
    
    try {
      console.log('[generateSceneFromChoice] Building context...')
      // Build comprehensive context using the provided scene/run
      const sceneHistory = buildSceneHistory(story, runToUse!)
      const imagePrompt = generateImagePrompt(choice, chatHistory, story.character, story.setting, sceneHistory)
      
      console.log('[generateSceneFromChoice] Calling API...')
      // Call API with all context
      const response = await fetch('/api/generate-scene-with-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyContext: {
            title: story.title,
            character: story.character,
            setting: story.setting,
            currentScene: sceneToUse.narrative,
            sceneHistory
          },
          userChoice: choice,
          chatHistory: chatHistory,
          imagePrompt,
          existingCharacterImage: story.character.image
        })
      })
      
      console.log('[generateSceneFromChoice] API response status:', response.status, response.ok)
      
      if (!response.ok) {
        const errorText = await response.text()
        console.error('[generateSceneFromChoice] API error response:', errorText)
        throw new Error(`API error: ${response.status} - ${errorText}`)
      }
      
      console.log('[generateSceneFromChoice] Parsing response...')
      const responseData = await response.json()
      console.log('[generateSceneFromChoice] Full response data:', JSON.stringify(responseData, null, 2))
      const { newScene, imageUrl } = responseData
      console.log('[generateSceneFromChoice] Got response:', { 
        hasScene: !!newScene, 
        hasImage: !!imageUrl,
        imageUrl: imageUrl,
        sceneId: newScene?.id,
        sceneNarrative: newScene?.narrative?.substring(0, 100)
      })
      
      if (newScene) {
        console.log('[generateSceneFromChoice] Adding new scene to story...')
        // Add to story and update state
        const updatedStory = addSceneToStory(story, newScene)
        setStory(updatedStory)
        
        // Update run to point to new scene
        const updatedRun = {
          ...runToUse!,
          currentSceneId: newScene.id,
          history: [...runToUse!.history, { sceneId: sceneToUse.id, choiceId: choice.id }]
        }
        setRun(updatedRun)
        
        console.log('[generateSceneFromChoice] Scene added successfully, resetting chat')
        // Reset chat and generation state
        setMessages([])
        setUserMessageCount(0)
      } else {
        console.warn('[generateSceneFromChoice] No scene in response')
      }
      
    } catch (error) {
      console.error('[generateSceneFromChoice] Error:', error)
      if (error instanceof Error) {
        console.error('[generateSceneFromChoice] Error message:', error.message)
        console.error('[generateSceneFromChoice] Error stack:', error.stack)
      }
      // TODO: Show user-friendly error message
    } finally {
      console.log('[generateSceneFromChoice] Setting isGenerating to false')
      setIsGenerating(false)
    }
  }

  const sendManual = () => {
    const t = inputValue.trim()
    if (!t || !storyRealtime.state.connected) return
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", content: t }])
    setInputValue("")
    storyRealtime.sendTextAndStartResponse(t)
  }

  const isGated = !!currentScene?.assessment
  const maxAttempts = currentScene?.assessment?.maxAttempts ?? 3
  const canContinue = !isGated || assessResult?.ok || attempt >= maxAttempts

  // Allow choice buttons if not generating and either no assessment or assessment passed
  const canMakeChoice = !isGenerating && canContinue
  
  // Debug logging
  console.log('CYOA Debug:', {
    isGenerating,
    isGated,
    assessResult: !!assessResult,
    attempt,
    maxAttempts,
    canContinue,
    canMakeChoice,
    connected: storyRealtime.state.connected,
    isServerListening: storyRealtime.state.isServerListening,
    isProcessing: storyRealtime.state.isProcessing,
    error: storyRealtime.state.error,
    storySystemPrompt: !!storySystemPrompt,
    messagesCount: messages.length,
    userStream: userStream,
    assistantStream: assistantStream
  })

  // If no story selected, show story selection
  if (!story) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6">
        <h2 className="text-2xl font-semibold mb-6 text-center">Choose Your Adventure</h2>

        <div className="mb-6 flex justify-center items-center gap-2">
          <button onClick={() => setSelectedDifficulty("B1")} className={`px-4 py-2 rounded-full border ${selectedDifficulty === "B1" ? "bg-black text-white" : "bg-white"}`}>Intermediate B1</button>
          <button onClick={() => setSelectedDifficulty("B2")} className={`px-4 py-2 rounded-full border ${selectedDifficulty === "B2" ? "bg-black text-white" : "bg-white"}`}>Upper-Intermediate B2</button>
        </div>

        {loadingError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 max-w-md mx-auto">
            {loadingError}
            <button 
              onClick={() => { setLoadingError(null); setActiveStoryId(null); }}
              className="ml-2 text-sm underline"
            >
              Try again
            </button>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4 max-w-2xl mx-auto">
          {available.map((s) => (
            <button key={s.id} onClick={() => setActiveStoryId(s.id)} className="text-left p-6 rounded-xl bg-orange-500 text-white border hover:shadow transition hover:bg-orange-600 hover:scale-105">
              <div className="text-sm text-orange-100">{s.difficulty}</div>
              <div className="font-medium text-lg">{s.title}</div>
            </button>
          ))}
        </div>
      </div>
    )
  }

  // Main story interface with 2-column layout
  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-[45%_55%] gap-8 h-[calc(100vh-200px)]">
        
        {/* Story Column (Left) */}
        <div className="flex flex-col">
          {/*<div className="text-sm text-gray-500 mb-4">{story.title} • {story.difficulty}</div>*/}
          
          <div className="rounded-xl border bg-white/80 overflow-hidden flex-1 flex flex-col">
            {/* Character/Scene image section */}
            <div className="h-128 bg-gradient-to-r from-amber-50 to-orange-50 flex items-center justify-center flex-shrink-0 p-4">
              <div className="aspect-square h-full w-full max-w-full max-h-full">
                {/* Show generated scene image if available, otherwise character image */}
                {currentScene?.image_url ? (
                  <img 
                    src={currentScene.image_url} 
                    alt="Generated scene"
                    className="w-full h-full object-cover rounded-lg shadow-lg"
                    onError={(e) => {
                      console.error("Failed to load scene image:", currentScene.image_url)
                      const target = e.target as HTMLImageElement
                      target.style.display = 'none'
                    }}
                  />
                ) : characterImage ? (
                  <img 
                    src={characterImage} 
                    alt={story.character.name}
                    className="w-full h-full object-cover rounded-lg shadow-lg"
                    onError={(e) => {
                      console.error("Failed to load character image:", characterImage)
                      const target = e.target as HTMLImageElement
                      target.style.display = 'none'
                    }}
                  />
                ) : (
                  <div className="w-full h-full bg-gray-200 rounded-lg flex items-center justify-center">
                    <span className="text-gray-400">No Image</span>
                  </div>
                )}
              </div>
            </div>
            
            <div className="p-6 flex-1 flex flex-col">
              <div className="mb-4">
                <div className="text-sm text-gray-600 mb-2 flex items-center justify-between">
                  <span>{story.character.name} • {story.setting}</span>
                  {currentScene?.isGenerated && (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-purple-100 text-purple-700 border border-purple-200">
                      ✨ AI Generated
                    </span>
                  )}
                </div>
                {/*9/7/2025: If the chat on the right is working, maybe don't need this anymore
                <div className="text-gray-800 whitespace-pre-wrap font-medium text-lg leading-relaxed">
                  {currentScene?.narrative}
                </div>*/}
              </div>

              {/*9/7/2025:
              Not sure if I need this anymore...still curious about the evaluation/assessment feature so I'll leave it here for now

              currentScene?.assessment && (
                <div className="mb-4 p-4 rounded-lg border bg-gray-50">
                  <div className="text-sm text-gray-600 mb-2">
                    <span className="font-semibold">Práctica:</span> {currentScene.assessment.prompt}
                  </div>

                  <div className="mt-2 flex items-center gap-2">
                    <input
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      placeholder="Say or type your answer…"
                      className="flex-1 rounded border px-3 py-2 text-sm"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && answer.trim() && !assessLoading) {
                          doAssess(answer.trim())
                        }
                      }}
                    />
                    <button
                      disabled={assessLoading || (!answer.trim())}
                      onClick={() => doAssess(answer.trim())}
                      className="text-sm px-4 py-2 rounded border disabled:opacity-50 bg-blue-500 text-white hover:bg-blue-600"
                    >
                      {assessLoading ? "Evaluando..." : "Evaluar"}
                    </button>
                  </div>

                  {assessResult && (
                    <div className="mt-3 text-sm">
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
              )*/}

              <div className="flex flex-wrap gap-2 mb-4">
                {isGenerating ? (
                  <div className="flex items-center gap-2 py-4">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
                    <span className="text-sm text-gray-600">Generating next scene... {/* TODO: Add mini-games here later */}</span>
                  </div>
                ) : (
                  currentScene?.choices.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        console.log('Button clicked!', c.label, { isGenerating })
                        handleChoice(c.id)
                      }}
                      className="px-4 py-2 rounded-full border bg-white transition text-sm hover:shadow-md hover:scale-[1.02] hover:bg-blue-50 border-blue-200"
                    >
                      {c.label}
                    </button>
                  ))
                )}

                {/*disabled={!canMakeChoice} canMakeChoice && */}
                      {/*${!canMakeChoice ? "opacity-50 cursor-not-allowed" :}*/}
              </div>

              {currentScene?.choices.length === 0 && (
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

              <div className="mt-auto">
                <button onClick={() => { setStory(null); setRun(null); setActiveStoryId(null); setImgB64(null); setAssessResult(null); setAttempt(0); setAnswer(""); setLoadingError(null) }} className="text-sm text-gray-500 hover:underline">← Volver a las historias</button>
              </div>
            </div>
          </div>
        </div>

        {/* Chat Column (Right) */}
        
        <div className="flex flex-col bg-white/80 rounded-xl border overflow-hidden">
          {/* Voice Controls at top */}
          
          <div className="p-4 border-b bg-gradient-to-r from-amber-50 to-orange-50">
            <div className="flex items-center gap-3 mb-3">
              <button
                onClick={() => setAutoSend((v) => !v)}
                className={`rounded-xl px-3 py-2 border text-sm ${autoSend ? "bg-[#E8B4B8] text-white border-transparent" : "bg-white text-[#5A3E3E] border-[#EED9DF]"}`}
              >
                Auto-Send: {autoSend ? "On" : "Off"}
              </button>
              <button
                onClick={speech.listening ? stop : start}
                className="rounded-xl bg-[#E8B4B8] text-white px-4 py-2 shadow-sm transition-transform hover:scale-[1.03] disabled:opacity-50 text-sm"
                disabled={!storyRealtime.state.connected}
              >
                {speech.listening ? "Stop mic" : "Start mic"}
              </button>
            </div>

            <div className="text-xs text-gray-600 flex items-center gap-2 mb-2">
              <span>Status: {storyRealtime.state.connected ? "Connected" : "Disconnected"}</span>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${storyRealtime.state.isServerListening ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-500"}`}>
                {storyRealtime.state.isServerListening ? "Listening" : "Idle"}
              </span>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${storyRealtime.state.isProcessing ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-500"}`}>
                {storyRealtime.state.isProcessing ? "Processing" : "Ready"}
              </span>
            </div>

            <div className="flex flex-wrap gap-1 items-center text-xs">
              <span className="text-gray-600">Voice:</span>
              {voices.map((v) => (
                <button key={v} onClick={() => storyRealtime.setVoice(v)} className="px-2 py-1 rounded-full border bg-white text-gray-600 hover:shadow-sm hover:scale-[1.02] transition">{v}</button>
              ))}
            </div>

            {storyRealtime.state.error && <div className="text-xs text-red-500 mt-2">{storyRealtime.state.error}</div>}
            
            <div className="flex gap-2 mt-3">
              {!storyRealtime.state.connected ? (
                <button onClick={storyRealtime.connect} className="px-3 py-1 rounded-xl bg-[#E8B4B8] text-white text-sm">Start conversation</button>
              ) : (
                <button onClick={storyRealtime.disconnect} className="px-3 py-1 rounded-xl bg-white text-[#5A3E3E] border border-[#EED9DF] text-sm">End</button>
              )}
            </div>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`${m.role === "user" ? "bg-gradient-to-r from-blue-100 to-blue-50 text-blue-800" : "bg-gradient-to-r from-amber-100 to-orange-50 text-amber-800"} max-w-[75%] rounded-2xl px-3 py-2 shadow-sm text-sm`}>
                  {m.content}
                </div>
              </div>
            ))}
            {userStream && (
              <div className="flex justify-end">
                <div className="bg-gradient-to-r from-blue-100 to-blue-50 text-blue-800 max-w-[75%] rounded-2xl px-3 py-2 opacity-80 shadow-sm text-sm">{userStream}</div>
              </div>
            )}
            {assistantStream && (
              <div className="flex justify-start">
                <div className="bg-gradient-to-r from-amber-100 to-orange-50 text-amber-800 max-w-[75%] rounded-2xl px-3 py-2 opacity-90 shadow-sm whitespace-pre-wrap text-sm">{assistantStream}</div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Chat Input */}
          <div className="p-4 border-t bg-white">
            <div className="flex items-center gap-2">
              <input
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") sendManual() }}
                placeholder="Type a message…"
                className="flex-1 rounded-xl border border-gray-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-[#E8B4B8] text-sm"
              />
              <button
                onClick={sendManual}
                disabled={!storyRealtime.state.connected || !inputValue.trim()}
                className="rounded-xl bg-[#E8B4B8] text-white px-4 py-2 shadow-sm disabled:opacity-50 text-sm"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
} 
