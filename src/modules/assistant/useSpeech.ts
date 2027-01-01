import { useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { supabase } from '../../lib/supabaseClient'
import { listenTo, stopListening } from './figure/voiceMeter'

/** how the voice sounds on this device; 1 is the voice as it is */
export interface VoiceSet { voice: string; speed: number; pitch: number; tone: number; rhythm: number; pause: number; volume: number }
export type Who = 'avid' | 'radin'
export const WHO_FA: Record<Who, string> = { avid: 'آوید', radin: 'رادین' }
const EVEN: VoiceSet = { voice: 'gyro', speed: 1, pitch: 1, tone: 0.65, rhythm: 0.8, pause: 0.25, volume: 1 }
/** the sage speaks lower and calmer, the young engineer a little higher and quicker; both can be changed in the settings */
export const NORMAL: Record<Who, VoiceSet> = { avid: { ...EVEN, speed: 0.95, pitch: 0.89, pause: 0.35 }, radin: { ...EVEN, speed: 1.05, pitch: 1.05 } }
export const RANGE: Record<Exclude<keyof VoiceSet, 'voice'>, [number, number, number]> = { speed: [0.7, 1.5, 0.05], pitch: [0.85, 1.2, 0.01], tone: [0, 1.2, 0.05], rhythm: [0, 1.2, 0.05], pause: [0, 1.5, 0.05], volume: [0.2, 2, 0.1] }
export type Mode = 'normal' | 'car' | 'meeting'
const KEY = 'farin.assistant.sound'
type Sets = Record<Who, VoiceSet>
function tidy(from: Partial<VoiceSet> | undefined, base: VoiceSet): VoiceSet {
  const set = { ...base }
  for (const [k, [lo, hi]] of Object.entries(RANGE) as [keyof typeof RANGE, number[]][]) { const v = Number(from?.[k]); if (from?.[k] != null && Number.isFinite(v)) set[k] = Math.min(hi, Math.max(lo, v)) }
  if (typeof from?.voice === 'string') set.voice = from.voice.slice(0, 20)
  return set
}
function kept(): { sets: Sets; mode: Mode } {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { set?: Partial<VoiceSet>; sets?: Partial<Record<Who, Partial<VoiceSet>>>; mode?: Mode }
    // what was chosen when both had one voice stays; only the height and the pace now tell them apart
    const old = (w: Who): Partial<VoiceSet> | undefined => r.set && { ...r.set, pitch: (r.set.pitch ?? 1) * NORMAL[w].pitch, speed: (r.set.speed ?? 1) * NORMAL[w].speed }
    return { sets: { avid: tidy(r.sets?.avid ?? old('avid'), NORMAL.avid), radin: tidy(r.sets?.radin ?? old('radin'), NORMAL.radin) }, mode: r.mode === 'car' || r.mode === 'meeting' ? r.mode : 'normal' }
  } catch { return { sets: { avid: { ...NORMAL.avid }, radin: { ...NORMAL.radin } }, mode: 'normal' } }
}
export const useSound = create<{ sets: Sets; mode: Mode; change: (who: Who, v: Partial<VoiceSet>) => void; setMode: (m: Mode) => void }>()((put, get) => {
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ sets: get().sets, mode: get().mode })) } catch { /* a private window */ } }
  return { ...kept(), change: (who, v) => { put({ sets: { ...get().sets, [who]: { ...get().sets[who], ...v } } }); keep() }, setMode: (mode) => { put({ mode }); keep() } }
})

/** Reads aloud with Farin's own voice from the server; when it is not there, with a Persian voice of the device, when it has one. */
export function useSpeech(open: boolean, who: Who = 'avid') {
  const [voices, setVoices] = useState<string[] | null>(null), [own, setOwn] = useState<SpeechSynthesisVoice | null>(null), [on, setOn] = useState<string | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), [reading, setReading] = useState<string | null>(null)
  const ctx = useRef<AudioContext | null>(null), src = useRef<AudioBufferSourceNode | null>(null), turn = useRef(0)
  useEffect(() => {
    if (!open || voices) return
    let live = true; void supabase.functions.invoke('farin-voice', { body: { look: true } }).then(({ data }) => { if (live) setVoices((data as { voices?: string[] } | null)?.voices ?? []) }, () => { if (live) setVoices([]) })
    return () => { live = false }
  }, [open, voices])
  useEffect(() => {
    const s = window.speechSynthesis; if (!s) return
    const look = () => setOwn(s.getVoices().find((v) => /^fa/i.test(v.lang)) ?? null)
    look(); s.addEventListener?.('voiceschanged', look); return () => s.removeEventListener?.('voiceschanged', look)
  }, [])
  const stop = useCallback(() => { turn.current++; try { src.current?.stop() } catch { /* already ended */ } if (src.current) stopListening(); src.current = null; window.speechSynthesis?.cancel(); setOn(null); setBusy(false); setReading(null) }, [])
  useEffect(() => () => { turn.current++; try { src.current?.stop() } catch { /* already ended */ } if (src.current) stopListening(); window.speechSynthesis?.cancel(); void ctx.current?.close().catch(() => undefined) }, [])
  /** phones allow sound only after a touch: every press that may lead to a spoken answer calls this */
  const ready = useCallback(() => { try { ctx.current ??= new AudioContext(); if (ctx.current.state !== 'running') void ctx.current.resume() } catch { /* no sound on this device */ } }, [])
  const farin = !!voices?.length
  const say = useCallback(async (id: string, text: string, as: Who = who) => {
    stop(); const mine = turn.current, set = useSound.getState().sets[as]; if (!text) return
    const { spoken } = await import('./lib/speech'); if (turn.current !== mine) return
    setOn(id); setFailed(false)
    if (farin) {
      setBusy(true)
      try {
        const { data, error } = await supabase.functions.invoke('farin-voice', { body: { text: spoken(text), ...set, volume: undefined } })
        if (turn.current !== mine) return
        if (error || !(data instanceof Blob)) throw new Error('voice')
        ctx.current ??= new AudioContext(); const c = ctx.current, sound = await c.decodeAudioData(await data.arrayBuffer()); if (turn.current !== mine) return
        const s = c.createBufferSource(), g = c.createGain(); g.gain.value = set.volume; s.buffer = sound; s.connect(g).connect(c.destination); listenTo(c, s); s.onended = () => { if (turn.current === mine) { src.current = null; stopListening(); setOn(null) } }
        src.current = s; setBusy(false); s.start(); return
      } catch { if (turn.current !== mine) return; setBusy(false) }
    }
    const v = own, s = window.speechSynthesis
    if (!v || !s) { setOn(null); setFailed(true); return }
    const u = new SpeechSynthesisUtterance(spoken(text)); u.lang = 'fa-IR'; u.voice = v; u.rate = set.speed; u.pitch = set.pitch; u.volume = Math.min(1, set.volume); u.onstart = () => { if (turn.current === mine) setReading(u.text) }; u.onend = u.onerror = () => { if (turn.current === mine) { setOn(null); setReading(null) } }; s.speak(u)
  }, [farin, own, stop, who])
  return { can: farin || !!own, /** the server has not yet said which voices it has */ looking: voices === null, farin, voices: voices ?? [], on, busy, failed, /** the text the device's own voice is reading; its sound cannot be measured */ reading, say, stop, ready }
}
export type Speech = ReturnType<typeof useSpeech>
