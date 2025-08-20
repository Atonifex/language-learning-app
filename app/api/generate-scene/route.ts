import { NextResponse } from "next/server"

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 })
  }

  try {
    const { 
      storyContext, 
      userChoice, 
      characterId, 
      userMemory = [], 
      difficulty = "B1" 
    } = await request.json()

    const prompt = `You are a creative Spanish language learning story generator.

CONTEXT:
- Story so far: ${storyContext}
- User just chose: ${userChoice}
- Character: ${characterId}
- User's learning facts: ${userMemory.join(", ")}
- Language level: ${difficulty}

TASK: Generate the next scene in JSON format:

{
  "id": "generated-${Date.now()}",
  "narrative": "Spanish narrative text that continues the story based on user's choice",
  "language_focus": ["grammar", "vocabulary", "concepts"],
  "choices": [
    {
      "id": "choice-1",
      "label": "Spanish choice text",
      "tags": ["learning-tags"]
    },
    {
      "id": "choice-2", 
      "label": "Spanish choice text", 
      "tags": ["learning-tags"]
    }
  ],
  "assessment": {
    "type": "speak",
    "prompt": "Spanish assessment prompt",
    "tags": ["assessment-focus"],
    "level": "${difficulty}"
  }
}

RULES:
- Keep narrative 2-3 sentences max
- Make choices meaningful and different
- Include assessment if user needs practice
- Reference user's previous choices/learning
- Stay in character for ${characterId}
- Use appropriate ${difficulty} level Spanish`

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini", // Fast and cheap for text generation
        messages: [
          {
            role: "system",
            content: "You are a Spanish language learning content generator. Always respond with valid JSON only."
          },
          {
            role: "user", 
            content: prompt
          }
        ],
        temperature: 0.8, // Creative but consistent
        max_tokens: 750
      })
    })

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.status}`)
    }

    const data = await response.json()
    const content = data.choices[0]?.message?.content

    try {
      const scene = JSON.parse(content)
      // Add generated flag and timestamp
      scene.generated = true
      scene.generatedAt = new Date().toISOString()
      
      return NextResponse.json({ scene })
    } catch (parseError) {
      console.error("Failed to parse generated scene:", content)
      return NextResponse.json({ 
        error: "Failed to generate valid scene", 
        details: content 
      }, { status: 500 })
    }

  } catch (error) {
    console.error("Scene generation error:", error)
    return NextResponse.json({ 
      error: "Scene generation failed", 
      details: error instanceof Error ? error.message : "Unknown error"
    }, { status: 500 })
  }
}