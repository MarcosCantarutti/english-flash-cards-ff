export function pickRandomIndex(length: number, avoidIndex?: number): number {
  if (length <= 0) return -1
  if (length === 1) return 0

  // Try a few times to avoid the same index; then fall back to deterministic pick.
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(Math.random() * length)
    if (idx !== avoidIndex) return idx
  }
  return ((avoidIndex ?? 0) + 1) % length
}

