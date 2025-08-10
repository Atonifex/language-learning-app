"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export type RealtimeState = {
  connected: boolean
  error?: string
}

export function useRealtime(personaId: string) {
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const [state, setState] = useState<RealtimeState>({ connected: false })
  const audioElRef = useRef<HTMLAudioElement | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)

  const setAudioElement = useCallback((el: HTMLAudioElement | null) => {
    audioElRef.current = el
  }, [])

  const disconnect = useCallback(() => {
    pcRef.current?.getSenders().forEach((s) => s.track?.stop())
    pcRef.current?.close()
    pcRef.current = null
    micStreamRef.current?.getTracks().forEach((t) => t.stop())
    micStreamRef.current = null
    setState({ connected: false })
  }, [])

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

      // 4) capture mic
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
    } catch (e: any) {
      setState({ connected: false, error: e?.message ?? "Failed to connect" })
      disconnect()
    }
  }, [personaId, disconnect])

  useEffect(() => () => disconnect(), [disconnect])

  return { state, connect, disconnect, setAudioElement }
} 