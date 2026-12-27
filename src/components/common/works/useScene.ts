import { useEffect, useMemo, useState } from 'react'

export type SceneKind = 'pressure' | 'station' | 'gas' | 'railway' | 'weather' | 'bridges' | 'rockfall' | 'gates' | 'blueprint' | 'sketch' | 'pulse'
/** a point of the picture, in shares of its width and height */
export type Point = [number, number]
export interface Scene<I> { url: string | null; info: I | null; /** this browser cannot draw it: a sample picture is shown instead */ failed: boolean; busy: boolean }
const W = 2880, H = 1200, KEEP = 10
const made = new Map<string, { url: string; info: unknown }>(), broken = new Set<string>()

/**
 * The picture of a control module, drawn in the browser from the project's own figures (the land at its real heights, the
 * stations at their real progress), so it can never say something else than the numbers beside it. The same figures give the
 * same picture and are drawn once a session. `data` null = nothing to draw yet.
 */
export function useScene<I>(kind: SceneKind, data: object | null, dark: boolean): Scene<I> {
  const mode = dark ? 'night' : 'day', body = useMemo(() => (data ? JSON.stringify(data) : ''), [data]), key = `${kind}|${mode}|${body}`
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!body || made.has(key) || broken.has(kind)) return
    let w: Worker | null = null
    const fail = (why: unknown) => { console.warn('scene', kind, why); broken.add(kind); redraw((n) => n + 1) }
    const t = setTimeout(() => {
      try {
        w = new Worker(new URL('./scene.worker.js', import.meta.url), { type: 'module' })
        w.onerror = (e) => fail(e.message)
        w.onmessage = ({ data: r }: MessageEvent<{ blob?: Blob; info?: unknown; error?: string }>) => {
          w?.terminate(); w = null
          if (!r.blob) return fail(r.error)
          made.set(key, { url: URL.createObjectURL(r.blob), info: r.info })
          for (const k of [...made.keys()].slice(0, Math.max(0, made.size - KEEP))) { URL.revokeObjectURL(made.get(k)!.url); made.delete(k) }
          redraw((n) => n + 1)
        }
        w.postMessage({ kind, mode, data: JSON.parse(body), W, H })
      } catch (e) { fail(e) }
    }, 60)
    return () => { clearTimeout(t); w?.terminate() }
  }, [key, kind, mode, body])
  const got = made.get(key)
  return { url: got?.url ?? null, info: (got?.info as I) ?? null, failed: broken.has(kind), busy: !!body && !got && !broken.has(kind) }
}
