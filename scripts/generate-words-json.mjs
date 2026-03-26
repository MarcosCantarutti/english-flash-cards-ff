import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

const TARGET_COUNT = Number(process.env.COUNT ?? '2000')
const OUT_FILE = path.resolve('src/data/words.json')

// WordNet tends to give "abbreviation" senses for many short/function words
// (e.g. "in" -> inch, "as" -> arsenic). For a learner deck, we skip these.
const STOPWORDS = new Set(
  [
    'the',
    'and',
    'to',
    'of',
    'a',
    'in',
    'is',
    'it',
    'you',
    'that',
    'he',
    'was',
    'for',
    'on',
    'are',
    'as',
    'with',
    'his',
    'they',
    'i',
    'at',
    'be',
    'this',
    'have',
    'from',
    'or',
    'one',
    'had',
    'by',
    'word',
    'but',
    'not',
    'what',
    'all',
    'were',
    'we',
    'when',
    'your',
    'can',
    'said',
    'there',
    'use',
    'an',
    'each',
    'which',
    'she',
    'do',
    'how',
    'their',
    'if',
    'will',
    'up',
    'other',
    'about',
    'out',
    'many',
    'then',
    'them',
    'these',
    'so',
    'some',
    'her',
    'would',
    'make',
    'like',
    'him',
    'into',
    'time',
    'has',
    'look',
    'two',
    'more',
    'write',
    'go',
    'see',
    'number',
    'no',
    'way',
    'could',
    'people',
    'my',
    'than',
    'first',
    'water',
    'been',
    'call',
    'who',
    'oil',
    'its',
    'now',
    'find',
    'long',
    'down',
    'day',
    'did',
    'get',
    'come',
    'made',
    'may',
    'part',
  ],
)

function dictPath(file) {
  return require.resolve(`wordnet-db/dict/${file}`)
}

function parseIndexLine(line) {
  // Format (WordNet): lemma pos synset_cnt p_cnt ptr_symbols... sense_cnt tagsense_cnt synset_offsets...
  // Example:
  // abandon v 5 4 @ ~ $ + 5 5 02232813 02232523 ...
  const trimmed = line.trim()
  if (!trimmed) return null
  const first = trimmed[0]
  if (!(first >= 'a' && first <= 'z')) return null

  const parts = trimmed.split(/\s+/)
  if (parts.length < 6) return null

  const lemma = parts[0]
  const pos = parts[1]
  const synsetCnt = Number(parts[2])
  const pCnt = Number(parts[3])
  const senseCnt = Number(parts[4 + pCnt])
  const tagSenseCnt = Number(parts[5 + pCnt])

  if (!Number.isFinite(synsetCnt) || !Number.isFinite(pCnt) || !Number.isFinite(senseCnt) || !Number.isFinite(tagSenseCnt)) {
    return null
  }

  const offsets = parts.slice(6 + pCnt).map((x) => Number(x)).filter((n) => Number.isFinite(n))
  if (offsets.length === 0) return null

  return { lemma, pos, offsets }
}

function readLines(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8')
  return raw.split(/\r?\n/)
}

function normalizeLemma(lemma) {
  // WordNet uses underscores for multiword expressions.
  // Keeping spaces here tends to be nicer for display + speech.
  return lemma.replaceAll('_', ' ').toLowerCase()
}

function posToDataFile(pos) {
  switch (pos) {
    case 'n':
      return 'data.noun'
    case 'v':
      return 'data.verb'
    case 'a':
    case 's':
      return 'data.adj'
    case 'r':
      return 'data.adv'
    default:
      return null
  }
}

function parseGloss(glossRaw) {
  // Gloss format is "definition; \"example\"; \"example\" ..."
  // Definition is usually the first segment before ';'
  const gloss = glossRaw.trim()
  if (!gloss) return { definition: null, example: null }

  const [first] = gloss.split(';')
  const definition = first?.trim() || null

  const m = gloss.match(/"([^"]+)"/)
  const example = m?.[1]?.trim() || null

  return { definition, example }
}

function isGoodLearnerWord(word) {
  if (!word) return false
  if (STOPWORDS.has(word)) return false
  if (!/^[a-z]+$/.test(word)) return false
  if (word.length < 3) return false
  return true
}

function isBadShortWordSense(word, definition) {
  if (word.length > 3) return false
  const d = definition.toLowerCase()
  return (
    d.includes('a metric unit') ||
    d.includes('unit of') ||
    d.includes('chemical element') ||
    d.includes('radioactive element') ||
    d.includes('a very') && d.includes('element')
  )
}

function buildOffsetSetByDataFile(chosen) {
  /** @type {Map<string, Set<number>>} */
  const map = new Map()
  for (const item of chosen) {
    const dataFile = posToDataFile(item.pos)
    if (!dataFile) continue
    const set = map.get(dataFile) ?? new Set()
    for (const off of item.offsets) set.add(off)
    map.set(dataFile, set)
  }
  return map
}

function scanDataFileForOffsets(filePath, neededOffsets) {
  /** @type {Map<number, {definition: string|null, example: string|null}>} */
  const out = new Map()

  // Read as lines; still fast enough for WordNet files (tens of MB).
  const lines = readLines(filePath)
  for (const line of lines) {
    // data.* lines begin with 8-digit byte offset.
    // Example:
    // 00001740 ... | draw air ...; "I can breathe..."
    const offsetStr = line.slice(0, 8)
    if (!/^\d{8}$/.test(offsetStr)) continue
    const offset = Number(offsetStr)
    if (!neededOffsets.has(offset)) continue

    const pipeIdx = line.indexOf('|')
    if (pipeIdx === -1) continue
    const glossRaw = line.slice(pipeIdx + 1)
    const { definition, example } = parseGloss(glossRaw)
    out.set(offset, { definition, example })

    if (out.size >= neededOffsets.size) break
  }
  return out
}

function scoreDefinition(word, definition) {
  const d = definition.trim()
  let score = 0

  // Prefer general definitions (avoid domain labels like "(cricket) ...").
  if (/^\([^)]{1,24}\)\s/.test(d)) score -= 6
  if (/\b(cricket|baseball|golf|rugby|chess|chemistry|physics|botany|zoology)\b/i.test(d)) score -= 4

  // Penalize "named person/place" senses (often irrelevant for learners).
  if (/\b\d{4}\b/.test(d)) score -= 6
  if (/\(\d{4}-\d{4}\)/.test(d)) score -= 8
  if (/\bwho\b/i.test(d)) score -= 2
  if (/^[A-Z]/.test(d) && word === word.toLowerCase()) score -= 2

  // Penalize "abbreviation/unit/element" style senses (common for short words).
  if (isBadShortWordSense(word, d)) score -= 10
  if (/\babbreviation\b/i.test(d)) score -= 8

  // Prefer shorter, learner-friendly definitions.
  const len = d.length
  if (len <= 90) score += 3
  else if (len <= 140) score += 1
  else score -= 2

  // Prefer definitions that look like actions/qualities for common verbs/adjs.
  if (/^(to\s+[a-z])/.test(d.toLowerCase())) score += 2

  return score
}

function main() {
  /** @type {string[]} */
  const popular = require('popular-english-words').words.getMostPopular(Math.max(TARGET_COUNT * 3, 5000))
  const candidates = popular
    .map((w) => String(w).trim().toLowerCase())
    .filter(Boolean)
    .filter(isGoodLearnerWord)

  const targetSet = new Set(candidates)

  const indexFiles = [
    ['index.noun', 'n'],
    ['index.verb', 'v'],
    ['index.adj', 'a'],
    ['index.adv', 'r'],
  ]

  /** @type {Map<string, {pos: string, offsets: number[]}>} */
  const lemmaToChoice = new Map()

  for (const [fileName] of indexFiles) {
    const lines = readLines(dictPath(fileName))
    for (const line of lines) {
      const parsed = parseIndexLine(line)
      if (!parsed) continue

      const lemma = normalizeLemma(parsed.lemma)
      if (!targetSet.has(lemma)) continue
      if (lemmaToChoice.has(lemma)) continue

      // Keep a few offsets and choose best sense later using gloss scoring.
      lemmaToChoice.set(lemma, { pos: parsed.pos, offsets: parsed.offsets.slice(0, 6) })
    }
  }

  const chosen = candidates
    .map((word) => {
      const choice = lemmaToChoice.get(word)
      if (!choice) return null
      return { word, pos: choice.pos, offsets: choice.offsets }
    })
    .filter(Boolean)

  const neededByFile = buildOffsetSetByDataFile(chosen)

  /** @type {Map<string, Map<number, {definition: string|null, example: string|null}>>} */
  const glossByFile = new Map()
  for (const [dataFile, offsets] of neededByFile.entries()) {
    const filePath = dictPath(dataFile)
    glossByFile.set(dataFile, scanDataFileForOffsets(filePath, offsets))
  }

  /** @type {Array<{word: string, definition: string, example?: string}>} */
  const out = []
  for (const item of chosen) {
    if (out.length >= TARGET_COUNT) break
    const dataFile = posToDataFile(item.pos)
    if (!dataFile) continue

    const glossMap = glossByFile.get(dataFile)
    if (!glossMap) continue

    let best = null
    for (const off of item.offsets) {
      const gloss = glossMap.get(off)
      if (!gloss?.definition) continue
      const s = scoreDefinition(item.word, gloss.definition)
      if (!best || s > best.score) best = { score: s, definition: gloss.definition, example: gloss.example ?? null }
    }
    if (!best) continue
    if (best.score < 1) continue
    if (isBadShortWordSense(item.word, best.definition)) continue

    const entry = { word: item.word, definition: best.definition }
    if (best.example) entry.example = best.example
    out.push(entry)
  }

  if (out.length < TARGET_COUNT) {
    throw new Error(
      `Only generated ${out.length} entries (target ${TARGET_COUNT}). Try a smaller COUNT (e.g. 1000) or increase the popularity window.`,
    )
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true })
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2) + '\n', 'utf8')
  // eslint-disable-next-line no-console
  console.log(`Wrote ${out.length} entries to ${OUT_FILE}`)
}

main()

