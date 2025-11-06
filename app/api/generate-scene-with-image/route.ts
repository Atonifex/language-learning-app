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

    // Build scene JSON generation prompt (text only)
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

TASK: Generate the next scene in JSON format that naturally follows from the user's choice:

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

Respond with ONLY the JSON object, no additional text.`

    const model = genAI.getGenerativeModel({ 
      model: "gemini-2.5-flash-image"
    })

    // Step 1: Generate scene JSON (text only)
    console.log('[API] Generating scene JSON...')
    const sceneResult = await model.generateContent(sceneGenerationPrompt)
    
    const sceneResponse = sceneResult.response
    const sceneCandidates = sceneResponse.candidates
    
    if (!sceneCandidates || sceneCandidates.length === 0) {
      throw new Error("No response from Gemini for scene generation")
    }

    let newScene = null
    // Extract JSON from text response
    for (const part of sceneCandidates[0].content.parts) {
      if (part.text) {
        console.log('[API] Processing scene text, length:', part.text.length)
        try {
          const jsonMatch = part.text.match(/\{[\s\S]*\}/)
          if (jsonMatch) {
            console.log('[API] Found JSON in text, parsing...')
            newScene = JSON.parse(jsonMatch[0])
            console.log('[API] Scene parsed successfully, id:', newScene?.id)
          }
        } catch (error) {
          console.error('[API] Failed to parse scene JSON:', error)
        }
      }
    }

    if (!newScene) {
      throw new Error("Could not generate scene")
    }

    // Step 2: Build enhanced image prompt using the ACTUAL generated scene narrative
    // Use a simple, flowing narrative style (like docs examples) instead of structured sections
    // This ensures the image matches what actually happened in the scene
    const enhancedImagePrompt = `Create a photorealistic image of ${storyContext.character.name}, a ${storyContext.character.personality} ${storyContext.setting}. ${newScene.narrative} The scene should be a medium shot showing ${storyContext.character.name} and the ${storyContext.setting} environment with warm, natural lighting. Square format, photorealistic style.`

    // Step 3: Generate image with the enhanced prompt that includes the actual scene
    console.log('[API] Generating image with prompt:', enhancedImagePrompt)
    console.log('[API] Prompt length:', enhancedImagePrompt.length)
    const imageResult = await model.generateContent(enhancedImagePrompt)
    
    const imageResponse = imageResult.response
    const imageCandidates = imageResponse.candidates
    
    let imageBase64 = null
    if (imageCandidates && imageCandidates.length > 0) {
      console.log('[API] Image response parts count:', imageCandidates[0].content.parts.length)
      console.log('[API] Image response parts details:', imageCandidates[0].content.parts.map(p => ({
        hasText: !!p.text,
        hasInlineData: !!p.inlineData,
        hasFunctionCall: !!p.functionCall,
        keys: Object.keys(p),
        textPreview: p.text?.substring(0, 100),
        mimeType: p.inlineData?.mimeType
      })))
      
      for (const part of imageCandidates[0].content.parts) {
        if (part.inlineData) {
          console.log('[API] ✅ Found inline data (image)! MIME type:', part.inlineData.mimeType)
          console.log('[API] Image data length:', part.inlineData.data?.length)
          imageBase64 = part.inlineData.data
        } else if (part.text) {
          console.log('[API] ❌ Image response has text instead of image:', part.text.substring(0, 200))
        } else {
          console.log('[API] ⚠️ Unknown part type:', Object.keys(part))
        }
      }
    } else {
      console.log('[API] ❌ No candidates in image response')
    }
    
    console.log('[API] Final extraction - Scene parsed:', !!newScene, 'Image found:', !!imageBase64)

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