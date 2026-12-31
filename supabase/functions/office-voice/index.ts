// «دستیار جلسه» of the minutes centre (supabase/office/020_voice.sql).
//   { task: 'ping' }                 → { available, voice, engine, host }   what is connected, so the app can say where the sound goes
//   { task: 'write', minutes }       → { done, failed, left, stop? }        writes waiting turns down, a few at a time, for up to 50 seconds
//   { task: 'analyse', minutes }     → { run }                              the analysis goes on by itself; the app reads its row
//   { task: 'tick' }  (x-cron-secret)                                       every minute from the server: goes on with waiting turns when no page is open,
//                                                                           and removes files whose recording is gone or past its time
// The turns were cut on the device by voice (who spoke when), so any engine will do: it only turns a short sound into words.
// Nothing of the talk, no name and no key is written to the log. A recording marked «inside» never comes here for an engine.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { type Ai, aiFor, ears, first, limitOf, LIMITS, loose } from './ai.ts'
import { base64, cutMp3, open } from './cut.ts'
import { ask, byRules, join, type Line, type Meeting, missed, near, pieces, RULES, settle, TALK_RULES } from './mind.ts'
import { flow, type Room } from './flow.ts'
import { meter } from './usage.ts'

meter('office-voice')
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const env = (n: string) => Deno.env.get(n), BUCKET = 'office-audio', AT_ONCE = 10, TRIES = 3
// deno-lint-ignore no-explicit-any
type Any = any
const service = () => createClient(env('SUPABASE_URL')!, env('SUPABASE_SERVICE_ROLE_KEY')!)

interface Turn { id: string; minutes_id: string; record_id: string; part_id: string; from_ms: number; to_ms: number; part_from: number; path: string; mime: string; key: string; asked_by: string | null; tries: number }
const hint = (terms: string) => 'Transcribe this audio recording exactly as spoken. The language is Persian (Farsi). It is one turn of an official meeting. Write it in Persian script with natural punctuation, a spoken number as one number in digits; ' +
  'do not translate, summarise, answer or add anything. If there is no intelligible speech, return an empty string. Return ONLY the transcript text.' + (terms ? `\nOnly to spell names and terms rightly; never write them unless they are said:\n<context>${terms}</context>` : '')

/** the words an engine should know: the people of the meeting, its topics, its projects and the company's terms */
async function vocabulary(db: Any, minutes: string): Promise<string> {
  const [p, t, m, w] = await Promise.all([db.from('ofc_minutes_people').select('name, position, org').eq('minutes_id', minutes).limit(40), db.from('ofc_minutes_topics').select('title').eq('minutes_id', minutes).order('sort').limit(15), db.from('ofc_minutes_projects').select('im_projects(name)').eq('minutes_id', minutes).limit(6), db.from('cor_terms').select('term').limit(60)])
  const uniq = (x: (string | null | undefined)[]) => [...new Set(x.map((v) => v?.trim()).filter((v): v is string => !!v))]
  // a speech engine takes only a short hint, its beginning and its end (`brief` of ai.ts): the names first, the topics last, the rest between
  return [`نام‌ها: ${uniq((p.data ?? []).map((x: Any) => x.name)).join('، ')}`, `شرکت‌ها: ${uniq((p.data ?? []).map((x: Any) => x.org)).join('، ')}`, `واژه‌ها: ${uniq((w.data ?? []).map((x: Any) => x.term)).slice(0, 30).join('، ')}`, `پروژه‌ها: ${uniq((m.data ?? []).map((x: Any) => x.im_projects?.name)).join('، ')}`, `موضوع‌ها: ${uniq((t.data ?? []).map((x: Any) => x.title)).join('، ')}`].filter((x) => !/: $/.test(x)).join('\n').replace(/[<>]/g, ' ').slice(-900)
}
/** what a step took, for «زمان‌ها» of the page and deploy/server/voice-times.sh; a count that cannot be kept never stops the work */
const timed = (db: Any, minutes: string, step: string, began: number, n: number, note: Record<string, unknown>) => db.from('ofc_vc_times').insert({ minutes_id: minutes, step, at: new Date(began).toISOString(), ms: Date.now() - began, n, note }).then(() => undefined, () => undefined)

/** `most` turns are on their way at once, see flow.ts */
async function write(db: Any, minutes: string | null, until: number, most = AT_ONCE) {
  const words = new Map<string, Promise<string>>(), ways = new Map<string, Promise<Ai>>(), sound = new Map<string, Promise<Uint8Array>>(); let done = 0, failed = 0, stop = '', busy = 0
  const began = Date.now(), took: number[] = []
  const file = (t: Turn) => { if (!sound.has(t.path)) { if (sound.size > 5) sound.delete([...sound.keys()][0]); sound.set(t.path, (async () => { const { data, error } = await db.storage.from(BUCKET).download(t.path); if (error || !data) throw new Error('sound_missing'); return await open(new Uint8Array(await data.arrayBuffer()), t.key) })()) } return sound.get(t.path)! }
  const one = async (t: Turn, room: Room) => {
      const back = (state: string, why: string) => db.from('ofc_vc_segments').update({ state, error: why, taken_at: null, ...(stop ? { tries: Math.max(0, t.tries - 1) } : {}) }).eq('id', t.id)
      if (stop) { await back('wait', ''); return }
      try {
        const by = t.asked_by ?? ''; if (!ways.has(by)) ways.set(by, aiFor('minutes', t.asked_by, true)); const ai = await ways.get(by)!, e = ai.state === 'own' ? ears(env) : null; if (!e) { stop = 'no_engine'; await back('wait', ''); return }
        if (!words.has(t.minutes_id)) words.set(t.minutes_id, vocabulary(db, t.minutes_id).catch(() => ''))
        const from = Date.now(), whole = await file(t), piece = t.mime === 'audio/mpeg' ? cutMp3(whole, t.from_ms - t.part_from - 150, t.to_ms - t.part_from + 150) : whole
        const text = (await ai.hear(e, hint(await words.get(t.minutes_id)!), base64(piece), t.mime === 'audio/mpeg' ? 'audio/mp3' : t.mime, 'fa')).replace(/^[-–—.\s"«»]+$/, '').trim().slice(0, 12000)
        await db.from('ofc_vc_segments').update({ raw: text || null, text, state: text ? 'done' : 'empty', engine: e.model, error: '', taken_at: null }).eq('id', t.id); done++; took.push(Date.now() - from); room.good()
      } catch (x) {
        const limit = limitOf(x); if (limit) { stop = limit; await back('wait', ''); return }
        // the service asks for fewer at a time: the turn waits, and it is no failed try of its own
        if (x instanceof Error && /provider (429|503)/.test(x.message) && busy < 30) { busy++; room.slower(); await db.from('ofc_vc_segments').update({ state: 'wait', error: 'busy', taken_at: null, tries: Math.max(0, t.tries - 1) }).eq('id', t.id); await new Promise((ok) => setTimeout(ok, 1500)); return }
        const why = x instanceof Error ? x.message.slice(0, 80) : 'error', last = t.tries >= TRIES || why === 'sound_missing' || why === 'not_mp3'
        await back(last ? 'failed' : 'wait', why); if (last) failed++
      }
    }
  await flow<Turn>(most, () => Date.now() < until && !stop, async (free) => { const { data, error } = await db.rpc('ofc_vc_take', { p_n: free, p_minutes: minutes }); if (error) throw new Error('take_failed'); return (data ?? []) as Turn[] }, one)
  if (minutes && took.length) { took.sort((a, b) => a - b); await timed(db, minutes, 'write', began, took.length, { mid: took[took.length >> 1], max: took.at(-1), busy, failed }) }
  return { done, failed, stop }
}

async function analyse(db: Any, minutes: string, run: string, person: string) {
  const [mn, tp, pp, sp, sg, tm] = await Promise.all([db.from('ofc_minutes').select('title, held_on').eq('id', minutes).single(), db.from('ofc_minutes_topics').select('id, title').eq('minutes_id', minutes).order('sort'), db.from('ofc_minutes_people').select('id, user_id, name, position, org, role').eq('minutes_id', minutes).order('sort'),
    db.from('ofc_vc_speakers').select('id, n, person_id, name').eq('minutes_id', minutes), db.from('ofc_vc_segments').select('id, ord, speaker_id, text').eq('minutes_id', minutes).eq('state', 'done').neq('text', '').order('ord').limit(6000), db.from('cor_terms').select('term').limit(80)])
  const people = (pp.data ?? []).map((p: Any) => ({ id: p.id, user: p.user_id, name: p.name, position: p.position ?? '', org: p.org ?? '', role: p.role })), m: Meeting = { title: mn.data.title, day: mn.data.held_on, topics: tp.data ?? [], people, terms: (tm.data ?? []).map((x: Any) => x.term) }
  const lines: Line[] = (sg.data ?? []).map((s: Any) => { const k = (sp.data ?? []).find((x: Any) => x.id === s.speaker_id), i = k?.person_id ? people.findIndex((p: Any) => p.id === k.person_id) : -1; return { id: s.id, at: Math.round(Number(s.ord) / 1000), who: i >= 0 ? people[i].name : k ? k.name || `گویندهٔ ${k.n}` : 'نامشخص', person: i, text: s.text } })
  const save = async (r: { items: ReturnType<typeof join>['items']; talk: ReturnType<typeof join>['talk'] }, model: string, note = '') => {
    const { data: old } = await db.from('ofc_vc_items').select('id, state, title, kind, segments').eq('minutes_id', minutes)
    const judged = (old ?? []).filter((x: Any) => x.state !== 'new'), fresh = r.items.filter((x) => !judged.some((y: Any) => y.title === x.title || (near(y.title, x.title) >= 0.7 && x.lines.some((i) => (y.segments ?? []).includes(lines[i].id)))))
    if (fresh.length) { const { error } = await db.from('ofc_vc_items').insert(fresh.map((x) => { const p = x.person >= 0 ? people[x.person] : null, a = x.approver >= 0 ? people[x.approver] : null; return { minutes_id: minutes, run_id: run, kind: x.kind, title: x.title, body: x.body, quote: x.quote, segments: x.lines.map((i) => lines[i].id), at_ms: lines[x.lines[0]].at * 1000, topic_id: x.topic >= 0 ? m.topics[x.topic].id : null, topic_title: x.newTopic, topic_sure: x.topicSure, person_id: p?.id ?? null, owner_id: p?.user ?? null, owner_name: p?.name ?? x.ownerText, approver_person: a?.id ?? null, approver_id: a?.user ?? null, approver_name: a?.name ?? x.approverText, start_date: x.start, due_date: x.due, due_quote: x.dueText, trust: x.trust, why: x.why.join(' · ') } })); if (error) throw new Error('save_failed') }
    // proposals of an earlier analysis that nobody has judged give way to these; judged ones stay
    const stale = (old ?? []).filter((x: Any) => x.state === 'new').map((x: Any) => x.id); if (stale.length) await db.from('ofc_vc_items').delete().in('id', stale)
    await db.from('ofc_vc_runs').update({ state: 'done', model, error: note, turns: lines.length, talk: r.talk.map((t) => ({ topic_id: t.topic >= 0 ? m.topics[t.topic].id : null, title: t.topic >= 0 ? m.topics[t.topic].title : t.newTopic, text: t.text, segments: t.lines.map((i) => lines[i].id) })) }).eq('id', run)
  }
  const began = Date.now()
  try {
    if (!lines.length) throw new Error('no_talk')
    // a talk that may not leave the house is judged by the built-in rules
    const inside = ((await db.from('ofc_vc_records').select('id').eq('minutes_id', minutes).eq('inside', true).limit(1)).data ?? []).length > 0, ai = inside ? null : await aiFor('minutes', person)
    if (!ai || ai.state !== 'own') return await save(byRules(m, lines), '', inside ? 'inside' : 'no_engine')
    const cut = pieces(lines), got: ReturnType<typeof settle>[] = [], models = new Set<string>(); let bad = 0, limit = ''
    // the items and the account of the talk are asked at the same time, each by itself: shorter answers come sooner and each question gets the whole attention.
    // A request that hangs is not waited for: after `LATE` a second one goes beside it, and the first good answer counts
    const LATE = 25_000, put = async (rules: string, c: [number, number]) => {
      const one = async () => { const from = Date.now(), a = await ai.text('strong', rules, ask(m, lines, c), { json: true, temperature: 0.1, ms: 80_000 }); void timed(db, minutes, 'ask', from, 1, { model: a.model, what: rules === RULES ? 'items' : 'talk', chars: a.text.length }); return { model: a.model, raw: loose(a.text) } }
      const a = await first([one, one], LATE); models.add(a.model); return a.raw
    }
    const jobs = cut.flatMap((c) => [[RULES, c, 'items'], [TALK_RULES, c, 'talk']] as [string, [number, number], 'items' | 'talk'][]); let named = 0
    await Promise.all(Array.from({ length: 8 }, async () => { for (let j = jobs.shift(); j && !limit; j = jobs.shift()) try { const raw = await put(j[0], j[1]); got.push(settle({ [j[2]]: raw[j[2]] }, m, lines)); if (j[2] === 'items') named++ } catch (e) { limit = Object.keys(LIMITS).find((k) => limitOf(e) === k || (e instanceof Error && e.message.includes(k))) ?? limit; bad++ } }))
    if (!named) got.push(byRules(m, lines))
    if (!models.size) return await save(byRules(m, lines), '', limit || 'no_answer')
    const all = join(got); all.items = [...all.items, ...missed(m, lines, all.items)].sort((a, b) => a.lines[0] - b.lines[0])
    await save(all, [...models].join(' · '), bad ? 'part' : ''); await timed(db, minutes, 'analyse', began, lines.length, { pieces: cut.length, bad })
  } catch (e) { await db.from('ofc_vc_runs').update({ state: 'failed', error: e instanceof Error ? e.message.slice(0, 80) : 'error', turns: lines.length }).eq('id', run) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const body = (await req.json().catch(() => ({}))) as { task?: string; minutes?: string }, db = service(), cron = env('IM_CRON_SECRET')
    if (body.task === 'tick') {
      if (!cron || req.headers.get('x-cron-secret') !== cron) return json({ error: 'unauthorized' }, 401)
      const w = await write(db, null, Date.now() + 35_000, 4); await db.rpc('ofc_vc_sweep')
      const { data: gone } = await db.from('ofc_vc_trash').select('path').limit(100)
      if (gone?.length) { const paths = gone.map((x: Any) => x.path), { error } = await db.storage.from(BUCKET).remove(paths); if (!error) await db.from('ofc_vc_trash').delete().in('path', paths) }
      return json({ ...w, removed: gone?.length ?? 0 })
    }
    const auth = req.headers.get('Authorization'); if (!auth) return json({ error: 'unauthorized' }, 401)
    const me = createClient(env('SUPABASE_URL')!, env('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } }), { data: u } = await me.auth.getUser(); if (!u?.user) return json({ error: 'unauthorized' }, 401)
    if ((await me.rpc('sec_session_ok')).data !== true) return json({ error: 'second_step_required' }, 403)
    if (body.task === 'ping') { const ai = await aiFor('minutes', u.user.id), own = ai.state === 'own', e = own ? ears(env) : null; return json({ available: own, voice: !!e, engine: e?.model ?? '', host: e ? new URL(e.base).host : '' }) }
    const minutes = String(body.minutes ?? ''); if (!/^[0-9a-f-]{36}$/i.test(minutes)) return json({ error: 'bad_request' }, 400)
    if (((await me.rpc('ofc_vc_mine', { p_edit: true })).data as string[] | null)?.includes(minutes) !== true) return json({ error: 'not_allowed' }, 403)
    if (body.task === 'write') {
      const w = await write(db, minutes, Date.now() + 50_000), { count } = await db.from('ofc_vc_segments').select('id', { count: 'exact', head: true }).eq('minutes_id', minutes).in('state', ['wait', 'work'])
      return json({ done: w.done, failed: w.failed, left: count ?? 0, ...(w.stop ? { stop: LIMITS[w.stop] ?? w.stop } : {}) })
    }
    if (body.task === 'analyse') {
      const { data: busy } = await db.from('ofc_vc_runs').select('id').eq('minutes_id', minutes).eq('state', 'work').gt('at', new Date(Date.now() - 8 * 60_000).toISOString()).limit(1); if (busy?.length) return json({ run: busy[0].id })
      const { data: run, error } = await db.from('ofc_vc_runs').insert({ minutes_id: minutes, by_user: u.user.id }).select('id').single(); if (error) return json({ error: 'save_failed' }, 500)
      const work = analyse(db, minutes, run.id, u.user.id), rt = (globalThis as Any).EdgeRuntime
      if (rt?.waitUntil) rt.waitUntil(work); else await work
      return json({ run: run.id })
    }
    return json({ error: 'unknown_task' }, 400)
  } catch (e) { console.error('office-voice', e instanceof Error ? e.message.slice(0, 60) : 'error'); return json({ error: 'failed' }, 500) }
})
