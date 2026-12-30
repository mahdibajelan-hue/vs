/** The browser's recogniser kept alive for a long talk. It ends a session by itself after a pause, a minute or a hiccup of the network, and what it
 * had heard but not yet settled («interim») was lost with it. Here the unsettled words are kept, and a new session goes on until the person stops. */
export interface SpeechRec {
  lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; abort?: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null
}
export interface DictationOptions {
  make: () => SpeechRec; continuous: boolean; onText: (settled: string, part: string) => void
  /** it is over: `why` empty when the person stopped it; else the recogniser's word for what went wrong; `heard`: whether any word came */ onEnd: (why: string, heard: boolean) => void
  now?: () => number; later?: (f: () => void, ms: number) => unknown; clear?: (t: unknown) => void; maxMs?: number
}
/** words that wait this long unsettled are settled by closing the session; a session that says nothing this long is renewed */
const STILL = 5000, SILENT = 20000, TRIES = 5
const FATAL = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'])

export function dictation(o: DictationOptions): { stop: () => void } {
  const now = o.now ?? Date.now, later = o.later ?? ((f, ms) => setTimeout(f, ms)), clear = o.clear ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>)), began = now()
  let want = true, over = false, heard = false, part = '', bad = 0, why = '', moved = now(), rec: SpeechRec | null = null, tick: unknown = null
  const finish = (reason: string) => { if (over) return; over = true; want = false; clear(tick); settle(); o.onEnd(reason, heard) }
  /** what was heard and never settled is written as it stands */
  const settle = () => { const t = part; part = ''; if (t.trim()) o.onText(t, '') }
  const open = () => {
    if (over) return
    const r = o.make(); let shut = false; rec = r; why = ''
    r.lang = 'fa-IR'; r.continuous = o.continuous; r.interimResults = true
    r.onresult = (e) => {
      if (shut) return
      let done = '', rest = ''
      for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) done += (done && !/\s$/.test(done) && !/^\s/.test(x[0].transcript) ? ' ' : '') + x[0].transcript; else rest += x[0].transcript }
      if (!done && !rest) return
      if (rest !== part || done) moved = now()
      heard = true; bad = 0; part = rest; o.onText(done, rest)
    }
    r.onerror = (e) => { why = e.error }
    r.onend = () => {
      if (shut) return; shut = true
      if (over) return
      settle()
      if (!want) return finish('')
      if (FATAL.has(why)) return finish(why)
      if (now() - began > (o.maxMs ?? 30 * 60_000)) return finish('')
      // a pause is no fault once something has been heard; a fault several times in a row is
      if (why && !(why === 'no-speech' && heard)) bad++
      if (!heard && now() - began > 15_000) return finish(why || 'no-speech')
      // a line that is closed from the first moment does not open by asking five times
      if (bad >= (heard || why !== 'network' ? TRIES : 2)) return finish(why)
      moved = now(); later(open, why === 'network' ? 600 * bad : 120)
    }
    try { r.start() } catch { shut = true; if (++bad >= TRIES) return finish('start'); later(open, 300) }
  }
  const watch = () => {
    if (over) return
    const still = now() - moved
    if (want && rec && ((part && still > STILL) || (!part && still > SILENT))) { moved = now(); try { rec.stop() } catch { /* it has ended already */ } }
    tick = later(watch, 1000)
  }
  open(); if (!over) tick = later(watch, 1000)
  return { stop: () => { if (over || !want) return; want = false; try { rec?.stop() } catch { /* ended */ } later(() => finish(''), 1500) } }
}
