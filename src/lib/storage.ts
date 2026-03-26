const prefix = 'flashcards:'

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(prefix + key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeJson<T>(key: string, value: T) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value))
  } catch {
    // Storage may be unavailable (private mode, quota, etc.). App should still work.
  }
}

