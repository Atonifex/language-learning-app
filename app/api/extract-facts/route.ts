import { NextResponse } from "next/server"

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 })
  }

  try {
    const { narrative, userChoice, assessmentResult } = await request.json()

    const prompt = `Extract memorable facts about the user from this interaction:

SCENE NARRATIVE: ${narrative}
USER CHOICE: ${userChoice}
ASSESSMENT: ${assessmentResult ? `Score: ${assessmentResult.score}, Passed: ${assessmentResult.ok}` : 'None'}

Extract 1-3 key facts about the user that a character would remember. Focus on:
- Personal preferences (food, activities, interests)
- Learning progress and challenges
- Personality traits (shy, confident, curious, etc.)
- Cultural interests
- Language learning goals

Return as JSON array of strings:
["fact1", "fact2", "fact3"]

Examples:
- "User prefers cortado coffee"
- "User is interested in Barcelona street art"
- "User is shy about speaking but trying hard"
- "User struggles with pronunciation"
- "User enjoys cultural activities"

Only return facts that are clearly evident from the interaction. If no clear facts, return empty array.`

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "You are a perceptive character who notices and remembers details about people. Extract memorable facts from interactions. Always respond with valid JSON array only."
          },
          {
            role: "user",
            content: prompt
          }
        ],
        temperature: 0.3, // Lower temperature for consistent fact extraction
        max_tokens: 200
      })
    })

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.status}`)
    }

    const data = await response.json()
    const content = data.choices[0]?.message?.content

    try {
      const facts = JSON.parse(content)
      if (Array.isArray(facts)) {
        return NextResponse.json({ facts })
      } else {
        throw new Error("Response is not an array")
      }
    } catch (parseError) {
      console.warn("Failed to parse facts, using fallback:", content)
      return NextResponse.json({ facts: [] })
    }

  } catch (error) {
    console.error("Fact extraction error:", error)
    return NextResponse.json({ 
      error: "Fact extraction failed", 
      details: error instanceof Error ? error.message : "Unknown error"
    }, { status: 500 })
  }
}