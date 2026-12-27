// حضور و غیاب دستگاه نظارت — whose face is at the phone.
//
// The phone only guides the person and sends a few small pictures; finding the face, the movement asked for and the
// comparison are done here. Everything runs on our own server; no picture goes to an outside service.
//   { action: 'start', personId }                                   → { checkId, moves }   two movements, chosen at random
//   { action: 'check', personId, checkId, frames: [front, m1, m2] } → { result, tries }
//   { action: 'enroll', personId, consent, frames: {front,right,left,near} } → { status }
//   { action: 'photos', faceId | checkId }                          → signed links, for the head and the project manager
//   { action: 'engine' }                                            → { missing: [file…] }
//   POST ?engine=<file> with the file itself                        → keeps an engine file; only the exact known file is taken
// The engine files (public/face of the app) are read from the private bucket; the first caller's browser puts them there.

import { createClient } from 'npm:@supabase/supabase-js@2'
import jpeg from 'npm:jpeg-js@0.4.4'
import * as ort from './ort.mjs'
import { brightness, cosine, describe, type Face, findFaces, type Img, isFront, type Move, moved, MOVES, openSession, verdict } from './faceCore.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const fail = (code: string, s = 400) => json({ error: code }, s)
const BUCKET = 'sv-faces', KEEP_DAYS = 60
const ENGINE: Record<string, string> = {
  'ort.wasm': 'f533b5f21790563d7556c611c3835ac65848ee326da2689aac54ed7d9cc8c6a4',
  'detect.onnx': 'ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0',
  'match.onnx': '19c3b1a0d1fade3f1b1ef526c1330d7a22887c601e136d4b853ea89ab7afc6dc',
}
/** the name carries the content: after an update the old file is simply not found */
const at = (f: string) => `${ENGINE[f].slice(0, 12)}-${f}`
const sha = async (b: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('')

// deno-lint-ignore no-explicit-any
type Any = any
let engine: Promise<{ finder: Any; matcher: Any }> | null = null
class Missing extends Error { constructor(public files: string[]) { super('engine_missing') } }
function open(db: Any) {
  engine ??= (async () => {
    const got = await Promise.all(Object.entries(ENGINE).map(async ([f, h]) => {
      const { data } = await db.storage.from(BUCKET).download(`engine/${at(f)}`)
      const b = data ? await data.arrayBuffer() as ArrayBuffer : null
      return b && await sha(b) === h ? b : null
    }))
    const missing = Object.keys(ENGINE).filter((_, i) => !got[i])
    if (missing.length) throw new Missing(missing)
    const finder = await openSession(ort, got[0]!, new Uint8Array(got[1]!)), matcher = await openSession(ort, null, new Uint8Array(got[2]!))
    return { finder, matcher }
  })().catch((e) => { engine = null; throw e })
  return engine
}

/** a picture from the phone: a small JPEG as base64 */
function picture(s: unknown): { bytes: Uint8Array; img: Img } | null {
  try {
    const t = String(s ?? '').replace(/^data:image\/jpeg;base64,/, '')
    if (t.length < 2000 || t.length > 900_000) return null
    const b = atob(t), bytes = new Uint8Array(b.length)
    for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i)
    const img = jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 2, maxMemoryUsageInMB: 64 }) as Img
    return Math.min(img.width, img.height) < 200 ? null : { bytes, img }
  } catch { return null }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail('method', 405)
  const env = Deno.env.toObject(), url = env.SUPABASE_URL!
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return fail('service_role_not_available', 500)
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  const userClient = createClient(url, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${jwt}` } } })
  const { data: u } = await userClient.auth.getUser()
  const user = u?.user
  if (!user) return fail('unauthorized', 401)
  if ((await userClient.rpc('sec_session_ok')).data !== true) return fail('unauthorized', 403)
  const db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY)

  const put = new URL(req.url).searchParams.get('engine')
  if (put) {
    if (!ENGINE[put]) return fail('unknown_file')
    if (Number(req.headers.get('content-length') ?? 0) > 16_000_000) return fail('too_large', 413)
    const b = await req.arrayBuffer()
    if (await sha(b) !== ENGINE[put]) return fail('wrong_file')
    const { error } = await db.storage.from(BUCKET).upload(`engine/${at(put)}`, b, { upsert: true, contentType: 'application/octet-stream' })
    return error ? fail('save_failed', 500) : json({ ok: true })
  }

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return fail('bad_json') }
  const action = String(body.action ?? '')

  if (action === 'engine') {
    const { data } = await db.storage.from(BUCKET).list('engine')
    const have = new Set((data ?? []).map((x: { name: string }) => x.name))
    return json({ missing: Object.keys(ENGINE).filter((f) => !have.has(at(f))) })
  }

  if (action === 'photos') {
    const faceId = String(body.faceId ?? ''), checkId = String(body.checkId ?? '')
    // read as the caller: who may see this row is decided by the database
    const { data: chk } = checkId ? await userClient.from('sv_face_checks').select('photo, face_id, master_project_id').eq('id', checkId).maybeSingle() : { data: null }
    const id = faceId || chk?.face_id
    const { data: face } = id ? await userClient.from('sv_faces').select('photos, master_project_id').eq('id', id).maybeSingle() : { data: null }
    const project = chk?.master_project_id ?? face?.master_project_id
    if (!project || (await userClient.rpc('sv_face_viewer', { p_project: project })).data !== true) return fail('not_allowed', 403)
    const link = async (p?: string) => p ? (await db.storage.from(BUCKET).createSignedUrl(p, 600)).data?.signedUrl ?? null : null
    const ph = (face?.photos ?? {}) as Record<string, string>
    const [taken, front, right, left, near] = await Promise.all([chk?.photo, ph.front, ph.right, ph.left, ph.near].map(link))
    return json({ taken, front, right, left, near })
  }

  const { data: person } = await db.from('sv_people').select('id, master_project_id, user_id, active').eq('id', String(body.personId ?? '')).maybeSingle()
  if (!person || person.user_id !== user.id || !person.active) return fail('not_linked', 403)

  if (action === 'start') {
    // a phone that keeps asking is slowed down
    const { count } = await db.from('sv_face_checks').select('id', { count: 'exact', head: true }).eq('person_id', person.id).gt('created_at', new Date(Date.now() - 10 * 60_000).toISOString())
    if ((count ?? 0) >= 20) return fail('too_many', 429)
    const rnd = crypto.getRandomValues(new Uint8Array(2)), left = [...MOVES], moves = [left.splice(rnd[0] % 3, 1)[0], left[rnd[1] % 2]]
    const { data, error } = await db.from('sv_face_checks').insert({ master_project_id: person.master_project_id, person_id: person.id, user_id: user.id, moves }).select('id').single()
    return error ? fail('save_failed', 500) : json({ checkId: data.id, moves })
  }

  /** the largest face of a picture; a second face of a good size is refused */
  const look = async (e: { finder: Any }, p: { img: Img }): Promise<Face | 'no_face' | 'two_faces'> => {
    const f = await findFaces(ort, e.finder, p.img)
    if (!f[0] || f[0].w < 60) return 'no_face'
    return f[1] && f[1].w > f[0].w * 0.6 ? 'two_faces' : f[0]
  }
  /** pictures past their time, and those of closed recordings, are removed little by little */
  const sweep = async () => {
    const { data: old } = await db.from('sv_face_checks').select('id, photo').eq('master_project_id', person.master_project_id).neq('photo', '').lt('created_at', new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString()).limit(40)
    if (old?.length) { const { error } = await db.storage.from(BUCKET).remove(old.map((x: { photo: string }) => x.photo)); if (!error) await db.from('sv_face_checks').update({ photo: '' }).in('id', old.map((x: { id: string }) => x.id)) }
    const { data: gone } = await db.from('sv_people').select('id').eq('master_project_id', person.master_project_id).eq('active', false)
    if (gone?.length) await db.from('sv_faces').update({ status: 'revoked', decided_at: new Date().toISOString(), decide_note: 'پایان همکاری' }).in('person_id', gone.map((x: { id: string }) => x.id)).neq('status', 'revoked')
    const { data: closed } = await db.from('sv_faces').select('id, photos').eq('master_project_id', person.master_project_id).eq('status', 'revoked').neq('photos', '{}').lt('decided_at', new Date(Date.now() - 86400_000).toISOString()).limit(10)
    for (const f of closed ?? []) { await db.from('sv_face_templates').delete().eq('face_id', f.id); const { error } = await db.storage.from(BUCKET).remove(Object.values(f.photos as Record<string, string>)); if (!error) await db.from('sv_faces').update({ photos: {} }).eq('id', f.id) }
  }

  if (action === 'enroll') {
    if (body.consent !== true) return fail('no_consent')
    const fr = (body.frames ?? {}) as Record<string, unknown>, keys = ['front', 'right', 'left', 'near'] as const
    const pics = keys.map((k) => picture(fr[k]))
    if (pics.some((p) => !p)) return fail('bad_picture')
    try {
      const e = await open(db), faces: Face[] = []
      for (const p of pics) { const f = await look(e, p!); if (typeof f === 'string') return fail(f); faces.push(f) }
      const light = brightness(pics[0]!.img, faces[0])
      if (light < 45) return fail('dark')
      if (!isFront(faces[0])) return fail('not_front')
      for (let i = 1; i < 4; i++) if (!moved(faces[0], faces[i], keys[i] as Move, 0.04)) return fail('not_live')
      const vectors: number[][] = []
      for (let i = 0; i < 4; i++) vectors.push(await describe(ort, e.matcher, pics[i]!.img, faces[i]))
      if (vectors.slice(1).some((v) => cosine(v, vectors[0]) < 0.3)) return fail('not_same')
      // the same face already recorded for another account: the head is told, nothing is decided here
      const { data: others } = await db.from('sv_faces').select('id, user_id, person_id, sv_face_templates(vectors), sv_people(full_name)').in('status', ['active', 'pending']).neq('user_id', user.id).eq('master_project_id', person.master_project_id)
      const twin = (others ?? []).find((o: Any) => { const t = Array.isArray(o.sv_face_templates) ? o.sv_face_templates[0] : o.sv_face_templates; return t?.vectors?.[0] && cosine(t.vectors[0], vectors[0]) >= 0.5 }) as Any
      const id = crypto.randomUUID(), photos: Record<string, string> = {}
      for (let i = 0; i < 4; i++) {
        const path = `${person.master_project_id}/${person.id}/${id}-${keys[i]}.jpg`
        const { error } = await db.storage.from(BUCKET).upload(path, pics[i]!.bytes, { contentType: 'image/jpeg' })
        if (error) return fail('save_failed', 500)
        photos[keys[i]] = path
      }
      const { data: before } = await db.from('sv_faces').update({ status: 'revoked', decided_at: new Date().toISOString(), decide_note: 'جایگزین با ثبت تازهٔ خود فرد' }).eq('person_id', person.id).eq('status', 'pending').select('id')
      if (before?.length) await db.from('sv_face_templates').delete().in('face_id', before.map((x: { id: string }) => x.id))
      const { error } = await db.from('sv_faces').insert({ id, master_project_id: person.master_project_id, person_id: person.id, user_id: user.id, photos, consent_text: String(body.consentText ?? '').slice(0, 1200), warning: twin ? `این چهره با چهرهٔ ثبت‌شدهٔ «${twin.sv_people?.full_name ?? 'فرد دیگری'}» یکی به نظر می‌رسد` : '' })
      if (error) return fail('save_failed', 500)
      const { error: e2 } = await db.from('sv_face_templates').insert({ face_id: id, vectors })
      if (e2) { await db.from('sv_faces').delete().eq('id', id); return fail('save_failed', 500) }
      return json({ status: 'pending' })
    } catch (x) {
      if (x instanceof Missing) return json({ error: 'engine_missing', missing: x.files }, 503)
      console.error('enroll', x)
      return fail('engine_failed', 500)
    }
  }

  if (action === 'check') {
    const { data: chk } = await db.from('sv_face_checks').select('id, moves, checked_at, created_at').eq('id', String(body.checkId ?? '')).eq('person_id', person.id).eq('user_id', user.id).maybeSingle()
    if (!chk || chk.checked_at || new Date(chk.created_at).getTime() < Date.now() - 5 * 60_000) return fail('expired')
    const list = Array.isArray(body.frames) ? body.frames : [], pics = list.slice(0, 3).map(picture)
    if (pics.length !== 3 || pics.some((p) => !p)) return fail('bad_picture')
    const { data: known } = await db.from('sv_faces').select('id, status, sv_face_templates(vectors)').eq('person_id', person.id).in('status', ['active', 'pending'])
    const face = (known ?? []).find((f: Any) => f.status === 'active') ?? (known ?? [])[0] as Any
    const t = Array.isArray(face?.sv_face_templates) ? face.sv_face_templates[0] : face?.sv_face_templates
    let result = 'unchecked', score: number | null = null, detail = ''
    try {
      const e = await open(db), faces: Face[] = []
      for (const p of pics) { const f = await look(e, p!); if (typeof f === 'string') return fail(f); faces.push(f) }
      if (!isFront(faces[0])) return fail('not_front')
      if (!t?.vectors?.length) return fail('no_face_recorded')
      const v = await describe(ort, e.matcher, pics[0]!.img, faces[0])
      // the front picture is compared with every recorded one; the last movement must be the same person too
      score = Math.max(...(t.vectors as number[][]).map((x) => cosine(x, v)))
      const alive = (chk.moves as Move[]).every((m, i) => moved(faces[0], faces[i + 1], m, 0.04))
      const last = alive ? cosine(await describe(ort, e.matcher, pics[2]!.img, faces[2]), v) : 0
      result = !alive ? 'not_live' : last < 0.25 ? 'mismatch' : verdict(score)
      detail = !alive ? 'حرکت خواسته‌شده دیده نشد' : last < 0.25 ? 'چهره در میان کار عوض شد' : face.status === 'pending' ? 'با چهرهٔ هنوز تأییدنشده' : ''
    } catch (x) {
      if (x instanceof Missing) return json({ error: 'engine_missing', missing: x.files }, 503)
      // the comparison is out of order: the check-in goes on, marked, and the picture is there for the head
      console.error('check', x)
      result = 'unchecked'; score = null; detail = String((x as Error)?.message ?? x).slice(0, 200)
    }
    const photo = `${person.master_project_id}/${person.id}/c-${chk.id}.jpg`
    const { error: up } = await db.storage.from(BUCKET).upload(photo, pics[0]!.bytes, { contentType: 'image/jpeg', upsert: true })
    const { error } = await db.from('sv_face_checks').update({ result, score: score == null ? null : Math.max(-1, Math.min(1, score)).toFixed(4), detail, face_id: face?.id ?? null, photo: up ? '' : photo, checked_at: new Date().toISOString() }).eq('id', chk.id).is('checked_at', null)
    if (error) return fail('save_failed', 500)
    await sweep().catch((x) => console.error('sweep', x))
    const { count } = await db.from('sv_face_checks').select('id', { count: 'exact', head: true }).eq('person_id', person.id).in('result', ['mismatch', 'not_live']).gt('created_at', new Date(Date.now() - 15 * 60_000).toISOString())
    return json({ result, tries: count ?? 0 })
  }
  return fail('unknown_action')
})
