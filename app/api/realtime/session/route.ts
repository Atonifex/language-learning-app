import { NextResponse } from "next/server"
import { defaultPersonas } from "@/lib/personas"

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 })
  }

  let personaId: string | undefined
  try {
    const body = await request.json().catch(() => ({}))
    personaId = body?.personaId
  } catch {}

  const persona = defaultPersonas.find((p) => p.id === personaId) ?? defaultPersonas[0]

  try {
    const res = await fetch("https://api.openai.com/v1/realtime/sessions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-realtime-preview-2024-12-17",
        voice: "verse",
        modalities: ["text", "audio"],
        // Pass persona guidance as instructions for the session
        instructions: persona.systemPrompt,
        // Spanish primary, allow code-switch
        input_audio_format: "pcm16",
        output_audio_format: "pcm16",
      }),
    })

    if (!res.ok) {
      const err = await res.text()
      return NextResponse.json({ error: "Failed to create session", details: err }, { status: 500 })
    }

    const data = await res.json()
    // Expecting { client_secret: { value: string, ... }, ... }
    return NextResponse.json({ session: data })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Unknown error" }, { status: 500 })
  }
} 