export const runtime = 'nodejs'
import { NextResponse } from "next/server"
import crypto from "crypto"

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 })

  const { storyId, sceneId, prompt } = await request.json().catch(() => ({}))
  if (!storyId || !sceneId || !prompt) return NextResponse.json({ error: "Missing fields" }, { status: 400 })

  // Idempotent hash
  const hash = crypto.createHash("sha256").update(`${storyId}:${sceneId}:${prompt}:512`).digest("hex").slice(0, 16)

  // For MVP, we won’t use persistent server cache; the client should cache by this key.
  try {
    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-image-1",
        prompt,
        size: "512x512",
        response_format: "b64_json",
      }),
    })
    if (!res.ok) {
      const t = await res.text()
      return NextResponse.json({ error: "image api failed", details: t }, { status: 500 })
    }
    const data = await res.json()
    const b64 = data?.data?.[0]?.b64_json ?? null
    if (!b64) return NextResponse.json({ error: "no image returned" }, { status: 500 })
    return NextResponse.json({ key: hash, b64 })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Unknown error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
} 