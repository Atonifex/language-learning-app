/*import { CharacterMemory } from "@/lib/character-memory"
import { MiniGame } from "@/lib/mini-games"
import { useEffect, useState } from "react"

// components/MiniGames.tsx
export function MiniGames({ 
    isLoading, 
    estimatedTime, 
    onGameComplete,
    userMemory 
  }: {
    isLoading: boolean
    estimatedTime: number
    onGameComplete: (results: GameResults) => void
    userMemory: CharacterMemory
  }) {
    const [currentGame, setCurrentGame] = useState<MiniGame | null>(null)
    const [progress, setProgress] = useState(0)
    
    useEffect(() => {
      if (isLoading && !currentGame) {
        // Pick appropriate game based on estimated time
        const game = selectGame(estimatedTime, userMemory)
        setCurrentGame(game)
      }
    }, [isLoading])
    
    if (!isLoading || !currentGame) return null


    function selectGame(estimatedTime: number, memory: CharacterMemory): MiniGame {
        if (estimatedTime < 10) {
          // Quick vocabulary flashcard
          return createVocabularyGame(memory.learning.struggles.slice(0, 3))
        } else if (estimatedTime < 30) {
          // Grammar quick quiz
          return createGrammarGame(memory.learning.weaknesses[0])
        } else {
          // Character memory review game
          return createMemoryGame(memory)
        }
      }
      
      function createMemoryGame(memory: CharacterMemory): MiniGame {
        return {
          id: 'memory-' + Date.now(),
          type: 'memory_review',
          title: 'What does your character remember?',
          estimatedTime: 20,
          difficulty: 'B1',
          data: {
            type: 'memory_review',
            character: memory.characterId,
            facts: memory.facts.map(f => f.fact),
            question: "Which of these does Sofia remember about you?"
          }
        }
      }
    
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
        <div className="bg-white rounded-xl p-6 max-w-md w-full mx-4">
          <div className="mb-4">
            <div className="text-sm text-gray-600">Generating next scene...</div>
            <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
              <div 
                className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="text-xs text-gray-500 mt-1">
              While you wait, let's practice!
            </div>
          </div>
          
          <GameRenderer 
            game={currentGame}
            onComplete={(results) => {
              onGameComplete(results)
              setCurrentGame(null)
            }}
          />
        </div>
      </div>
    )
  }*/