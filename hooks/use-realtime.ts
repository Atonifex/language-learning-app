"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export type RealtimeState = {
  connected: boolean
  error?: string
}

export type TextDeltaCallback = (delta: string) => void
export type CompletedCallback = () => void

export function useRealtime(personaId: string) {
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const [state, setState] = useState<RealtimeState>({ connected: false })
  const audioElRef = useRef<HTMLAudioElement | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)

  const textDeltaListeners = useRef<Set<TextDeltaCallback>>(new Set())
  const completedListeners = useRef<Set<CompletedCallback>>(new Set())

  const setAudioElement = useCallback((el: HTMLAudioElement | null) => {
    audioElRef.current = el
  }, [])

  const emitTextDelta = useCallback((delta: string) => {
    for (const cb of textDeltaListeners.current) cb(delta)
  }, [])
  const emitCompleted = useCallback(() => {
    for (const cb of completedListeners.current) cb()
  }, [])

  const onTextDelta = useCallback((cb: TextDeltaCallback) => {
    textDeltaListeners.current.add(cb)
    return () => textDeltaListeners.current.delete(cb)
  }, [])

  const onCompleted = useCallback((cb: CompletedCallback) => {
    completedListeners.current.add(cb)
    return () => completedListeners.current.delete(cb)
  }, [])

  const disconnect = useCallback(() => {
    dcRef.current?.close()
    dcRef.current = null
    pcRef.current?.getSenders().forEach((s) => s.track?.stop())
    pcRef.current?.close()
    pcRef.current = null
    micStreamRef.current?.getTracks().forEach((t) => t.stop())
    micStreamRef.current = null
    setState({ connected: false })
  }, [])

  const handleDataMessage = useCallback((event: MessageEvent) => {
    try {
      const msg = JSON.parse(typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data))
      // Example events:
      // { type: "response.delta", delta: { type: "output_text.delta", text: "..." } }
      // { type: "response.completed" }
      if (msg?.type === "response.delta") {
        const text = msg?.delta?.text ?? msg?.delta?.content ?? ""
        if (typeof text === "string" && text) emitTextDelta(text)
      } else if (msg?.type === "response.completed") {
        emitCompleted()
      }
    } catch {
      // ignore non-JSON messages
    }
  }, [emitCompleted, emitTextDelta])

  const connect = useCallback(async () => {
    try {
      // 1) get an ephemeral session from our server
      const sessionRes = await fetch("/api/realtime/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaId }),
      })
      const { session, error } = await sessionRes.json()
      if (error) throw new Error(error)
      const clientSecret = session?.client_secret?.value
      if (!clientSecret) throw new Error("Missing client secret from session")

      // 2) create peer connection
      const pc = new RTCPeerConnection()
      pcRef.current = pc

      // 3) playback remote audio
      pc.ontrack = (event) => {
        const [remoteStream] = event.streams
        if (audioElRef.current) {
          audioElRef.current.srcObject = remoteStream
          audioElRef.current.play().catch(() => {})
        }
      }

      // Data channel for Realtime events
      const dc = pc.createDataChannel("oai-events")
      dcRef.current = dc
      dc.onmessage = handleDataMessage

      // Mic capture
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
      micStreamRef.current = mic
      mic.getTracks().forEach((track) => pc.addTrack(track, mic))

      // 5) negotiate
      const offer = await pc.createOffer({ offerToReceiveAudio: true })
      await pc.setLocalDescription(offer)

      const baseUrl = "https://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-12-17"
      const sdpRes = await fetch(baseUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientSecret}`,
          "Content-Type": "application/sdp",
          "OpenAI-Beta": "realtime=v1",
        },
        body: offer.sdp ?? "",
      })
      const answer = { type: "answer", sdp: await sdpRes.text() } as RTCSessionDescriptionInit
      await pc.setRemoteDescription(answer)

      setState({ connected: true })
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Failed to connect"
      setState({ connected: false, error: message })
      disconnect()
    }
  }, [personaId, disconnect, handleDataMessage])

  // Send input text and trigger a response from Realtime
  const sendTextAndStartResponse = useCallback((text: string) => {
    const dc = dcRef.current
    if (!dc || dc.readyState !== "open") return
    const send = (obj: unknown) => dc.send(JSON.stringify(obj))
    send({ type: "input_text", text })
    send({
      type: "response.create",
      response: {
        modalities: ["text", "audio"],
      },
    })
  }, [])

  useEffect(() => () => disconnect(), [disconnect])

  return { state, connect, disconnect, setAudioElement, onTextDelta, onCompleted, sendTextAndStartResponse }
} 