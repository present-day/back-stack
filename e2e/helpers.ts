/** A repeatable random source: the same seed gives the same choices. */
export function random(seed: number) {
  let state = seed
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return (mixed ^ (mixed >>> 14)) >>> 0
  }
  return {
    below: (count: number) => next() % count,
    pick: <T>(list: readonly T[]) => list[next() % list.length] as T,
  }
}

/**
 * Seeds for the nightly random tests: `RANDOM_SEED` replays one; otherwise
 * `RANDOM_RUNS` of them (default 20), counting up from `RANDOM_BASE`.
 */
export function randomSeeds(): number[] {
  const { RANDOM_SEED, RANDOM_RUNS, RANDOM_BASE } = process.env
  if (RANDOM_SEED) return [Number(RANDOM_SEED)]
  const base = Number(RANDOM_BASE || 1)
  return Array.from({ length: Number(RANDOM_RUNS || 20) }, (_, i) => base + i)
}
