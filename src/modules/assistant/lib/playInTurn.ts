/** Sentences one after another: the next one is asked for while this one is heard, they never overlap and never change places. Knows nothing of React or Web Audio. */
export interface Player<S extends { duration: number }> {
  /** the sound of one sentence, ready to be played */
  fetch: (text: string, signal: AbortSignal) => Promise<S>
  /** the clock of the loudspeaker, in seconds */
  now: () => number
  /** plays at that time and calls done at its end; gives back how to stop it */
  play: (sound: S, at: number, done: () => void) => () => void
  /** silence between two sentences, in seconds */
  pause: number
  /** the first sound begins */
  heard: () => void
  /** once, after the last one or when it is stopped; bad when something was not heard */
  end: (bad: boolean) => void
}
/** sentences made ahead of the one that is heard: enough to bridge a slow line, few enough to leave the server to the others */
const AHEAD = 2

export function playInTurn<S extends { duration: number }>(texts: string[], p: Player<S>): { stop: () => void } {
  const off = new AbortController(), playing = new Set<() => void>(); let free = 0, asked = 0, heard = 0, over = false, asking = false, lost = false
  const finish = (bad: boolean) => { if (over) return; over = true; off.abort(); for (const s of playing) s(); playing.clear(); p.end(bad) }
  const more = async () => {
    if (asking || over) return
    asking = true
    while (!over && !lost && asked < texts.length && asked - heard < AHEAD) {
      try {
        const sound = await p.fetch(texts[asked], off.signal); if (over) return
        const at = Math.max(p.now() + 0.03, asked ? free + p.pause : 0); free = at + sound.duration
        const halt = p.play(sound, at, () => { playing.delete(halt); heard++; if (heard === asked && (lost || asked === texts.length)) finish(lost); else void more() }); playing.add(halt)
        if (!asked++) p.heard()
      } catch { if (over) return; lost = true; if (heard === asked) finish(true) } // what was already made is heard to its end
    }
    asking = false
  }
  if (texts.length) void more(); else queueMicrotask(() => finish(false))
  return { stop: () => finish(false) }
}
