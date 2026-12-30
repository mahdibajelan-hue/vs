/** Where a long talk may be cut while it is being recorded: in a pause, never in the middle of a word if it can be helped. Fed with the loudness of the
 * microphone some fifteen times a second. A stretch in which nobody spoke is dropped: it would cost money, and models invent words for silence. */
export interface Cutter { /** level: 0…1; null when the browser cannot tell */ feed: (level: number | null, at: number) => '' | 'cut' | 'drop'; voiced: () => boolean; begin: (at: number) => void }
// the first pieces are short, so the words show while one is still speaking; later ones are longer, which costs fewer requests and spells better
const FIRST = 2000, EARLY = 3500, LEAST = 6000, SHORT = 8, PAUSE = 500, BLIND = 12000, HARD = 20000, EMPTY = 12000
/** somebody who speaks fluently hardly ever stops for half a second: the longer the piece, the shorter the breath it may be cut in, so the words do not wait */
const breath = (age: number) => (age < 5000 ? PAUSE : age < 7500 ? 360 : age < 11000 ? 260 : 180)
export function cutter(start: number): Cutter {
  let began = start, floor = 0.01, loudAt = start, spoke = 0, blind = false, n = 0
  const voiced = () => blind || spoke >= 3
  return {
    voiced,
    begin: (at) => { began = at; loudAt = at; spoke = 0; n++ },
    feed: (level, at) => {
      if (level === null) blind = true
      else {
        blind = false
        // the noise of the room: follows a quieter moment at once, a louder one slowly
        floor = level < floor ? Math.max(level, 0.0005) : Math.min(0.02, floor * 1.001)
        if (level > Math.max(floor * 2.8, 0.006)) { spoke++; loudAt = at }
      }
      const age = at - began, still = at - loudAt
      if (!voiced()) return age >= EMPTY ? 'drop' : ''
      if (age >= HARD) return 'cut'
      if (blind) return age >= BLIND ? 'cut' : ''
      return age >= (n === 0 ? FIRST : n < SHORT ? EARLY : LEAST) && still >= breath(age) ? 'cut' : ''
    },
  }
}
