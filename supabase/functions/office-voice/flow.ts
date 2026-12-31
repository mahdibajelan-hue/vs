/** Work taken from a queue, so many at a time. A finished one makes room for the next right away: one slow answer holds up nobody. When the service
 * asks for fewer (`slower`), half as many go on; after five good ones there is room for one more again. Pure, shared with the tests. */
export interface Room { slower: () => void; good: () => void }
export async function flow<T>(most: number, go: () => boolean, take: (free: number) => Promise<T[]>, one: (t: T, room: Room) => Promise<void>): Promise<void> {
  let size = most, calm = 0; const live = new Set<Promise<void>>()
  const room: Room = { slower: () => { calm = 0; size = Math.max(2, Math.floor(size / 2)) }, good: () => { if (size < most && ++calm >= 5) { size++; calm = 0 } } }
  try {
    while (go()) {
      const free = size - live.size
      if (free > 0) {
        const got = await take(free); if (!got.length && !live.size) break
        for (const t of got) { const p: Promise<void> = one(t, room).finally(() => live.delete(p)); live.add(p) }
      }
      if (live.size) await Promise.race(live)
    }
  } finally { await Promise.allSettled(live) }
}
