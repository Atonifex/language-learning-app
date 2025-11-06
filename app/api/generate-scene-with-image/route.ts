import { NextResponse } from "next/server"
import { GoogleGenerativeAI, type Part } from "@google/generative-ai"
import * as fs from "node:fs/promises"
import * as path from "path"

// Type definitions for the API
type Message = {
  id: string
  role: "user" | "assistant"
  content: string
}

export async function POST(request: Request) {
  console.log('[API] generate-scene-with-image called')
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    console.error('[API] Missing GEMINI_API_KEY')
    return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 })
  }

  try {
    console.log('[API] Parsing request body...')
    const { 
      storyContext, 
      userChoice, 
      chatHistory = [], 
      imagePrompt,
      existingCharacterImage 
    } = await request.json()
    console.log('[API] Request parsed successfully')

    const genAI = new GoogleGenerativeAI(apiKey)
    console.log(`Generating scene with image for story: ${storyContext.title}`)
    console.log(`Character: ${storyContext.character.name} (${storyContext.character.personality})`)
    console.log(`Setting: ${storyContext.setting}`)
    console.log(`Current Scene: ${storyContext.currentScene}`)
    console.log(`Scene History: ${storyContext.sceneHistory}`)
    console.log(`User's Choice: "${userChoice.label}"`)
    console.log(`Choice tags: ${userChoice.tags?.join(', ') || 'none'}`)
    console.log(`Recent Conversation: ${chatHistory.slice(-4).map((m: Message) => `${m.role}: ${m.content}`).join('\n')}`)

    // Build comprehensive scene generation prompt
    // Use narrative, descriptive prompts for better Gemini image generation
    const sceneGenerationPrompt = `You are a creative Spanish language learning story generator.

STORY CONTEXT:
- Title: ${storyContext.title}
- Character: ${storyContext.character.name} (${storyContext.character.personality})
- Setting: ${storyContext.setting}
- Current Scene: ${storyContext.currentScene}
- Scene History: ${storyContext.sceneHistory}

USER'S CHOICE: "${userChoice.label}"
Choice tags: ${userChoice.tags?.join(', ') || 'none'}

RECENT CONVERSATION:
${chatHistory.slice(-4).map((m: Message) => `${m.role}: ${m.content}`).join('\n')}

TASK: Generate both the scene JSON and a photorealistic image.

First, provide the JSON scene data:
{
  "id": "generated-${Date.now()}",
  "narrative": "Spanish narrative text (2-3 sentences) showing the natural progression after the user's choice",
  "language_focus": ["vocabulary", "grammar", "concepts"],
  "assessment": {
    "type": "speak",
    "prompt": "Spanish assessment prompt related to the new scene",
    "level": "${storyContext.character?.level || 'B1'}"
  },
  "choices": [
    {
      "id": "choice-1",
      "label": "Spanish choice text that advances the story",
      "tags": ["story-progression"]
    },
    {
      "id": "choice-2", 
      "label": "Spanish choice text with different direction", 
      "tags": ["character-development"]
    },
    {
      "id": "choice-3", 
      "label": "Spanish choice text for conflict/action", 
      "tags": ["action"]
    }
  ],
  "isGenerated": true
}

After providing the JSON, generate a photorealistic image based on this detailed description:

${imagePrompt}

Generate this image now.

IMPORTANT RULES:
- Build naturally on the user's choice and conversation
- Keep narrative engaging and advance the relationship with ${storyContext.character.name}
- Make choices feel meaningful and lead to different outcomes
- Include appropriate Spanish difficulty level
- Reference previous scenes and choices when relevant
- Create an exciting story progression that opens new possibilities
- The image should be photorealistic with natural lighting and authentic details
- Show the character ${storyContext.character.name} in the scene with appropriate expression and setting`

    // Read existing character image
    let characterImageData = null
    if (existingCharacterImage) {
      try {
        const imagePath = path.join(process.cwd(), 'public', existingCharacterImage)
        const imageBuffer = await fs.readFile(imagePath)
        characterImageData = imageBuffer.toString('base64')
      } catch (error) {
        console.warn('Could not read character image:', error)
      }
    }

    // Prepare content for Gemini
    const parts: Part[] = [{ text: sceneGenerationPrompt }]
    if (characterImageData) {
      parts.push({
        inlineData: {
          mimeType: "image/png",
          data: characterImageData,
        },
      })
    }

    const model = genAI.getGenerativeModel({ 
      model: "gemini-2.5-flash-image" // Using latest model
    })

    // Generate content - Gemini will automatically return both text and image
    // when the prompt requests it (which we do in the prompt)
    const result = await model.generateContent({
      contents: [{ 
        role: "user",
        parts 
      }]
    })

    const response = await result.response
    const candidates = response.candidates

    if (!candidates || candidates.length === 0) {
      throw new Error("No response from Gemini")
    }

    let newScene = null
    let imageBase64 = null

    // Extract text and image from response
    console.log('[API] Gemini response parts count:', candidates[0].content.parts.length)
    console.log('[API] Gemini response parts:', candidates[0].content.parts.map(p => ({ 
      hasText: !!p.text, 
      hasInlineData: !!p.inlineData,
      hasFunctionCall: !!p.functionCall,
      mimeType: p.inlineData?.mimeType,
      textLength: p.text?.length,
      textPreview: p.text?.substring(0, 200)
    })))
    
    for (const part of candidates[0].content.parts) {
      if (part.text) {
        console.log('[API] Processing text part, length:', part.text.length)
        try {
          // Extract JSON from the text response
          const jsonMatch = part.text.match(/\{[\s\S]*\}/)
          if (jsonMatch) {
            console.log('[API] Found JSON in text, parsing...')
            newScene = JSON.parse(jsonMatch[0])
            console.log('[API] Scene parsed successfully, id:', newScene?.id)
          } else {
            console.warn('[API] No JSON found in text response')
          }
        } catch (error) {
          console.error('[API] Failed to parse scene JSON:', error)
        }
      } else if (part.inlineData) {
        console.log('[API] Found inline data (image)! MIME type:', part.inlineData.mimeType)
        console.log('[API] Image data length:', part.inlineData.data?.length)
        imageBase64 = part.inlineData.data
      } else {
        console.log('[API] Part has unknown type:', Object.keys(part))
      }
    }
    
    console.log('[API] Final extraction - Scene parsed:', !!newScene, 'Image found:', !!imageBase64)
    if (newScene) {
      console.log('[API] Scene details:', { id: newScene.id, narrative: newScene.narrative?.substring(0, 100) })
    }

    if (!newScene) {
      throw new Error("Could not generate scene")
    }

    // Save image locally if generated by Gemini
    let imageUrl = null
    if (imageBase64) {
      console.log('[API] Gemini generated image, saving locally...')
      imageUrl = await saveImageLocally(imageBase64, storyContext.title)
      console.log('[API] Image saved to:', imageUrl)
    } else {
      // Fallback: use character image for continuity if no image was generated
      imageUrl = existingCharacterImage || null
      console.log('[API] No image generated by Gemini, using character image as fallback:', imageUrl)
    }

    return NextResponse.json({ 
      newScene: {
        ...newScene,
        image_url: imageUrl
      }, 
      imageUrl 
    })

  } catch (error) {
    console.error('[API] Scene generation error:', error)
    if (error instanceof Error) {
      console.error('[API] Error message:', error.message)
      console.error('[API] Error stack:', error.stack)
    }
    return NextResponse.json({ 
      error: "Sorry! Scene generation didn't work, please try again.",
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}

// Save generated image to local public folder
async function saveImageLocally(imageBase64: string, storyId: string): Promise<string> {
  try {
    const fileName = `scene-${Date.now()}.png`
    const storyFolder = storyId.toLowerCase().replace(/[^a-z0-9]/g, '-')
    const folderPath = path.join(process.cwd(), 'public', 'stories_and_characters', storyFolder)
    
    // Ensure directory exists
    await fs.mkdir(folderPath, { recursive: true })
    
    const filePath = path.join(folderPath, fileName)
    const buffer = Buffer.from(imageBase64, 'base64')
    
    await fs.writeFile(filePath, buffer)
    
    // Return public URL
    return `/stories_and_characters/${storyFolder}/${fileName}`
  } catch (error) {
    console.error('Error saving image locally:', error)
    throw error
  }
} 