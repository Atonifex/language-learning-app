"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useSpeechRecognition } from "@/hooks/use-speech-recognition"

type Message = { id: string; role: "user" | "assistant"; content: string }

export function Chat({ personaName }: { personaName: string }) {
  const { state: speech, start, stop } = useSpeechRecognition()
  const [messages, setMessages] = useState<Message[]>([])
  const [streaming, setStreaming] = useState(false)
  const [streamText, setStreamText] = useState("")

  const containerRef = useRef<HTMLDivElement | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)

  // Smooth auto-scroll when content grows
  useEffect(() => {
    const el = endRef.current
    if (!el) return
    el.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [messages, streamText])

  const lastUserText = useMemo(() => speech.transcript.trim(), [speech.transcript])

  const send = async () => {
    if (!lastUserText) return
    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: lastUserText }
    setMessages((m) => [...m, userMsg])

    setStreaming(true)
    setStreamText("")

    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: `${personaName}: ${lastUserText}` }),
    })

    const reader = res.body?.getReader()
    const decoder = new TextDecoder()
    if (!reader) {
      setStreaming(false)
      return
    }
    let full = ""
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      full += decoder.decode(value, { stream: true })
      setStreamText(full)
    }
    setStreaming(false)
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "assistant", content: full }])
  }

  return (
    <div className="flex h-full flex-col">
      <div ref={containerRef} className="flex-1 overflow-y-auto rounded-xl border border-[#EED9DF] bg-white/70 backdrop-blur p-4">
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
            <div className="rounded-lg px-3 py-2 bg-[#FDF6F8]">{streamText}</div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={speech.listening ? stop : start}
          className="rounded-xl bg-[#E8B4B8] text-white px-4 py-2 shadow-sm transition-transform hover:scale-[1.03]"
        >
          {speech.listening ? "Stop mic" : "Start mic"}
        </button>
        <button
          onClick={send}
          disabled={!lastUserText}
          className="rounded-xl bg-white text-[#5A3E3E] px-4 py-2 border border-[#EED9DF] disabled:opacity-50"
        >
          Send
        </button>
        <div className="text-sm text-[#6E5555] truncate">{lastUserText || "(Your speech transcript will appear here)"}</div>
      </div>
    </div>
  )
} 