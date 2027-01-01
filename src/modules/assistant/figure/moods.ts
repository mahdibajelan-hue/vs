/** What Avid can look like, and which look fits what is going on in the conversation. Pure: no picture, no question and no answer is known here. */
export type Mood = 'idle' | 'greeting' | 'listening' | 'thinking' | 'speaking' | 'explaining' | 'success' | 'warning' | 'uncertain' | 'error'

/** targets of the one face; what is not named rests at zero */
export interface Face { yaw: number; pitch: number; roll: number; brow: number; frown: number; smile: number; glow: number; lid: number; gx: number; gy: number }
export const REST_FACE: Face = { yaw: 0, pitch: 0, roll: 0, brow: 0, frown: 0, smile: 0, glow: 0, lid: 0, gx: 0, gy: 0 }
/** the open hand: sideways, up (picture px), wrist, fingers, thumb (radians), nearer to the viewer */
export type Hand = [number, number, number, number, number, number]
export const REST_HAND: Hand = [0, 0, 0, 0, 0, 0]

export interface Look { face: Partial<Face>; hand: Hand; /** how still he holds himself, 0..1 */ still?: number; /** pages turn and the critical path lights up */ reads?: boolean; nods?: boolean }
export const LOOKS: Record<Mood, Look> = {
  idle: { face: {}, hand: REST_HAND },
  greeting: { face: { smile: .75, brow: .35, roll: .02 }, hand: [4, -13, -.1, -.08, .07, .7] },
  listening: { face: { pitch: .15, yaw: -.3, roll: .045, brow: .35, lid: -.02 }, hand: [-6, 7, .05, .07, -.03, -.3], still: .4 },
  thinking: { face: { yaw: .85, pitch: .95, roll: .035, lid: .5, gx: .8, gy: 1, frown: .6, glow: .5 }, hand: [-9, 11, .09, .14, -.07, -.5], reads: true },
  speaking: { face: { brow: .12 }, hand: REST_HAND },
  explaining: { face: { brow: .25, roll: -.02, glow: .3 }, hand: REST_HAND },
  success: { face: { smile: 1, lid: .1, glow: .9 }, hand: [2, -6, -.05, .1, -.05, .3], nods: true },
  warning: { face: { frown: 1, pitch: .2, brow: -.3 }, hand: [5, -15, -.13, -.02, .05, .8], still: .5 },
  uncertain: { face: { roll: .075, brow: .95, frown: .3, yaw: -.4 }, hand: [8, -7, .07, -.12, .1, .6] },
  error: { face: { frown: .55, brow: .5, pitch: .45, roll: -.035, lid: .12 }, hand: [-3, 5, .07, .02, .03, 0] },
}
/** the one with a drawing opens it when he is asked and rolls it up when he rests; he bends well over it while he looks for the answer */
export const opensDrawing = (m: Mood) => m !== 'idle' && m !== 'greeting'
export const OVER_DRAWING: Partial<Face> = { pitch: 1.75, yaw: .2, lid: .62, gy: 1.3, gx: 0, frown: .45 }
/** places the hand visits while he speaks */
export const GESTURES: Hand[] = [[3, -9, -.07, -.05, .04, .5], [9, -4, .05, -.09, .06, .9], [-3, -14, -.11, .03, -.02, .3], [6, -11, -.02, -.11, .08, .8], [-5, -5, .08, .05, .02, .1], [2, -2, .03, -.03, 0, .3]]

/** how long the look of a new answer stays before he rests again */
export const AFTER_ANSWER_MS = 6000
export interface Now {
  hearing: boolean
  /** the question is being written down, answered, or its sound is being made */
  working: boolean
  /** sound is playing */
  speaking: boolean
  /** the last turn, when its answer or error came less than AFTER_ANSWER_MS ago */
  fresh: { error: boolean; unsure: boolean; bad: boolean } | null
  /** the last turn was small talk */
  chat?: boolean
  /** the answer has several parts */
  long: boolean
}
export function moodOf(n: Now): Mood {
  if (n.hearing) return 'listening'
  if (n.chat) return 'greeting'
  if (n.speaking) return n.long ? 'explaining' : 'speaking'
  if (n.working) return 'thinking'
  if (!n.fresh) return 'idle'
  return n.fresh.error ? 'error' : n.fresh.unsure ? 'uncertain' : n.fresh.bad ? 'warning' : 'success'
}
