import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { friendly } from '../minutes/useMinutesStore'
import { SAME, introduced, belongs, centre, twins, type Voice } from './lib/voices'
import { baseOf } from './lib/bars'
import * as keep from './lib/keep'
import { readFile, samplesOf, seal, sha, unseal } from './lib/sound'
import type { Pieces } from './lib/diarize'
import type { Done, Job, Share } from './lib/work'
import type { Person } from '../../../../supabase/functions/office-voice/mind'

/**
 * «دستیار جلسه»: the recording, the talk in turns and the proposals of one set of minutes. It lives beside the pages, so a recording goes on while
 * the secretary moves between the steps of the form. The sound is first in the browser's own store, then encrypted in the server's; who spoke is
 * worked out on this device; the words are written by the engine the admin chose, and only after the secretary asked for it.
 */
export interface VRecord { id: string; minutes_id: string; kind: 'live' | 'file'; name: string; state: 'open' | 'closed'; ms: number; inside: boolean; shared: boolean; created_at: string; sound_gone_at: string | null; sound_gone_why: string }
export interface VPart { id: string; record_id: string; n: number; from_ms: number; ms: number; path: string; mime: string }
export interface VSpeaker { id: string; n: number; person_id: string | null; name: string; how: '' | 'intro' | 'print' | 'hand'; sure: number; why: string; confirmed_at: string | null }
export interface VSegment { id: string; record_id: string | null; part_id: string | null; voice: number | null; from_ms: number; to_ms: number; ord: number; speaker_id: string | null; by_hand: boolean; sure: number; raw: string | null; text: string; note: string; typed: boolean; state: 'new' | 'wait' | 'work' | 'done' | 'empty' | 'failed'; engine: string; error: string; edited_at: string | null }
export interface VItem { id: string; run_id: string | null; kind: 'decision' | 'resolution' | 'commitment' | 'action' | 'followup' | 'disagreement' | 'open'; title: string; body: string; quote: string; segments: string[]; at_ms: number | null; topic_id: string | null; topic_title: string; topic_sure: boolean; person_id: string | null; owner_id: string | null; owner_name: string; /** office/023 */ approver_person: string | null; approver_id: string | null; approver_name: string; start_date: string | null; due_date: string | null; due_quote: string; trust: 'sure' | 'check' | 'open'; why: string; state: 'new' | 'accepted' | 'rejected'; final_title: string | null; final_body: string | null; resolution_id: string | null; decided_by: string | null; decided_at: string | null }
export interface VRun { id: string; at: string; state: 'work' | 'done' | 'failed'; model: string; error: string; turns: number; talk: { topic_id: string | null; title: string; text: string; segments: string[] }[] }
export interface Engine { available: boolean; voice: boolean; engine: string; host: string }
export interface Live { minutes: string; record: string; paused: boolean; ms: number; level: number }

interface State {
  minutes: string | null; loading: boolean; error: string; note: string
  records: VRecord[]; parts: VPart[]; speakers: VSpeaker[]; voices: Voice[]; segments: VSegment[]; items: VItem[]; runs: VRun[]; terms: { term: string; wrong: string[] }[]; engine: Engine | null; print: string | null
  live: Live | null; /** pieces of sound on their way to the server */ queue: number; stuck: string; /** share of the voice models that has come, the first time on this device */ tools: number | null; /** the models are on this device and answered */ toolsReady: boolean; /** share of a file that is read, 0…1 */ reading: number | null; writing: boolean; /** goes on writing as new pieces come in */ follow: boolean; analysing: boolean
  playing: string | null
  open: (minutes: string, edit: boolean) => Promise<void>; refresh: () => Promise<void>
  start: (minutes: string, o: { inside: boolean; /** words are written while the recording goes on, proposals when it ends */ along?: boolean }) => Promise<void>; along: (on: boolean) => void; pause: () => void; stop: () => Promise<void>
  addFile: (minutes: string, f: File, o: { inside: boolean }) => Promise<void>; cancelFile: () => void; retry: () => void
  /** `again`: also the turns for which nothing was written */ write: (again?: boolean) => Promise<void>; /** words, then proposals, in one go */ build: (again?: boolean) => Promise<void>; analyse: () => Promise<void>
  setPerson: (speaker: string, person: string | null, name?: string) => Promise<void>; confirm: (speaker: string) => Promise<void>; merge: (from: string, into: string) => Promise<void>; moveTurn: (segment: string, speaker: string | 'new') => Promise<void>
  setText: (segment: string, text: string) => Promise<void>; setNote: (segment: string, note: string) => Promise<void>; addTyped: (after: number, text: string, speaker: string | null) => Promise<void>; removeTyped: (segment: string) => Promise<void>
  judge: (item: string, patch: Partial<Pick<VItem, 'state' | 'final_title' | 'final_body' | 'resolution_id' | 'topic_id'>>) => Promise<void>
  share: (record: string, on: boolean) => Promise<void>; dropRecord: (record: string, soundOnly: boolean, why: string) => Promise<void>
  play: (segment: string, on?: boolean) => Promise<void>; quiet: () => void
  savePrint: (consent: string, onLevel: (left: number) => void) => Promise<void>; dropPrint: () => Promise<void>
}
const SLICE = 2000
/** where in the meeting the sound that is being played is, in milliseconds */
let placeOf: () => number | null = () => null
export const heardAt = () => placeOf()
/** how long a piece of a live recording is: at the first silence after `soft`, at `hard` in any case. Shorter while the words are written along with
 * the talk, the first one shortest; not shorter still, because the voices are told apart by what each says within a piece */
export const pieceOf = (n: number, along: boolean) => (along ? (n === 0 ? { soft: 35_000, hard: 55_000 } : { soft: 70_000, hard: 105_000 }) : { soft: 100_000, hard: 150_000 })
const say = (e: unknown) => friendly(e instanceof Error ? e.message : String(e))
const bad = (e: { message: string } | null) => { if (e) throw new Error(e.message) }
const newId = () => crypto.randomUUID()

// ── the workers: telling the voices apart takes about an eighth of the length of the sound on one core, so a computer does several pieces side by side
export const lanes = (cores = 2, gigabytes = 8, phone = false) => (phone || gigabytes < 4 ? 1 : Math.max(1, Math.min(3, Math.floor(cores / 2))))
const PHONE = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
const LANES = typeof navigator === 'undefined' ? 1 : lanes(navigator.hardwareConcurrency, (navigator as { deviceMemory?: number }).deviceMemory, PHONE)
let jobs = 0
/** told how much of the models has come; null: they are here */
let onShare: (share: number | null) => void = () => undefined, onReady: () => void = () => undefined
interface Hand { worker: Worker; waiting: Map<number, (d: Done) => void> }
const hands: Hand[] = []
function hand(): Hand {
  const idle = [...hands].sort((a, b) => a.waiting.size - b.waiting.size)[0]; if (idle && (!idle.waiting.size || hands.length >= LANES)) return idle
  const h: Hand = { worker: new Worker(new URL('./lib/work.ts', import.meta.url), { type: 'module' }), waiting: new Map() }; hands.push(h)
  h.worker.onmessage = (e: MessageEvent<Done | Share>) => { if ('share' in e.data) { onShare(e.data.share); return } onShare(null); if (!e.data.error) onReady(); h.waiting.get(e.data.id)?.(e.data); h.waiting.delete(e.data.id) }
  h.worker.onerror = () => { onShare(null); hands.splice(hands.indexOf(h), 1); h.worker.terminate(); for (const [id, f] of h.waiting) f({ id, mp3: null, pieces: null, error: 'worker' }); h.waiting.clear() }
  return h
}
function compute(samples: Float32Array, keepSound: boolean): Promise<Done> {
  const h = hand(), id = ++jobs, base = new URL(import.meta.env.BASE_URL, window.location.href).href
  return new Promise((ok) => { h.waiting.set(id, ok); h.worker.postMessage({ id, samples, base, keep: keepSound } satisfies Job, [samples.buffer as ArrayBuffer]) })
}
/** the models are fetched while the talk begins, not when its first piece is ready */
const warm = () => { try { void compute(new Float32Array(0), false) } catch { /* only a head start */ } }
const keys = new Map<string, Promise<string>>()
const keyOf = (record: string) => { if (!keys.has(record)) keys.set(record, (async () => { const { data, error } = await supabase.rpc('ofc_vc_key', { p_record: record }); if (error || !data) { keys.delete(record); throw new Error('کلید این صدا در دسترس نیست') } return data as string })()); return keys.get(record)! }

export const useVoice = create<State>()((set, get) => {
  // ── pieces to the server: worked out and uploaded side by side, entered one after another, so the voices are numbered in the order of the talk
  type Piece = { minutes: string; record: string; n: number; from: number; load: () => Promise<Float32Array>; raw?: Blob; local: boolean }
  const list: Piece[] = []; let busy = false, timer: ReturnType<typeof setTimeout> | null = null, wait = 3000
  const count = () => set({ queue: list.length })
  interface Ready { ms: number; part: string | undefined; old: boolean; path: string; bytes: number; sha: string; pieces: Pieces | null; took: number }
  const ready = new Map<Piece, Promise<Ready | null>>()
  /** null: there is nothing (more) to enter for this piece */
  async function prepare(p: Piece): Promise<Ready | null> {
    const old = (await supabase.from('ofc_vc_parts').select('id').eq('record_id', p.record).eq('n', p.n).maybeSingle()); bad(old.error)
    if (old.data) { const { count: c, error } = await supabase.from('ofc_vc_segments').select('id', { count: 'exact', head: true }).eq('part_id', old.data.id); bad(error); if (c) return null }
    let samples: Float32Array
    try { samples = await p.load() } catch { if (p.raw && p.raw.size > 4000) throw new Error('decode'); return null }
    const ms = Math.round(samples.length / 16), began = Date.now(); if (ms < 300) return null
    const d = await compute(samples, true); if (!d.mp3) throw new Error(d.error || 'mp3')
    const path = `${p.minutes}/${p.record}/${p.n}`, part = old.data?.id as string | undefined, took = Date.now() - began
    if (!part) {
      const sealed = await seal(d.mp3, await keyOf(p.record))
      const up = await supabase.storage.from('office-audio').upload(path, new Blob([sealed as BlobPart], { type: 'application/octet-stream' }), { contentType: 'application/octet-stream' })
      if (up.error && !/exists|duplicate/i.test(up.error.message)) throw new Error(up.error.message)
      // a file of an earlier try that stopped before its row was written is sealed with the same key: it is the same sound
    }
    return { ms, part, old: !!part, path, bytes: d.mp3.length, sha: await sha(d.mp3), pieces: d.pieces, took }
  }
  async function enter(p: Piece, d: Ready) {
    const ms = d.ms, part = d.part ?? newId()
    if (!d.old) bad((await supabase.from('ofc_vc_parts').insert({ id: part, record_id: p.record, minutes_id: p.minutes, n: p.n, from_ms: p.from, ms, path: d.path, mime: 'audio/mpeg', bytes: d.bytes, sha256: d.sha })).error)
    void supabase.from('ofc_vc_times').insert({ minutes_id: p.minutes, step: 'split', ms: d.took, n: Math.round(ms / 1000), note: { lanes: LANES } }).then(() => undefined, () => undefined)
    const pieces: Pieces = d.pieces?.turns.length ? d.pieces : d.pieces ? { turns: [], voices: [] } : { turns: Array.from({ length: Math.ceil(ms / 30_000) }, (_, i) => ({ from: i * 30_000, to: Math.min(ms, (i + 1) * 30_000), voice: 0, sure: 0 })), voices: [] }
    // which of the meeting's voices these are; the newest state is read, another page may have worked too
    const [sp, vo, rc] = await Promise.all([supabase.from('ofc_vc_speakers').select('id, n').eq('minutes_id', p.minutes).order('n'), supabase.from('ofc_vc_voices').select('*').eq('minutes_id', p.minutes).order('part_id').order('voice'), supabase.from('ofc_vc_records').select('*').eq('minutes_id', p.minutes)]); bad(sp.error ?? vo.error ?? rc.error)
    const had = (vo.data ?? []).map((v) => ({ part: v.part_id, voice: v.voice, vector: v.vector, seconds: v.seconds, speaker: v.speaker_id })) as Voice[], known = (sp.data ?? []).map((s) => ({ id: s.id as string, voices: had.filter((v) => v.speaker === s.id) })), to = belongs(known, pieces.voices)
    let n = Math.max(0, ...(sp.data ?? []).map((s) => s.n as number)); const fresh: { id: string; minutes_id: string; n: number }[] = []
    pieces.voices.forEach((_, i) => { if (!to[i]) { to[i] = newId(); fresh.push({ id: to[i]!, minutes_id: p.minutes, n: ++n }) } })
    if (fresh.length) bad((await supabase.from('ofc_vc_speakers').insert(fresh)).error)
    if (pieces.voices.length) bad((await supabase.from('ofc_vc_voices').upsert(pieces.voices.map((v, i) => ({ part_id: part, voice: i, minutes_id: p.minutes, vector: v.vector, seconds: v.seconds, speaker_id: to[i] })), { onConflict: 'part_id,voice', ignoreDuplicates: true })).error)
    const base = baseOf((rc.data ?? []) as VRecord[], p.record)
    if (pieces.turns.length) bad((await supabase.from('ofc_vc_segments').insert(pieces.turns.map((t) => ({ minutes_id: p.minutes, record_id: p.record, part_id: part, voice: pieces.voices.length ? t.voice : null, from_ms: p.from + t.from, to_ms: p.from + t.to, ord: base + p.from + t.from, speaker_id: pieces.voices.length ? to[t.voice] : null, sure: t.sure })))).error)
  }
  /** the next pieces are begun while the first is still on its way; one that fails is begun again when its turn comes */
  const ahead = () => { for (const p of list.slice(0, LANES)) if (!ready.has(p)) { const r = prepare(p); ready.set(p, r); r.catch(() => ready.delete(p)) } }
  // what the page shows is read again beside the work, never twice at a time
  let looking = false, again = false
  const show = () => { if (looking) { again = true; return } looking = true; void get().refresh().finally(() => { looking = false; if (again) { again = false; show() } }) }
  async function pump() {
    if (busy) return; busy = true; if (timer) { clearTimeout(timer); timer = null }
    while (list.length) {
      const p = list[0]; ahead()
      try { const d = await ready.get(p)!; if (d) await enter(p, d); ready.delete(p); if (p.local) await keep.drop(p.record, p.n); last = p.minutes; list.shift(); wait = 3000; set({ stuck: '' }); count(); if (get().minutes === p.minutes) { show(); if (get().follow) void get().write().catch(() => undefined) } } catch (e) {
        ready.delete(p)
        const m = e instanceof Error ? e.message : ''
        set({ stuck: m === 'decode' ? 'این بخش از صدا در این مرورگر باز نشد؛ روی همین دستگاه نگه داشته شده است.' : navigator.onLine ? `بارگذاری صدا انجام نشد؛ خودکار دوباره امتحان می‌شود. (${say(e).slice(0, 90)})` : 'اینترنت قطع است؛ صدا روی همین دستگاه نگه داشته شده و با وصل شدن اینترنت فرستاده می‌شود.' })
        // one piece that cannot be opened must not hold up the others
        if (m === 'decode') { list.shift(); count(); continue }
        timer = setTimeout(() => { timer = null; void pump() }, wait); wait = Math.min(60_000, wait * 2); break
      }
    }
    busy = false
    if (!list.length && last && !get().live && get().reading === null) { const m = last; last = ''; await tidy(m).catch(() => undefined); rest(m) }
  }
  /** the secretary asked for words and proposals while sound was still coming: the proposals are made when all of it is in */
  let whole = ''
  const rest = (m: string) => { if (whole === m && get().minutes === m && !list.length && !get().live) { whole = ''; void get().build().catch(() => undefined) } }
  // when all the sound of a recording is in: one person who was given two numbers in two pieces becomes one; what a person has set is left alone
  let last = ''
  async function tidy(minutes: string) {
    if (get().minutes !== minutes) return
    // a recording that ended without a line, or with its page closed, gets its length from the sound that arrived
    await get().refresh()
    for (const r of get().records) if (r.kind === 'live' && r.state === 'open' && r.id !== get().live?.record) { const ms = Math.max(0, ...get().parts.filter((x) => x.record_id === r.id).map((x) => x.from_ms + x.ms)); if (ms) await supabase.from('ofc_vc_records').update({ state: 'closed', ms }).eq('id', r.id) }
    for (let i = 0; i < 12; i++) {
      await get().refresh(); const s = get(), set_ = (id: string) => { const x = s.speakers.find((k) => k.id === id); return !!x && (!!x.person_id || !!x.name || !!x.confirmed_at) }
      const p = sameVoice(s.speakers, s.voices).find(([a, b, c]) => c >= SAME && !(set_(a) && set_(b))); if (!p) break
      const [from, into] = set_(p[1]) ? [p[0], p[1]] : [p[1], p[0]]; bad((await supabase.rpc('ofc_vc_join', { p_from: from, p_into: into })).error)
    }
    await names(minutes)
  }
  /** names for the voices: from a kept sample, then from how people introduced themselves; both only as a guess */
  async function names(id: string) {
    const free = () => get().speakers.filter((x) => !x.person_id && !x.name && x.how !== 'hand'), taken = () => new Set(get().speakers.map((x) => x.person_id).filter(Boolean)); if (get().minutes !== id || !free().length) return
    const { data: near } = await supabase.rpc('ofc_vc_known', { p_minutes: id })
    for (const k of ((near ?? []) as { speaker_id: string; person_id: string; alike: number }[]).sort((a, b) => b.alike - a.alike)) if (k.alike >= 0.55 && free().some((x) => x.id === k.speaker_id) && !taken().has(k.person_id)) { const g = { person_id: k.person_id, how: 'print' as const, sure: k.alike, why: 'از نمونهٔ صدای ثبت‌شدهٔ خود او' }; await supabase.from('ofc_vc_speakers').update(g).eq('id', k.speaker_id); patch('speakers', k.speaker_id, g) }
    const { data: pp } = await supabase.from('ofc_minutes_people').select('id, user_id, name, position, org, role').eq('minutes_id', id), people = (pp ?? []).map((x) => ({ id: x.id, user: x.user_id, name: x.name, position: x.position ?? '', org: x.org ?? '', role: x.role })) as Person[]
    for (const [sp, w] of introduced(get().segments.filter((x) => x.state === 'done').map((x) => ({ speaker: x.speaker_id, at: x.ord, text: x.text })), people, get().segments[0]?.ord ?? 0)) if (free().some((x) => x.id === sp) && !taken().has(people[w.person].id)) { const g = { person_id: people[w.person].id, how: 'intro' as const, sure: 0.6, why: `معرفی خود او: «${w.words}»` }; await supabase.from('ofc_vc_speakers').update(g).eq('id', sp); patch('speakers', sp, g) }
  }
  const add = (p: Piece) => { if (list.some((x) => x.record === p.record && x.n === p.n)) return; list.push(p); count(); if (busy) ahead(); void pump() }
  if (typeof window !== 'undefined') window.addEventListener('online', () => { wait = 3000; void pump() })

  onShare = (share) => { const s = share === null ? null : Math.floor(share * 100) / 100; if (get().tools !== s) set({ tools: s }) }
  onReady = () => { if (!get().toolsReady) set({ toolsReady: true }) }

  // ── the microphone
  let mic: { stream: MediaStream; ctx: AudioContext | null; rec: MediaRecorder; tick: number; next: () => void; end: () => Promise<void>; lock: { release: () => Promise<void> } | null } | null = null
  let file: { stop: boolean } | null = null, audio: HTMLAudioElement | null = null, audioPart = '', playUntil = 0
  const sounds = new Map<string, Promise<string>>()
  placeOf = () => { const s = get(), x = s.segments.find((k) => k.id === s.playing), p = s.parts.find((k) => k.id === x?.part_id); return x && p && audio && audioPart === p.id ? x.ord + Math.max(0, audio.currentTime * 1000 + p.from_ms - x.from_ms) : null }
  const patch = <K extends 'speakers' | 'segments' | 'items' | 'records'>(k: K, id: string, p: object) => set((s) => ({ [k]: (s[k] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...p } : x)) }) as unknown as Partial<State>)
  const act = async (f: () => Promise<void>) => { set({ error: '' }); try { await f() } catch (e) { set({ error: say(e) }); throw e } }
  const micError = (e: unknown) => { const n = (e as { name?: string })?.name; return new Error(n === 'NotAllowedError' || n === 'SecurityError' ? 'دسترسی به میکروفون مجاز نشد. در تنظیمات مرورگر، اجازهٔ میکروفون را برای این سایت روشن کنید.' : n === 'NotFoundError' ? 'میکروفونی پیدا نشد.' : say(e)) }

  return {
    minutes: null, loading: false, error: '', note: '', records: [], parts: [], speakers: [], voices: [], segments: [], items: [], runs: [], terms: [], engine: null, print: null, live: null, queue: 0, stuck: '', tools: null, toolsReady: false, reading: null, writing: false, follow: false, analysing: false, playing: null,

    open: async (minutes, edit) => {
      if (get().minutes !== minutes) { get().quiet(); set({ minutes, records: [], parts: [], speakers: [], voices: [], segments: [], items: [], runs: [], error: '', note: '', follow: whole === minutes, loading: true }) }
      await get().refresh(); set({ loading: false })
      if (!edit) return
      // a computer has the models ready before anybody speaks; a phone fetches them only when a recording begins
      if (!PHONE && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) warm()
      void supabase.functions.invoke('office-voice', { body: { task: 'ping' } }).then(({ data }) => set({ engine: (data as Engine | null) ?? { available: false, voice: false, engine: '', host: '' } }), () => set({ engine: { available: false, voice: false, engine: '', host: '' } }))
      void supabase.rpc('ofc_vc_terms').then(({ data }) => set({ terms: (data ?? []) as State['terms'] })); void supabase.rpc('ofc_vc_my_print').then(({ data }) => set({ print: (data as string | null) ?? null }))
      // sound of an earlier visit that did not reach the server
      const left = keep.piecesOf(await keep.ofMinutes(minutes).catch(() => [])).filter((x) => x.record !== get().live?.record)
      if (left.length) { set({ note: 'بخشی از ضبط قبلی روی همین دستگاه مانده بود؛ در حال بارگذاری است.' }); for (const x of left) add({ minutes, record: x.record, n: x.piece, from: x.from, load: () => samplesOf(x.blob), raw: x.blob, local: true }) }
      const wait_ = get().segments.some((s) => s.state === 'wait' || s.state === 'work'); if (wait_) void get().write()
      // asked for during a recording, and another page was open when its last sound came in
      rest(minutes)
      const run = get().runs[0]; if (run?.state === 'work' && Date.now() - new Date(run.at).getTime() < 8 * 60_000) void get().analyse()
    },
    refresh: async () => {
      const id = get().minutes; if (!id) return
      const q = (t: string) => supabase.from(t).select('*').eq('minutes_id', id)
      const [r, p, s, v, i, u] = await Promise.all([q('ofc_vc_records').order('created_at'), q('ofc_vc_parts').order('n'), q('ofc_vc_speakers').order('n'), q('ofc_vc_voices').order('part_id').order('voice'), q('ofc_vc_items').order('at_ms'), q('ofc_vc_runs').order('at', { ascending: false }).limit(5)])
      // a day-long meeting has more turns than one answer carries
      const seg: VSegment[] = []; for (let a = 0; ; a += 1000) { const { data, error } = await q('ofc_vc_segments').order('ord').range(a, a + 999); if (error) { set({ error: say(error) }); break } seg.push(...((data ?? []) as VSegment[])); if ((data ?? []).length < 1000) break }
      if (get().minutes !== id) return
      if (r.error) { set({ error: say(r.error) }); return }
      set({ records: (r.data ?? []) as VRecord[], parts: (p.data ?? []) as VPart[], speakers: (s.data ?? []) as VSpeaker[], voices: (v.data ?? []).map((x) => ({ part: x.part_id, voice: x.voice, vector: x.vector, seconds: x.seconds, speaker: x.speaker_id })), segments: seg, items: (i.data ?? []) as VItem[], runs: (u.data ?? []) as VRun[] })
    },

    start: (minutes, o) => act(async () => {
      if (get().live) throw new Error('یک ضبط دیگر در جریان است')
      let stream: MediaStream
      // the room as it is: cleaning for a telephone call would take away the quiet voices at the end of the table
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } }) } catch (e) { throw micError(e) }
      const record = newId(), { error } = await supabase.from('ofc_vc_records').insert({ id: record, minutes_id: minutes, kind: 'live', name: '', told: true, inside: o.inside }); if (error) { stream.getTracks().forEach((t) => t.stop()); throw new Error(error.message) }
      warm(); void navigator.storage?.persist?.().catch(() => false)
      let ctx: AudioContext | null = null, ear: AnalyserNode | null = null; try { ctx = new AudioContext(); void ctx.resume(); ear = ctx.createAnalyser(); ear.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(ear) } catch { ear = null }
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)), wave = new Float32Array(1024)
      if (o.along && !o.inside) { set({ follow: true }); whole = minutes }
      let piece = 0, gone = 0, last = performance.now(), begun = 0, still = 0, floor = 0.01, shown = 0
      // each piece is a recording of its own, begun before the one before it ends, so each can be opened by itself and no word falls between
      const begin = () => {
        const n = piece++, from = Math.round(gone), rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 }), parts: Blob[] = []; let k = 0, writes: Promise<unknown> = Promise.resolve(); begun = gone
        rec.ondataavailable = (e) => { if (!e.data.size) return; parts.push(e.data); const i = k++; writes = writes.then(() => keep.put({ key: keep.name(record, n, i), minutes, record, piece: n, from, n: i, mime: rec.mimeType, blob: e.data, at: Date.now() })).catch(() => set({ stuck: 'حافظهٔ این مرورگر پر یا بسته است؛ تا پایان ضبط صفحه را نبندید.' })) }
        const ended = new Promise<void>((ok) => { rec.onstop = () => { const blob = new Blob(parts, { type: rec.mimeType }); void writes.then(() => add({ minutes, record, n, from, load: () => samplesOf(blob), raw: blob, local: true })); ok() } })
        rec.start(SLICE); return { rec, ended }
      }
      let now = begin()
      const next = () => { const old = now; now = begin(); mic!.rec = now.rec; if (old.rec.state !== 'inactive') old.rec.stop() }
      const tick = window.setInterval(() => {
        const l = get().live; if (!l) return; const t = performance.now(), dt = t - last; last = t; if (l.paused) return
        gone += dt; let level = 0; if (ear) { ear.getFloatTimeDomainData(wave); for (const x of wave) level += x * x; level = Math.sqrt(level / wave.length); floor = level < floor ? Math.max(level, 0.0005) : Math.min(0.02, floor * 1.002); still = level < Math.max(floor * 2.2, 0.005) ? still + dt : 0 }
        if (t - shown > 180) { shown = t; set({ live: { ...l, ms: gone, level: Math.min(1, Math.sqrt(level) * 2.4) } }) }
        const age = gone - begun, long = pieceOf(piece - 1, get().follow); if (age > long.hard || (age > long.soft && still > 350)) next()
      }, 60)
      let lock: { release: () => Promise<void> } | null = null
      const stay = () => (navigator as { wakeLock?: { request: (k: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then((x) => { lock = x; if (mic) mic.lock = x }).catch(() => undefined); void stay()
      const seen = () => { if (document.visibilityState === 'visible' && mic) void stay() }, leave = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
      document.addEventListener('visibilitychange', seen); window.addEventListener('beforeunload', leave)
      const end = async () => { window.clearInterval(tick); document.removeEventListener('visibilitychange', seen); window.removeEventListener('beforeunload', leave); if (now.rec.state !== 'inactive') now.rec.stop(); await now.ended; stream.getTracks().forEach((t) => t.stop()); void ctx?.close().catch(() => undefined); void mic?.lock?.release().catch(() => undefined); void supabase.from('ofc_vc_records').update({ state: 'closed', ms: Math.round(gone) }).eq('id', record).then(() => { if (get().minutes === minutes) void get().refresh() }) }
      mic = { stream, ctx, rec: now.rec, tick, next, end, lock }
      stream.getAudioTracks()[0]?.addEventListener('ended', () => { if (mic) { set({ note: 'میکروفون قطع شد و ضبط تا همین‌جا نگه داشته شد؛ برای ادامه دوباره ضبط را شروع کنید.' }); void get().stop() } })
      set({ live: { minutes, record, paused: false, ms: 0, level: 0 }, note: '' }); await get().refresh()
    }),
    along: (on) => {
      const id = get().minutes; if (!id) return
      if (!on) { whole = ''; set({ follow: false }); return }
      whole = id; set({ follow: true, note: '' }); if (get().segments.some((s) => s.state === 'new' && s.part_id)) void get().write().catch(() => undefined)
    },
    pause: () => { const l = get().live; if (!l || !mic) return; if (l.paused) mic.rec.resume(); else mic.rec.pause(); set({ live: { ...l, paused: !l.paused, level: 0 } }) },
    stop: async () => { const m = mic; if (!m) return; mic = null; const l = get().live; if (l?.paused && m.rec.state === 'paused') m.rec.resume(); await m.end(); set({ live: null }) },

    addFile: (minutes, f, o) => act(async () => {
      // the same file handed in again goes on where it stopped
      const name = `${f.name} · ${f.size}`, half = get().records.find((r) => r.kind === 'file' && r.state === 'open' && r.name === name), record = half?.id ?? newId()
      if (!half) bad((await supabase.from('ofc_vc_records').insert({ id: record, minutes_id: minutes, kind: 'file', name, told: true, inside: o.inside })).error)
      const skip = half ? Math.max(0, ...get().parts.filter((p) => p.record_id === record).map((p) => p.n + 1)) : 0, me = (file = { stop: false }), mine = () => list.filter((x) => x.record === record).length, until = (f: () => boolean) => new Promise<void>((ok) => { const t = window.setInterval(() => { if (me.stop || f()) { window.clearInterval(t); ok() } }, 150) }); set({ reading: 0 }); warm()
      try {
        const ms = await readFile(f, 110, skip, async (samples, n, from, share) => { set({ reading: share }); add({ minutes, record, n, from, load: async () => samples.slice(), local: false }); /* one more than is worked on is read, so nobody waits for the reading */ await until(() => mine() <= LANES) }, () => me.stop)
        await until(() => !mine())
        if (!me.stop) { bad((await supabase.from('ofc_vc_records').update({ state: 'closed', ms }).eq('id', record)).error) }
      } catch (e) { const m = e instanceof Error ? e.message : ''; throw new Error(/undecodable|decode|format|codec/i.test(m) || !m ? 'این فایل صوتی در این مرورگر باز نشد. آن را به MP3، M4A یا WAV تبدیل کنید و دوباره بدهید.' : m) } finally { file = null; set({ reading: null }); await get().refresh(); if (last && !list.length) { last = ''; await tidy(minutes).catch(() => undefined) } rest(minutes) }
    }),
    cancelFile: () => { if (file) file.stop = true },
    retry: () => { wait = 3000; void pump() },

    write: (again = false) => act(async () => {
      const id = get().minutes; if (!id) return; set({ follow: true })
      if (again) bad((await supabase.rpc('ofc_vc_again', { p_minutes: id })).error)
      const { error } = await supabase.rpc('ofc_vc_ask', { p_minutes: id, p_again: true }); bad(error); if (get().writing) return
      set({ writing: true, note: '' })
      // one call writes for up to 50 seconds; what is ready is shown meanwhile
      let looking = false; const look = window.setInterval(() => { if (looking || get().minutes !== id) return; looking = true; void get().refresh().finally(() => { looking = false }) }, 5000)
      try {
        for (let quietGo = 0; get().minutes === id && quietGo < 4;) {
          const { data, error: e } = await supabase.functions.invoke('office-voice', { body: { task: 'write', minutes: id } }), d = data as { done?: number; left?: number; stop?: string; error?: string } | null
          await get().refresh(); if (e || !d || d.error) { quietGo++; await new Promise((ok) => setTimeout(ok, 3000 * quietGo)); continue }
          if (d.stop) { set({ note: d.stop === 'no_engine' ? 'مدل تبدیل صدا برای «جلسات» وصل یا روشن نیست؛ مدیر سامانه آن را در صفحهٔ «هوش مصنوعی» تنظیم می‌کند.' : d.stop }); break }
          if (!d.left) break; quietGo = d.done ? 0 : quietGo + 1; if (!d.done) await new Promise((ok) => setTimeout(ok, 4000))
        }
        await get().refresh()
        await names(id)
      } finally { window.clearInterval(look); set({ writing: false }) }
    }),
    build: async (again = false) => {
      const id = get().minutes, open_ = () => get().segments.some((x) => x.state === 'wait' || x.state === 'work' || x.state === 'new' && x.part_id)
      await get().write(again)
      // the writing that was already going on is waited for; a piece that came in as it ended gets a round of its own
      for (let i = 0; i < 2; i++) { while (get().writing && get().minutes === id) await new Promise((ok) => setTimeout(ok, 300)); if (!i && get().minutes === id && !get().note && open_()) await get().write() }
      // more sound is on its way: what is there is being written, the rest follows by itself (`pump`)
      if (id && get().minutes === id && (get().live?.minutes === id || list.some((x) => x.minutes === id) || get().reading !== null)) { whole = id; return }
      whole = ''
      const s = get(), left = s.segments.some((x) => x.state === 'wait' || x.state === 'work'), none = !s.segments.some((x) => x.state === 'done')
      if (s.minutes !== id || left || s.note) return
      if (none) { set({ error: 'مدل صدا برای هیچ بخشی متنی ننوشت. صدا سالم نگه داشته شده است؛ مدیر سامانه در صفحهٔ «هوش مصنوعی»، «آزمایش با صدای خودم» را بزند و پس از اصلاح مدل، همین دکمه را دوباره بزنید.' }); return }
      await get().analyse()
    },
    analyse: () => act(async () => {
      const id = get().minutes; if (!id || get().analysing) return; set({ analysing: true, note: '' })
      try {
        const { data, error } = await supabase.functions.invoke('office-voice', { body: { task: 'analyse', minutes: id } }), run = (data as { run?: string } | null)?.run; if (error || !run) throw new Error('تحلیل شروع نشد؛ کمی بعد دوباره بزنید.')
        for (let i = 0; i < 160 && get().minutes === id; i++) { await new Promise((ok) => setTimeout(ok, i < 20 ? 1500 : 3500)); const { data: r } = await supabase.from('ofc_vc_runs').select('state, error').eq('id', run).maybeSingle(); if (r && r.state !== 'work') { await get().refresh(); if (r.state === 'failed') throw new Error(r.error === 'no_talk' ? 'هنوز متنی برای تحلیل نیست؛ اول گفتار را به متن تبدیل کنید یا متن را دستی وارد کنید.' : 'تحلیل کامل نشد؛ دوباره بزنید.'); return } }
      } finally { set({ analysing: false }) }
    }),

    setPerson: (speaker, person, name = '') => act(async () => { bad((await supabase.from('ofc_vc_speakers').update({ person_id: person, name: person ? '' : name.trim().slice(0, 120), how: person || name.trim() ? 'hand' : '', why: '' }).eq('id', speaker)).error); await get().refresh() }),
    confirm: (speaker) => act(async () => { bad((await supabase.from('ofc_vc_speakers').update({ how: 'hand' }).eq('id', speaker)).error); await get().refresh() }),
    merge: (from, into) => act(async () => { bad((await supabase.rpc('ofc_vc_join', { p_from: from, p_into: into })).error); await get().refresh() }),
    moveTurn: (segment, speaker) => act(async () => {
      let to = speaker
      if (to === 'new') { to = newId(); bad((await supabase.from('ofc_vc_speakers').insert({ id: to, minutes_id: get().minutes, n: Math.max(0, ...get().speakers.map((s) => s.n)) + 1 })).error) }
      bad((await supabase.from('ofc_vc_segments').update({ speaker_id: to, by_hand: true }).eq('id', segment)).error); await get().refresh()
    }),
    setText: (segment, text) => act(async () => { bad((await supabase.from('ofc_vc_segments').update({ text: text.trim() }).eq('id', segment)).error); patch('segments', segment, { text: text.trim(), edited_at: new Date().toISOString() }) }),
    setNote: (segment, note) => act(async () => { bad((await supabase.from('ofc_vc_segments').update({ note: note.trim() }).eq('id', segment)).error); patch('segments', segment, { note: note.trim() }) }),
    addTyped: (after, text, speaker) => act(async () => { const next = get().segments.find((s) => s.ord > after), ord = next ? (after + next.ord) / 2 : after + 1000; bad((await supabase.from('ofc_vc_segments').insert({ minutes_id: get().minutes, text: text.trim(), typed: true, ord, from_ms: Math.max(0, Math.round(after)), to_ms: Math.max(0, Math.round(after)), speaker_id: speaker })).error); await get().refresh() }),
    removeTyped: (segment) => act(async () => { bad((await supabase.from('ofc_vc_segments').delete().eq('id', segment)).error); await get().refresh() }),
    judge: (item, p) => act(async () => { bad((await supabase.from('ofc_vc_items').update(p).eq('id', item)).error); patch('items', item, p) }),
    share: (record, on) => act(async () => { bad((await supabase.from('ofc_vc_records').update({ shared: on }).eq('id', record)).error); patch('records', record, { shared: on }) }),
    dropRecord: (record, soundOnly, why) => act(async () => { get().quiet(); bad((await supabase.rpc('ofc_vc_drop', { p_record: record, p_sound_only: soundOnly, p_why: why })).error); await keep.dropRecord(record).catch(() => undefined); await get().refresh() }),

    play: (segment, on = false) => act(async () => {
      const s = get().segments.find((x) => x.id === segment), p = get().parts.find((x) => x.id === s?.part_id); if (!s || !p) return
      if (get().playing === segment && audio && !audio.paused) { get().quiet(); return }
      if (!sounds.has(p.id)) { if (sounds.size > 8) { const k = [...sounds.keys()].find((x) => x !== audioPart); if (k) { void sounds.get(k)!.then((u) => URL.revokeObjectURL(u)).catch(() => undefined); sounds.delete(k) } } sounds.set(p.id, (async () => { const { data, error } = await supabase.storage.from('office-audio').download(p.path); if (error || !data) throw new Error('فایل این بخش پیدا نشد'); return URL.createObjectURL(new Blob([await unseal(new Uint8Array(await data.arrayBuffer()), await keyOf(p.record_id)) as BlobPart], { type: p.mime })) })()); sounds.get(p.id)!.catch(() => sounds.delete(p.id)) }
      const url = await sounds.get(p.id)!
      if (!audio) { audio = new Audio(); audio.preload = 'auto'; audio.ontimeupdate = () => { if (playUntil && audio!.currentTime * 1000 >= playUntil) { const all = get().segments.filter((x) => x.part_id), i = all.findIndex((x) => x.id === get().playing), nx = all[i + 1]; if (goOn && nx) void get().play(nx.id, true); else get().quiet() } }; audio.onended = () => { const all = get().segments.filter((x) => x.part_id), nx = all[all.findIndex((x) => x.id === get().playing) + 1]; if (goOn && nx) void get().play(nx.id, true); else set({ playing: null }) } }
      if (audioPart !== p.id) { audio.src = url; audioPart = p.id; await new Promise<void>((ok, no) => { audio!.onloadedmetadata = () => ok(); audio!.onerror = () => no(new Error('پخش این صدا ممکن نشد')) }) }
      goOn = on; playUntil = s.to_ms - p.from_ms + 120; const at = Math.max(0, (s.from_ms - p.from_ms - 120) / 1000); if (Math.abs(audio.currentTime - at) > 0.4 || !on || audio.paused) audio.currentTime = at
      set({ playing: segment }); await audio.play()
    }),
    quiet: () => { audio?.pause(); if (get().playing) set({ playing: null }) },

    savePrint: (consent, onLevel) => act(async () => {
      let stream: MediaStream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } }) } catch (e) { throw micError(e) }
      const rec = new MediaRecorder(stream), parts: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
      try { const ended = new Promise<void>((ok) => { rec.onstop = () => ok() }); rec.start(); for (let i = 20; i > 0; i--) { onLevel(i); await new Promise((ok) => setTimeout(ok, 1000)) } onLevel(0); rec.stop(); await ended } finally { stream.getTracks().forEach((t) => t.stop()) }
      const d = await compute(await samplesOf(new Blob(parts, { type: rec.mimeType })), false), best = [...(d.pieces?.voices ?? [])].sort((a, b) => b.seconds - a.seconds)[0]
      if (!best || best.seconds < 8) throw new Error('گفتار کافی شنیده نشد؛ در جای آرام و پیوسته حرف بزنید.')
      if ((d.pieces?.voices ?? []).filter((v) => v.seconds > 3).length > 1) throw new Error('بیش از یک صدا شنیده شد؛ فقط خودتان حرف بزنید.')
      bad((await supabase.rpc('ofc_vc_print', { p_vector: best.vector, p_seconds: best.seconds, p_consent: consent })).error); set({ print: new Date().toISOString() })
    }),
    dropPrint: () => act(async () => { bad((await supabase.rpc('ofc_vc_print', { p_vector: null, p_seconds: null, p_consent: null })).error); set({ print: null }) }),
  }
})
let goOn = false
/** voices of the meeting so alike that they may be one person */
export const sameVoice = (speakers: VSpeaker[], voices: Voice[]) => twins(speakers.map((s) => ({ id: s.id, voices: voices.filter((v) => v.speaker === s.id) })).filter((x) => centre(x.voices)))
/** a recording is running, or its sound is still on its way */
export const voiceBusy = () => { const s = useVoice.getState(); return !!s.live || s.queue > 0 || s.reading !== null }
