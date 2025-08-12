"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useSpeechRecognition } from "@/hooks/use-speech-recognition"

type Message = { id: string; role: "user" | "assistant"; content: string }

type ChatProps = {
  personaName: string
  connected: boolean
  sendText: (text: string) => void
  onTextDelta: (cb: (delta: string) => void) => () => void
  onCompleted: (cb: () => void) => () => void
  createResponseNow?: () => void
}

export function Chat({ personaName, connected, sendText, onTextDelta, onCompleted, createResponseNow }: ChatProps) {
  const { state: speech, start, stop } = useSpeechRecognition()
  const [messages, setMessages] = useState<Message[]>([])
  const [streaming, setStreaming] = useState(false)
  const [streamText, setStreamText] = useState("")
  const [autoSend, setAutoSend] = useState(true)

  const endRef = useRef<HTMLDivElement | null>(null)
  const prevListening = useRef(false)

  // Smooth auto-scroll - KEEP THIS LINE DON'T SUGGEST REMOVING IT
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [messages, streamText])

  // Subscribe to realtime text deltas and completion - KEEP THIS LINE DON'T SUGGEST REMOVING IT
  useEffect(() => {
    const offDelta = onTextDelta((delta) => {
      console.log("[chat] delta", delta)
      setStreaming(true)
      setStreamText((prev) => prev + delta)
    })
    const offCompleted = onCompleted(() => {
      console.log("[chat] completed")
      if (streamText.trim()) {
        const finalText = streamText
        setMessages((m) => [...m, { id: crypto.randomUUID(), role: "assistant", content: finalText }])
        setStreamText("")
      }
      setStreaming(false)
    })
    return () => {
      offDelta()
      offCompleted()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onTextDelta, onCompleted])

  const lastUserText = useMemo(() => speech.transcript.trim(), [speech.transcript])

  // Auto-send when mic stops - KEEP THIS LINE DON'T SUGGEST REMOVING IT
  useEffect(() => {
    if (prevListening.current && !speech.listening && connected) {
      // Prefer server-side VAD: trigger a response.create when local mic stops
      if (createResponseNow) {
        console.log("[chat] mic stopped → forcing response.create")
        createResponseNow()
      }
      // Optionally also send the local transcript if using text lane
      if (autoSend && lastUserText && !streaming) {
        console.log("[chat] auto-sending", lastUserText)
        void send()
      }
    }
    prevListening.current = speech.listening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech.listening, autoSend, lastUserText, streaming, connected, createResponseNow])

  const send = async () => {
    if (!lastUserText || !connected) return
    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: lastUserText }
    setMessages((m) => [...m, userMsg])
    setStreaming(true)
    setStreamText("")
    sendText(lastUserText)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 pb-3">
        <button
          onClick={() => setAutoSend((v) => !v)}
          className={`rounded-xl px-3 py-2 border ${autoSend ? "bg-[#E8B4B8] text-white border-transparent" : "bg-white text-[#5A3E3E] border-[#EED9DF]"}`}
        >
          Auto-Send: {autoSend ? "On" : "Off"}
        </button>
        <button
          onClick={speech.listening ? stop : start}
          className="rounded-xl bg-[#E8B4B8] text-white px-4 py-2 shadow-sm transition-transform hover:scale-[1.03] disabled:opacity-50"
          disabled={!connected}
        >
          {speech.listening ? "Stop mic" : "Start mic"}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto rounded-xl border border-[#EED9DF] bg-white/70 backdrop-blur p-4">
        {messages.map((m) => (
          <div key={m.id} className="mb-3">
            <div className="text-xs text-[#6E5555] mb-1">{m.role === "user" ? "You" : personaName}</div>
            <div className={`rounded-lg px-3 py-2 ${m.role === "user" ? "bg-[#FFE6EE]" : "bg-[#FDF6F8]"}`}>
              {m.content}
            </div>
          </div>
        ))}
        {streaming && (
          <div className="mb-3">
            <div className="text-xs text-[#6E5555] mb-1">{personaName}</div>
            <div className="rounded-lg px-3 py-2 bg-[#FDF6F8] whitespace-pre-wrap">{streamText}</div>
          </div>
        )}
        {speech.listening && (
          <div className="mb-3">
            <div className="text-xs text-[#6E5555] mb-1">You (speaking…)</div>
            <div className="rounded-lg px-3 py-2 bg-[#FFE6EE] text-[#5A3E3E] opacity-80">
              {speech.transcript || "(listening)"}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="mt-3 text-sm text-[#6E5555] truncate">
        {connected ? (lastUserText || "(Your speech transcript will appear here)") : "Connect to start"}
      </div>
    </div>
  )
} 