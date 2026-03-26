import './App.css'
import { useEffect, useMemo, useState } from 'react'
import wordsJson from './data/words.json'
import { pickRandomIndex } from './lib/random'
import { speakWord } from './lib/speech'
import { readJson, writeJson } from './lib/storage'
import type { WordItem } from './types'

function App() {
  const words = useMemo(() => wordsJson as WordItem[], [])

  const [currentIndex, setCurrentIndex] = useState(() => pickRandomIndex(words.length))
  const [isRevealed, setIsRevealed] = useState(false)

  const [seenWords, setSeenWords] = useState<Set<string>>(() => {
    const saved = readJson<string[]>('seenWords', [])
    return new Set(saved)
  })

  const current = words[currentIndex]

  // Persist progress.
  useEffect(() => {
    writeJson('seenWords', Array.from(seenWords))
  }, [seenWords])

  // Mark as seen whenever the word changes.
  useEffect(() => {
    if (!current?.word) return
    setSeenWords((prev) => {
      if (prev.has(current.word)) return prev
      const next = new Set(prev)
      next.add(current.word)
      return next
    })
  }, [current?.word])

  function nextWord() {
    setIsRevealed(false)
    setCurrentIndex((prev) => pickRandomIndex(words.length, prev))
  }

  return (
    <main className="page">
      <header className="top">
        <div className="title">
          <h1>
            <span className="brand">Fluency Factor</span>
            <span className="subtitle">English Flashcards</span>
          </h1>
        </div>
      </header>

      <section className="card" aria-live="polite">
        {!current ? (
          <div className="empty">
            <h2>No words found</h2>
            <p>Check `src/data/words.json`.</p>
          </div>
        ) : (
          <>
            <div className="cardHeader">
              <div className="label">Word</div>
              <button
                className="iconButton"
                type="button"
                onClick={() => speakWord(current.word, 'en-US')}
                title="Pronounce (en-US)"
                aria-label="Pronounce word"
              >
                🔊
              </button>
            </div>

            <div className="content">
              <div className="word">{current.word}</div>
              {isRevealed ? (
                <div className="details">
                  <div className="definition">{current.definition}</div>
                  {current.example ? <div className="example">“{current.example}”</div> : null}
                </div>
              ) : null}
            </div>

            <div className="actions">
              <button
                className="primary"
                type="button"
                onClick={() => setIsRevealed(true)}
                disabled={isRevealed}
              >
                Show definition & example
              </button>

              <button className="secondary" type="button" onClick={nextWord}>
                Next word
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  )
}

export default App
