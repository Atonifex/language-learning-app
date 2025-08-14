import { NextResponse } from "next/server"

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 })

  const { text, tags = [], level = "B1", locale = "es-ES" } = await request.json().catch(() => ({}))
  if (!text) return NextResponse.json({ error: "Missing text" }, { status: 400 })

  const system = `You are a concise Spanish grammar and vocabulary coach. Output strict JSON only.
Fields: ok:boolean, correct:string, incorrect:string, rule:string, retry_prompt:string.
Keep feedback short and friendly. Examples must be in Spanish, but you can explain logic or vocabulary in English.`

  const user = {
    task: "assess",
    text,
    tags,
    level,
    locale,
  }

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        max_tokens: 120,
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(user) },
        ],
        response_format: { type: "json_object" },
      }),
    })
    if (!res.ok) {
      const t = await res.text()
      return NextResponse.json({ error: "assess api failed", details: t }, { status: 500 })
    }
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content
    return NextResponse.json(JSON.parse(content))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "unknown" }, { status: 500 })
  }
} 