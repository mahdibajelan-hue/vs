import { useVoice } from './useVoice'

/** how loud each half second of a recording was; only known on the device that recorded it, while the app stays open */
export const loud = new Map<string, number[]>()
useVoice.subscribe((a, b) => { const l = a.live; if (!l || l === b.live || l.paused) return; const list = loud.get(l.record) ?? [], i = Math.floor(l.ms / 500); while (list.length < i) list.push(0); list[i] = Math.max(list[i] ?? 0, l.level); loud.set(l.record, list) })
