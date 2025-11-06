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
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 })
  }

  try {
    const { 
      storyContext, 
      userChoice, 
      chatHistory = [], 
      imagePrompt,
      existingCharacterImage 
    } = await request.json()

    const genAI = new GoogleGenerativeAI(apiKey)

    // Build comprehensive scene generation prompt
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

        TASK: Generate the next scene in JSON format that naturally follows from the user's choice, last scene's conversation, and overall narrative direction:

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

        RULES:
        - Build naturally on the user's choice and conversation
        - Keep narrative engaging and advance the relationship with ${storyContext.character.name}
        - Make choices feel meaningful and lead to different outcomes
        - Include appropriate Spanish difficulty level
        - Reference previous scenes and choices when relevant
        - Create an exciting story progression that opens new possibilities

        ALSO generate an accompanying image using this prompt: ${imagePrompt}`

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
    console.log('Gemini response parts:', candidates[0].content.parts.map(p => ({ 
      hasText: !!p.text, 
      hasInlineData: !!p.inlineData,
      textPreview: p.text?.substring(0, 200)
    })))
    
    for (const part of candidates[0].content.parts) {
      if (part.text) {
        try {
          // Extract JSON from the text response
          const jsonMatch = part.text.match(/\{[\s\S]*\}/)
          if (jsonMatch) {
            newScene = JSON.parse(jsonMatch[0])
          }
        } catch (error) {
          console.error('Failed to parse scene JSON:', error)
        }
      } else if (part.inlineData) {
        console.log('Found inline data (image)!')
        imageBase64 = part.inlineData.data
      }
    }
    
    console.log('Scene parsed:', !!newScene, 'Image found:', !!imageBase64)

    if (!newScene) {
      throw new Error("Could not generate scene")
    }

    // Save image locally if generated
    let imageUrl = null
    if (imageBase64) {
      imageUrl = await saveImageLocally(imageBase64, storyContext.title)
    } else {
      // Fallback: use character image for continuity
      imageUrl = existingCharacterImage || null
      console.log('No image generated by Gemini, using character image as fallback:', imageUrl)
    }

    return NextResponse.json({ 
      newScene: {
        ...newScene,
        image_url: imageUrl
      }, 
      imageUrl 
    })

  } catch (error) {
    console.error('Scene generation error:', error)
    return NextResponse.json({ 
      error: "Sorry! Scene generation didn't work, please try again." 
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