import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

const TARGET_COUNT = Number(process.env.COUNT ?? '1000')
const OUT_FILE = path.resolve(process.env.OUT ?? 'src/data/words.json')
const CACHE_FILE = path.resolve('scripts/.cache/free-dictionary-cache.json')
const CONCURRENCY = Number(process.env.CONCURRENCY ?? '6')
const REQUEST_DELAY_MS = Number(process.env.REQUEST_DELAY_MS ?? '120')

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
}

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'))
  } catch {
    return {}
  }
}

function saveCache(cache) {
  ensureDir(CACHE_FILE)
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2) + '\n', 'utf8')
}

function normalizeWords(list) {
  return list
    .map((w) => String(w).trim().toLowerCase())
    .filter(Boolean)
    .filter((w) => /^[a-z]+$/.test(w))
    .filter((w) => w.length >= 2)
}

function pickBestDefinition(word, payload) {
  if (!Array.isArray(payload) || payload.length === 0) return null

  /** @type {Array<{definition: string, example?: string, score: number}>} */
  const candidates = []

  for (const entry of payload) {
    if (!Array.isArray(entry?.meanings)) continue
    for (const meaning of entry.meanings) {
      if (!Array.isArray(meaning?.definitions)) continue
      for (const def of meaning.definitions) {
        const definition = String(def?.definition ?? '').trim()
        if (!definition) continue
        const example = String(def?.example ?? '').trim()

        let score = 0
        if (example) score += 2
        if (example.toLowerCase().includes(word)) score += 4
        if (definition.length <= 140) score += 1
        if (/^\([^)]{1,20}\)/.test(definition)) score -= 2

        candidates.push({
          definition,
          example: example || undefined,
          score,
        })
      }
    }
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => b.score - a.score)
  return candidates[0]
}

async function fetchWord(word) {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
  const res = await fetch(url)
  if (!res.ok) return null
  const payload = await res.json()
  const best = pickBestDefinition(word, payload)
  if (!best) return null
  return {
    word,
    definition: best.definition,
    ...(best.example ? { example: best.example } : {}),
  }
}

async function main() {
  const wordsPkg = require('popular-english-words')
  const popular = wordsPkg.words.getMostPopular(Math.max(TARGET_COUNT * 4, 6000))
  const candidates = normalizeWords(popular)

  const cache = loadCache()
  /** @type {Array<{word: string, definition: string, example?: string}>} */
  const out = []
  const seen = new Set()

  let idx = 0
  async function worker() {
    while (idx < candidates.length && out.length < TARGET_COUNT) {
      const myIdx = idx++
      const word = candidates[myIdx]
      if (seen.has(word)) continue
      seen.add(word)

      if (Object.hasOwn(cache, word)) {
        const cached = cache[word]
        if (cached) out.push(cached)
        continue
      }

      try {
        const entry = await fetchWord(word)
        cache[word] = entry
        if (entry) out.push(entry)
      } catch {
        cache[word] = null
      }

      if (REQUEST_DELAY_MS > 0) {
        await sleep(REQUEST_DELAY_MS)
      }
    }
  }

  const workers = Array.from({ length: CONCURRENCY }, () => worker())
  await Promise.all(workers)

  const final = out.slice(0, TARGET_COUNT)
  const isPartial = final.length < TARGET_COUNT
  if (isPartial && process.env.STRICT === '1') {
    throw new Error(`Only generated ${final.length}/${TARGET_COUNT}.`)
  }
  ensureDir(OUT_FILE)
  fs.writeFileSync(OUT_FILE, JSON.stringify(final, null, 2) + '\n', 'utf8')
  saveCache(cache)

  console.log(`Wrote ${final.length} entries to ${OUT_FILE}${isPartial ? ' (partial result)' : ''}`)
  console.log(`Cached responses in ${CACHE_FILE}`)
}

main()

