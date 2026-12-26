import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import day from './art/day.webp'
import daySmall from './art/day-small.webp'
import dayWork from './art/day-work.webp'
import dayAt from './art/day.json'
import night from './art/night.webp'
import nightSmall from './art/night-small.webp'
import nightWork from './art/night-work.webp'
import nightAt from './art/night.json'

type Patch = number[] // where it lies in the sheet, its size, and where it goes in the 2880 × 1200 picture
type At = Record<'solid' | 'ghost' | 'crane', Patch[]>
const ART = { day: { small: daySmall, large: day, work: dayWork, at: dayAt as At }, night: { small: nightSmall, large: night, work: nightWork, at: nightAt as At } }
const HIGH = 41.667, NAMES = .768 // the picture's height for a width of 100; the line all labels stand on
export interface Tag { key: string; name: string; value: string; note: string; tone: 'work' | 'ok' | 'bad' | 'plan'; /** the point it speaks of, shares of the picture */ x: number; y: number; /** the middle of its label */ at: number; go: () => void }

/**
 * The work as a pipe over a valley: forty spans laid from the camp towards the finish — solid as far as the work is approved, seen
 * through as far as the plan wants it today — and the crane at the head. Every span is a piece of its own, placed by the figures.
 */
export const BuildPicture = memo(function BuildPicture({ solid, planned, dark, tags }: { solid: number; planned: number; dark: boolean; tags: Tag[] }) {
  const art = ART[dark ? 'night' : 'day'], canvas = useRef<HTMLCanvasElement>(null), [sheet, setSheet] = useState<{ of: string; img: HTMLImageElement } | null>(null), [shown, setShown] = useState('')
  useEffect(() => { let on = true; const img = new Image(); img.src = art.work; img.decode().then(() => { if (on) setSheet({ of: art.work, img }) }).catch(() => undefined); return () => { on = false } }, [art])
  useEffect(() => {
    const q = canvas.current?.getContext('2d'); if (!q) return
    q.clearRect(0, 0, 2880, 1200); if (sheet?.of !== art.work) return
    const put = ([sx, sy, w, h, x, y]: Patch) => { if (w) q.drawImage(sheet.img, sx, sy, w, h, x, y, w, h) }
    art.at.solid.slice(0, solid).forEach(put); art.at.ghost.slice(solid, Math.max(solid, planned)).forEach(put); if (art.at.crane[solid]) put(art.at.crane[solid])
  }, [solid, planned, sheet, art])
  return (
    <div className="sup-pic" data-shown={shown === art.large || undefined}>
      <img key={art.large} alt="" draggable={false} decoding="async" fetchPriority="high" src={art.small} srcSet={`${art.small} 1440w, ${art.large} 2880w`} sizes="100vw" onLoad={() => setShown(art.large)} />
      <canvas ref={canvas} width={2880} height={1200} aria-hidden />
      {tags.map((t) => (
        <button key={t.key} type="button" className="sup-tag bld-tag" data-tone={t.tone} style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, '--stem': (NAMES - t.y) * HIGH, '--shift': (t.at - t.x) * 100 } as CSSProperties} onClick={t.go}>
          <i aria-hidden /><span><em>{t.name}</em><b>{t.value} <small>{t.note}</small></b></span>
        </button>
      ))}
    </div>
  )
})
