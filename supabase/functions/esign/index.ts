// «مرکز اعتبار اسناد» — the server's part (supabase/esign/001 holds the rules and the records).
// Actions (POST JSON, signed-in user):
//   evidence {documentId}          the evidence package of a document the caller may see: the document, every version
//                                  with its content and SHA-256, the signers and signatures, the document's events with
//                                  their chain hashes, the whole chain's check and head — sealed with the system's
//                                  Ed25519 key when ESIGN_SEAL_KEY is set (seal.ts)
//   register_minutes_pdf {minutesId}  after the final PDF of minutes is stored: reads the stored bytes, hashes them and
//                                  binds the hash to the signed version (once; later calls change nothing)
//   sealed_pdf {documentId}        the final PDF of a signed strict document (payment statement, change request): written,
//                                  marked and sealed here from the frozen content, once; returns its path in «esg-pdf»
//   copy {documentId, name, org, contact, purpose, userId}  a numbered copy for one person (its number is in the hidden layers)
//   dossier {documentId}           «پروندهٔ اختلاف»: a ZIP with the sealed papers, the evidence, the keys and a guide for an expert
//   lab {code, version, record}    the references of the hidden layers, for the laboratory (system administrator only)
//   tick                           seals the signatures that have no seal of their own yet
//   report {code, check, file}     the official report of a check, for whatever the asker may see (also signed out)
//   bd_hash {freezeId}             the SHA-256 of the files of a base design freeze being prepared, read from the storage here, a
//                                  part of them at each call (answers how many are left)
//   stamp {projectId, docs, place, styles}  the AFD / AFC stamp of the approving side on approved PDFs, and the operator's stamp, in
//                                  the design chosen for each document (stampArt.ts); its QR code leads to ex_stamp_look
//   bd_verify {freezeId, from}     reads the files of a certificate again and compares them with what was signed
//   seal_key                       the public key of the seal (also kept in esg_settings for the verification page)
//   pk_register_options / pk_register_verify {response, label}
//                                  the person's own device key (fingerprint / Face ID / screen lock, WebAuthn): stored
//                                  «pending»; the administrative affairs of the project activate it in person
//                                  (esg_verify_identity), which binds the key to the person they have seen
//                                  only a key kept in a phone or tablet is accepted (phone.ts); from a computer the browser
//                                  shows a QR code and the phone answers over Bluetooth (WebAuthn hybrid)
//   pk_sign_options / pk_sign_verify {response}
//                                  the second step of a financial signature: the active device signs a fresh challenge,
//                                  and this session is marked verified for signing with method «passkey» (sec_verified)
// The device key is bound to the page's host (Origin), limited to SV_PASSKEY_HOSTS plus localhost.
// (writing a long PDF takes seconds of processor time: the limits are in deploy/server/supabase-docker/volumes/functions/main/index.ts)
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from 'npm:@simplewebauthn/server@13'
import { isoBase64URL } from 'npm:@simplewebauthn/server@13/helpers'
import { keyKind, onPhone, signedByPhone } from './phone.ts'
import { checkMark, fromB64, keyStream, rosetteSeed, signMark, tagBits, tagMac, toHex } from './mark.ts'
import { CHECK_PY, ed25519Pem, guide, pem } from './dossier.ts'
import { GRAIN, RECORD } from './hidden.ts'
import { keepTags } from './faText.ts'
import { AUTH, clock, jalali, KIND, modelOf, reportModel } from './models.ts'
import { type Face, isStyle, type Style } from './stampArt.ts'
import { zip } from './zip.ts'
import type { SealKeys } from './pades.ts'
import type { Sealed } from './sealedPdf.ts'
import { createHash } from 'node:crypto'
import { canonical, seal, sealKey, sha256Hex } from './seal.ts'

const PK_HOSTS = ['mahdibajelan-hue.github.io', 'localhost']
/** the session id inside the caller's token (the second step is kept per session) */
const sessionOf = (jwt: string): string => {
  try { return String(JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id ?? '') } catch { return '' }
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  const { data: u } = jwt ? await db.auth.getUser(jwt).catch(() => ({ data: null })) : { data: null }
  const pdfKeys: SealKeys | undefined = env.ESIGN_PDF_KEY && env.ESIGN_PDF_CERT ? { key: env.ESIGN_PDF_KEY, cert: env.ESIGN_PDF_CERT, tsa: env.ESIGN_TSA_URL || undefined } : undefined
  if (body.action === 'report') try {
    const caller = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { auth: { persistSession: false }, ...(u?.user ? { global: { headers: { Authorization: `Bearer ${jwt}` } } } : {}) })
    const sha = String((body.file as { sha256?: string } | undefined)?.sha256 ?? '').toLowerCase(), has = /^[0-9a-f]{64}$/.test(sha)
    const { data: f } = has ? await caller.rpc('esg_check_file', { p_code: body.code ?? null, p_sha256: sha }) : { data: null }
    const { data: r, error } = await caller.rpc('esg_verify', { p_code: body.code ?? f?.code ?? '', p_check: f?.match ? sha : body.check ?? null })
    if (error) return json({ error: error.message }, 429)
    // the QR code of the paper, when it was read: its own signature is checked here too
    const { data: st } = await db.from('esg_settings').select('seal_public_key').eq('id', 1).maybeSingle(), qr = typeof body.qr === 'string' && st?.seal_public_key ? await checkMark(body.qr.slice(0, 2000), st.seal_public_key) : null
    const verdict = qr?.ok === false || (qr && r.found && qr.mark.code !== r.code) ? 'QR ساختگی است' : !r.found ? 'شناسه در فرین ثبت نشده است' : r.status === 'revoked' ? 'ابطال‌شده' : has && !f?.match ? 'فایل با نسخهٔ ثبت‌شده یکی نیست' : r.wrong_check ? 'کد کنترل نادرست است' : r.status === 'signing' ? 'هنوز امضا نشده است' : r.status === 'superseded' || (r.held_version && r.held_version < r.current_version) ? 'اصل است، ولی نسخهٔ تازه دارد' : r.status === 'signed' || r.status === 'legacy' ? 'معتبر' : 'بی‌اعتبار'
    const at = new Date(), { makeSealed } = await import('./sealedPdf.ts')
    const { data: me } = u?.user ? await db.from('profiles').select('full_name').eq('id', u.user.id).maybeSingle() : { data: null }
    const out = await makeSealed({ model: reportModel(r, verdict, has ? { name: String((body.file as { name?: string }).name ?? '').slice(0, 120), sha256: sha, match: !!f?.match } : null, at, me?.full_name || 'بازدیدکنندهٔ صفحهٔ عمومی'), code: String(r.code ?? '—'), version: 1, check: '', hash: sha, at, signatures: [], secret: new Uint8Array(32).fill(1), pdf: pdfKeys, plain: `گزارش راستی‌آزمایی ${r.code ?? ''}`, qr: () => Promise.resolve('') })
    return new Response(out.bytes as BodyInit, { headers: { ...CORS, 'Content-Type': 'application/pdf' } })
  } catch (e) { console.error('esign report', e); return json({ error: 'report_failed' }, 500) }
  if (!u?.user) return json({ error: 'unauthorized' }, 401)
  // the caller's own rights are checked by the database with their own token
  const asUser = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } })
  let k: Awaited<ReturnType<typeof sealKey>> = null
  try { k = await sealKey(env.ESIGN_SEAL_KEY) } catch (e) { console.error('esign seal key', e instanceof Error ? e.message : e) }
  if (k) {
    // the verification page shows the public key: keep it in the settings (once)
    const { data: s } = await db.from('esg_settings').select('seal_public_key').eq('id', 1).maybeSingle()
    if (s && s.seal_public_key !== k.publicKey) await db.from('esg_settings').update({ seal_public_key: k.publicKey }).eq('id', 1)
  }

  // every signature gets its own seal: the ones given since the last call, now
  const sealPending = async () => {
    if (!k) return
    const { data: list } = await db.rpc('esg_unsealed'), rows = (list ?? []) as { id: string; text: string }[]
    if (rows.length) await db.rpc('esg_seal_signatures', { p_key: Number(env.ESIGN_SEAL_KEY_NO ?? 1) || 1, p: await Promise.all(rows.map(async (x) => ({ id: x.id, sig: btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k!.key, new TextEncoder().encode(x.text))))) }))) })
  }
  const secretOf = async () => fromB64(await sha256Hex(`farin-mark|${env.ESIGN_SEAL_KEY}`)).slice(0, 32), keyId = Number(env.ESIGN_SEAL_KEY_NO ?? 1) || 1
  // deno-lint-ignore no-explicit-any
  type Input = Record<string, any>
  /** the address on the paper: the site's own host; the page's address only where no host is set (test installations) */
  const siteOf = (): string | null => {
    const host = (env.SV_PASSKEY_HOSTS ?? '').split(',')[0]?.trim(); if (host) return `https://${host}/`
    try { const b = new URL(String(body.site ?? req.headers.get('Origin') ?? '')); return PK_HOSTS.includes(b.hostname) ? `${b.origin}${b.pathname}` : null } catch { return null }
  }
  /** the paper of a signed version; a numbered copy differs only in its number */
  const paper = async (x: Input, copy?: { no: number; name: string }): Promise<{ out: Sealed; facts: { k: string; v: string }[] } | Response> => {
    if (!x.strict || x.status !== 'signed') return json({ error: 'not_signed' }, 409)
    if (!x.intact) return json({ error: 'content_changed' }, 409)
    if (!k) return json({ error: 'seal_key_missing' }, 503)
    const site = siteOf(); if (!site) return json({ error: 'origin_not_allowed' }, 403)
    const at = copy && x.sealed_at ? new Date(x.sealed_at) : new Date(), facts = (await db.rpc('esg_facts', { p_doc: x.document_id })).data ?? [], { makeSealed } = await import('./sealedPdf.ts')
    const out = await makeSealed({ model: modelOf(x.content, { names: x.names ?? {}, note: x.note }), code: x.code, version: x.version, check: x.check, hash: x.sha256, at, signatures: x.signatures, secret: await secretOf(), pdf: pdfKeys, copy,
      qr: async ({ pages }) => `${site}?verify=${x.code}&v=${x.version}&k=${x.check}#s=${await signMark({ key: keyId, at: Math.floor(at.getTime() / 1000), version: x.version, pages: Math.min(255, pages), code: x.code, check: x.check, hash: x.sha256, facts }, k!.key)}` })
    return { out, facts }
  }

  try {
    if (body.action === 'tick') { await sealPending(); return json({ ok: true }) }
    if (body.action === 'seal_key') return json({ public_key: k?.publicKey ?? null })

    if (body.action === 'sealed_pdf') {
      const id = String(body.documentId ?? '')
      const { data: can } = await asUser.rpc('esg_can_see', { p_doc: id })
      if (!can) return json({ error: 'not_allowed' }, 403)
      const { data: x, error } = await db.rpc('esg_seal_input', { p_document: id })
      if (error || !x) return json({ error: error?.message ?? 'not_found' }, 404)
      const opened = () => db.rpc('esg_opened', { p_doc: id, p_user: u.user.id })
      if (x.path) { await opened(); return json({ path: x.path }) }
      await sealPending()
      const made = await paper(x); if (made instanceof Response) return made
      const { out, facts } = made
      const path = `${id}/v${x.version}-${crypto.randomUUID().slice(0, 8)}.pdf`
      const up = await db.storage.from('esg-pdf').upload(path, out.bytes, { contentType: 'application/pdf', upsert: false })
      if (up.error) return json({ error: 'store_failed' }, 502)
      const { data: kept, error: se } = await db.rpc('esg_seal_store', { p_version: x.version_id, p_path: path, p_sha256: await sha256Hex(out.bytes), p: { key_id: keyId, qr: out.qr, facts, pages: out.pages, page_seals: out.pageSeals, page_facts: out.pageFacts, signed_pdf: out.signedPdf, tsa: out.tsa } })
      if (se) return json({ error: se.message }, 500)
      await opened()
      if (kept) return json({ path })
      // someone else opened it at the same moment: theirs is the file
      await db.storage.from('esg-pdf').remove([path])
      return json({ path: (await db.rpc('esg_seal_input', { p_document: id })).data?.path })
    }

    if (body.action === 'bd_hash' || body.action === 'bd_verify') {
      const id = String(body.freezeId ?? ''), check = body.action === 'bd_verify', began = Date.now()
      const own = (n: string) => (body.stream === 'detail' ? n.replace('ex_bd_', 'ex_dd_') : n) // the twin of detailed design (execution/085)
      const { data: f } = await db.from(own('ex_bd_freezes')).select('project_id, status').eq('id', id).maybeSingle()
      const { data: may } = f ? await asUser.rpc(check ? 'ex_can_view' : own('ex_bd_may_receive'), check ? { p_project: f.project_id } : { p: f.project_id }) : { data: false }
      if (!f || !may) return json({ error: 'not_allowed' }, 403)
      const { data: list, error } = await db.rpc(own('ex_bd_hash_todo'), { p_freeze: id, p_all: check })
      if (error) return json({ error: error.message }, 500)
      const rows = ((list ?? []) as { doc: string; kind: string; path: string; sha: string | null; no: string }[]).filter((r) => !r.path.startsWith('demo/') && (!check || r.sha)), from = check ? Math.max(0, Number(body.from) || 0) : 0
      const out: { doc: string; kind: string; sha: string }[] = [], bad: { no: string; kind: string; why: string }[] = Array.isArray(body.bad) && check ? (body.bad as typeof bad).slice(0, 200) : []
      let i = from
      // read as a stream, one after another: a drawing may weigh a hundred megabytes
      for (; i < rows.length && (i === from || Date.now() - began < 25_000); i++) {
        const r = rows[i], { data: u2 } = await db.storage.from(r.kind === 'afd' ? 'eng-afd' : 'bd-files').createSignedUrl(r.path, 600), res = u2 ? await fetch(u2.signedUrl) : null
        if (!res?.ok || !res.body) { if (!check) return json({ error: `فایل مدرک ${r.no} در انبارهٔ فایل خوانده نشد.` }, 502); bad.push({ no: r.no, kind: r.kind, why: 'missing' }); continue }
        const h = createHash('sha256'); for await (const part of res.body) h.update(part)
        const sha = h.digest('hex')
        if (check) { if (sha !== r.sha) bad.push({ no: r.no, kind: r.kind, why: 'changed' }) } else out.push({ doc: r.doc, kind: r.kind, sha })
      }
      if (out.length) { const { error: pe } = await db.rpc(own('ex_bd_hash_put'), { p_freeze: id, p: out }); if (pe) return json({ error: pe.message }, 500) }
      // the record of a check is kept only when it was made from the beginning in one go
      if (check && i >= rows.length && from === 0) await db.rpc(own('ex_bd_hash_checked'), { p_freeze: id, p_bad: bad })
      return json({ done: i, total: rows.length, left: rows.length - i, bad })
    }

    if (body.action === 'stamp') {
      const own = (n: string) => (body.stream === 'detail' ? n.replace('ex_bd_', 'ex_dd_') : n), mark = body.stream === 'detail' ? 'AFC' : 'AFD', side = body.stream === 'detail' ? 'مشاور نظارت' : 'کارفرما', began = Date.now()
      const project = String(body.projectId ?? ''), ids = (Array.isArray(body.docs) ? body.docs : []).map(String).slice(0, 200)
      // the caller's own token: the plan says what waits, and whether this person may put the approval stamp
      const { data: plan, error } = await asUser.rpc(own('ex_bd_stamp_plan'), { p_project: project, p_docs: ids })
      if (error) return json({ error: error.message }, 403)
      const done: string[] = [], failed: { no: string; why: string }[] = [], { stampPdf } = await import('./stamp.ts'), n01 = (v: unknown, d: number) => (Number.isFinite(Number(v)) && v !== null ? Math.min(1, Math.max(0, Number(v))) : d)
      let left = 0
      const secret = k ? await secretOf() : null, site = siteOf()
      for (const d of plan.docs as Input[]) {
        if (!d.need || (d.need === 'afd' && !plan.may)) { if (d.need) failed.push({ no: d.no, why: 'اجازهٔ درج مهر ندارید' }); continue }
        if (done.length + failed.length && Date.now() - began > 20_000) { left++; continue }
        try {
          if (!d.pdf) throw new Error('فایل PDF ندارد')
          let src: Uint8Array
          if (String(d.path).startsWith('demo/')) { // the sample files of the demo project are shipped with the application
            const b = (body.files as Record<string, string> | undefined)?.[d.id]; if (!b) throw new Error('فایل نمونه نرسیده است'); src = fromB64(b)
          } else {
            const { data: u2 } = await db.storage.from(d.bucket).createSignedUrl(d.path, 600), res = u2 ? await fetch(u2.signedUrl) : null
            if (!res?.ok) throw new Error('فایل در انبارهٔ فایل خوانده نشد')
            if (Number(res.headers.get('content-length') ?? 0) > 60 * 1024 * 1024) { await res.body?.cancel(); throw new Error('حجم فایل بیش از ۶۰ مگابایت است؛ نسخهٔ مهرشده را دستی بارگذاری کنید') }
            src = new Uint8Array(await res.arrayBuffer())
          }
          const first = ((d.stamps ?? []) as Input[])[0], p0 = (d.need === 'op' && first?.place ? first.place : body.place ?? {}) as Input, place = { x: n01(p0.x, 0), y: n01(p0.y, 0), pages: p0.pages === 'first' ? 'first' as const : 'all' as const }
          const manual = d.bucket === 'eng-afd', marks = [...(manual ? [] : ['afd' as const]), ...(d.op ? ['op' as const] : [])]
          const when = d.need === 'op' && first?.on ? String(first.on) : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' })
          const old = (d.stamps ?? []) as Input[], picked = (body.styles as Record<string, unknown> | undefined)?.[d.id], style: Style = d.need === 'op' && isStyle(first?.style) ? first.style : isStyle(picked) ? picked : 'flower'
          const faces: Face[] = [], kept: Input[] = []
          for (const k2 of marks) {
            // the approval's stamp keeps its code when the operator's is added: papers printed before still lead to it
            const was = d.need === 'op' ? old.find((x) => x.k === k2 && x.code) : null, code = was?.code ?? `ST-${Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')}`
            const seed: number[] = (was?.seed ?? (secret ? await rosetteSeed(secret, `stamp|${d.no}|${d.rev}|${k2}`, 1) : Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b / 255))).map((v: number) => Math.round(v * 1000) / 1000)
            const on = k2 === 'afd' ? when : d.op.on, who = k2 === 'afd' ? (d.by ? `${d.by}، ${side}` : side) : d.op.who || 'نمایندهٔ بهره‌بردار', ref = k2 === 'afd' ? d.tr ?? '' : d.op.ref ? `نامهٔ ${d.op.ref}` : d.op.code
            faces.push({ k: k2, mark: k2 === 'op' ? 'OPR' : mark, title: k2 === 'op' ? 'تأیید بهره‌بردار' : mark === 'AFC' ? 'تأییدشده برای اجرا' : 'تأییدشده برای طراحی', en: k2 === 'op' ? 'Accepted by operator' : mark === 'AFC' ? 'Approved for construction' : 'Approved for design', doc: `${d.no} Rev ${d.rev}`, who, on: jalali(on), ref, url: site ? `${site}?verify=${code}` : '', seed })
            kept.push({ k: k2, on, place, style, code, seed, who, ref })
          }
          const out = await stampPdf(src, faces, style, place, { title: d.no, reason: `مهر ${mark} مدرک ${d.no} Rev ${d.rev}`, org: 'Farin', when: new Date(), keys: pdfKeys })
          const safe = `${d.no}_Rev${d.rev}_${mark}`.replace(/[^\w.-]+/g, '_').slice(-100), path = `${project}/${d.id}/${Date.now()}-${safe}.pdf`
          const up = await db.storage.from('eng-afd').upload(path, out, { contentType: 'application/pdf', upsert: false }); if (up.error) throw new Error('فایل مهرشده ذخیره نشد')
          const { error: se } = await db.rpc(own('ex_bd_stamp_store'), { p_doc: d.id, p_cycle: d.cycle, p_user: u.user.id, p_path: path, p_name: `${safe}.pdf`, p_size: out.length, p_sha: await sha256Hex(out), p_stamps: kept })
          if (se) { await db.storage.from('eng-afd').remove([path]); throw new Error(se.message) }
          done.push(d.id)
        } catch (e) { console.error('esign stamp', d.no, e instanceof Error ? e.message : e); failed.push({ no: d.no, why: e instanceof Error ? e.message : 'خطا' }) }
      }
      return json({ done, failed, left })
    }

    if (body.action === 'copy') {
      const id = String(body.documentId ?? ''), t = (v: unknown) => String(v ?? '').slice(0, 200)
      const { data: c, error } = await asUser.rpc('esg_copy_new', { p_doc: id, p_name: t(body.name), p_org: t(body.org), p_contact: t(body.contact), p_purpose: t(body.purpose), p_user: body.userId || null })
      if (error) return json({ error: error.message }, /not_allowed|42501/.test(error.message) ? 403 : 400)
      const { data: x } = await db.rpc('esg_seal_input', { p_document: id }), made = await paper(x, { no: c.no, name: c.name }); if (made instanceof Response) return made
      const path = `${id}/copy-${c.no}-${crypto.randomUUID().slice(0, 8)}.pdf`, up = await db.storage.from('esg-pdf').upload(path, made.out.bytes, { contentType: 'application/pdf', upsert: false })
      if (up.error) return json({ error: 'store_failed' }, 502)
      const { error: se } = await db.rpc('esg_copy_store', { p_copy: c.id, p_path: path, p_sha256: await sha256Hex(made.out.bytes) })
      return se ? json({ error: se.message }, 500) : json({ path, no: c.no })
    }

    if (body.action === 'lab') {
      const code = String(body.code ?? ''), version = Number(body.version) || 1
      const { data: r, error } = await asUser.rpc('esg_lab', { p_code: code, p_copy: Number(body.copy) || 0 })
      if (error) return json({ error: 'not_allowed' }, 403)
      const secret = await secretOf(), rec = /^[0-9a-f]+$/.test(String(body.record ?? '')) ? Uint8Array.from(String(body.record).match(/../g) ?? [], (h) => parseInt(h, 16)) : null
      return json({ ...r, bits: await tagBits(secret, code, version), grains: btoa(String.fromCharCode(...await keyStream(secret, `grain|${code}|${version}`, Math.ceil(GRAIN.n ** 2 / 8)))), record_ok: rec?.length === RECORD ? toHex(await tagMac(secret, rec.slice(0, 34))) === toHex(rec.slice(34)) : null })
    }

    if (body.action === 'evidence' || body.action === 'dossier') {
      const id = String(body.documentId ?? '')
      await sealPending()
      const { data: doc, error } = await asUser.rpc('esg_document', { p_doc: id })
      if (error) return json({ error: /not_allowed|42501/.test(error.message) ? 'not_allowed' : error.message }, 403)
      const { data: chain } = await db.rpc('esg_chain_check', { p_from: 0 })
      const d = doc as { versions: { content: unknown; content_sha256: string }[] }
      // every version's hash recomputed here too, independently of the database
      const recomputed = await Promise.all(d.versions.map(async (v) => ({ stored: v.content_sha256, recomputed_from_stored_content: await sha256Hex(JSON.stringify(v.content)) })))
      const manifest = {
        kind: 'farin.evidence-package', format: 1, generated_at: new Date().toISOString(), generated_for: u.user.id,
        document: doc, chain_check: chain,
        notes: [
          'content_sha256 = SHA-256 of the version\'s content as PostgreSQL prints it (jsonb::text), which the database checks (esg_version_intact); recomputed_from_stored_content uses JavaScript\'s JSON form and may differ in spacing only.',
          'Each event\'s hash covers the previous event\'s hash (a chain): an edited, deleted or inserted event breaks it (chain_check).',
          'The seal is the system\'s Ed25519 signature over this manifest in canonical JSON; it attests what the system recorded, not a personal digital signature of the signers.',
        ],
        recomputed, seal_public_key: k?.publicKey ?? null, files: [] as { name: string; sha256: string }[],
      }
      if (body.action === 'dossier') return await dossier(manifest)
      const sealed = k ? await seal(manifest, k) : null
      return json({ manifest, seal: sealed, manifest_sha256: await sha256Hex(canonical(manifest)) })
    }

    async function dossier(m: Input) {
      const enc = new TextEncoder(), at = new Date(), d = m.document as Input, files: { name: string; data: Uint8Array; sha256: string; what: string }[] = []
      const { data: extra } = await asUser.rpc('esg_doc_holders', { p_doc: d.document.id })
      for (const v of d.versions as Input[]) if (v.pdf_path) {
        const { data: f } = await db.storage.from(String(v.pdf_path).split('/')[1]?.startsWith('final-') ? 'office-minutes' : 'esg-pdf').download(v.pdf_path)
        if (f) files.push({ name: `${d.document.code}-v${v.version}.pdf`, data: new Uint8Array(await f.arrayBuffer()), sha256: v.pdf_sha256, what: `فایل رسمی نسخهٔ ${v.version}` })
      }
      const last = Math.max(0, ...(d.events as Input[]).map((e) => e.id)), first = Math.min(...(d.events as Input[]).map((e) => e.id))
      const [{ data: anchors }, { data: seals }] = await Promise.all([db.from('esg_anchors').select('at, last_event_id, head_hash').gte('last_event_id', first).order('id').limit(400), db.from('esg_seals').select('tsa').eq('document_id', d.document.id)])
      const near = ((anchors ?? []) as { at: string; last_event_id: number; head_hash: string }[]), upto = near.findIndex((a) => a.last_event_id >= last)
      m.files = files.map(({ name, sha256 }) => ({ name, sha256 })); m.anchors = near.slice(0, upto < 0 ? undefined : upto + 1).slice(-60); m.copies = extra?.copies ?? []
      const sealed = k ? await seal(m, k) : null, when = (s: string) => `${jalali(s)} ${clock(s)}`
      const out = zip([
        { name: 'README.html', data: enc.encode(guide({ code: d.document.code, title: d.document.title, type: KIND[d.document.doc_type] ?? d.document.doc_type, at: when(at.toISOString()), files, tsa: !!seals?.some((x) => x.tsa), chainOk: !!m.chain_check?.ok,
          anchors: m.anchors.map((a: Input) => ({ ...a, at: when(a.at) })), signatures: (d.signatures as Input[]).map((g) => ({ signer_name: g.signer_name, signer_role: g.signer_role, signed: when(g.signed_at), auth: AUTH[g.auth_method] ?? g.auth_method, keyed: !!g.ed25519 })) })) },
        ...files, { name: 'evidence.json', data: enc.encode(JSON.stringify({ manifest: m, seal: sealed })) }, { name: 'check.py', data: enc.encode(CHECK_PY) },
        ...(k ? [{ name: 'seal-public-key.pem', data: enc.encode(ed25519Pem(k.publicKey)) }] : []), ...(pdfKeys ? [{ name: 'pdf-certificate.pem', data: enc.encode(pem('CERTIFICATE', pdfKeys.cert)) }] : [])], at)
      return new Response(out as BodyInit, { headers: { ...CORS, 'Content-Type': 'application/octet-stream' } })
    }

    if (String(body.action ?? '').startsWith('pk_')) {
      const origin = req.headers.get('Origin') ?? ''
      let rpID = ''
      try { rpID = new URL(origin).hostname } catch { /* no origin */ }
      const hosts = new Set([...PK_HOSTS, ...(env.SV_PASSKEY_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean)])
      if (!rpID || !hosts.has(rpID)) return json({ error: 'origin_not_allowed' }, 403)
      const uid = u.user.id
      const ua = req.headers.get('user-agent') ?? '', tablet = body.tablet === true, phone = onPhone(ua, tablet)
      const attachment = String((body.response as { authenticatorAttachment?: string } | undefined)?.authenticatorAttachment ?? '')
      const save = (kind: 'register' | 'sign', challenge: string) =>
        db.from('esg_passkey_challenges').insert({ user_id: uid, kind, challenge, expires_at: new Date(Date.now() + 5 * 60_000).toISOString() })
      const take = async (kind: 'register' | 'sign') => {
        const { data } = await db.from('esg_passkey_challenges').select('id, challenge').eq('user_id', uid).eq('kind', kind).is('used_at', null)
          .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (data) await db.from('esg_passkey_challenges').update({ used_at: new Date().toISOString() }).eq('id', data.id)
        return data?.challenge as string | undefined
      }
      const { data: devs } = await db.from('esg_devices').select('id, credential_id, public_key, sign_count, transports, status, kind').eq('user_id', uid).neq('status', 'revoked')
      const mine = devs ?? []

      if (body.action === 'pk_register_options') {
        if (mine.filter((d) => d.kind === 'phone').length >= 3) return json({ error: 'too_many_devices' }, 409)
        const { data: p } = await db.from('profiles').select('full_name, email').eq('id', uid).maybeSingle()
        const options = await generateRegistrationOptions({
          rpName: 'فرین — امضای اسناد', rpID,
          userID: new TextEncoder().encode(uid), userName: p?.email ?? uid, userDisplayName: p?.full_name || p?.email || uid,
          attestationType: 'none',
          // an old computer key may have been synced to the phone; it must not stop the phone from registering
          excludeCredentials: mine.filter((d) => d.kind === 'phone').map((d) => ({ id: d.credential_id as string, transports: (d.transports ?? []) as never })),
          authenticatorSelection: { authenticatorAttachment: phone ? 'platform' : 'cross-platform', residentKey: 'preferred', userVerification: 'required' },
          timeout: 120_000,
        })
        await save('register', options.challenge)
        return json({ ...options, hints: [phone ? 'client-device' : 'hybrid'] })
      }
      if (body.action === 'pk_register_verify') {
        const expectedChallenge = await take('register')
        if (!expectedChallenge) return json({ error: 'challenge_expired' }, 400)
        let v
        try { v = await verifyRegistrationResponse({ response: body.response as never, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }) }
        catch (e) { return json({ error: 'verify_failed', detail: String((e as Error)?.message ?? e).slice(0, 200) }, 400) }
        if (!v.verified || !v.registrationInfo) return json({ error: 'verify_failed' }, 400)
        const c = v.registrationInfo.credential
        if (keyKind({ ua, tablet, attachment, transports: c.transports as string[] | undefined, aaguid: v.registrationInfo.aaguid }) !== 'phone') return json({ error: 'phone_required' }, 403)
        const { data: dev, error } = await db.from('esg_devices').insert({
          user_id: uid, credential_id: c.id, public_key: isoBase64URL.fromBuffer(c.publicKey), sign_count: c.counter, transports: c.transports ?? [],
          label: String(body.label ?? '').slice(0, 80), user_agent: ua.slice(0, 300), status: 'pending', kind: 'phone',
        }).select('id, status').single()
        if (error) return json({ error: /duplicate/i.test(error.message) ? 'already_registered' : 'save_failed' }, 409)
        return json({ id: dev.id, status: dev.status })
      }
      const active = mine.filter((d) => d.status === 'active' && d.kind === 'phone')
      if (body.action === 'pk_sign_options') {
        if (!active.length) return json({ error: mine.some((d) => d.status === 'active') ? 'phone_not_registered' : 'no_active_device' }, 409)
        const options = await generateAuthenticationOptions({
          rpID, userVerification: 'required', timeout: 90_000,
          allowCredentials: active.map((d) => ({ id: d.credential_id as string, transports: (phone ? ['internal', 'hybrid'] : ['hybrid']) as never })),
        })
        await save('sign', options.challenge)
        // a computer offers only «use a phone or tablet» (the QR code), not its own PIN
        return json({ ...options, hints: [phone ? 'client-device' : 'hybrid'] })
      }
      if (body.action === 'pk_sign_verify') {
        const expectedChallenge = await take('sign')
        if (!expectedChallenge) return json({ error: 'challenge_expired' }, 400)
        const credId = String((body.response as { id?: string })?.id ?? '')
        const dev = active.find((d) => d.credential_id === credId)
        if (!dev) return json({ error: 'device_not_active' }, 403)
        if (!signedByPhone({ ua, tablet, attachment })) return json({ error: 'phone_required' }, 403)
        let v
        try {
          v = await verifyAuthenticationResponse({
            response: body.response as never, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
            credential: { id: dev.credential_id as string, publicKey: isoBase64URL.toBuffer(dev.public_key as string), counter: Number(dev.sign_count ?? 0), transports: (dev.transports ?? []) as never },
          })
        } catch (e) { return json({ error: 'verify_failed', detail: String((e as Error)?.message ?? e).slice(0, 200) }, 400) }
        if (!v.verified) return json({ error: 'verify_failed' }, 400)
        await db.from('esg_devices').update({ sign_count: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq('id', dev.id)
        const sid = sessionOf(jwt)
        if (!sid) return json({ error: 'no_session' }, 400)
        const { error } = await db.from('sec_verified').upsert({ user_id: uid, session_id: sid, purpose: 'sign', method: 'passkey', verified_at: new Date().toISOString() }, { onConflict: 'user_id,session_id,purpose' })
        if (error) return json({ error: 'save_failed' }, 500)
        return json({ ok: true })
      }
      return json({ error: 'unknown_action' }, 400)
    }

    if (body.action === 'register_minutes_pdf') {
      const mid = String(body.minutesId ?? '')
      const { data: can } = await asUser.rpc('ofc_mn_can_see', { p_minutes: mid })
      if (!can) return json({ error: 'not_allowed' }, 403)
      const { data: m } = await db.from('ofc_minutes').select('final_pdf_path').eq('id', mid).maybeSingle()
      if (!m?.final_pdf_path) return json({ registered: false, reason: 'no_pdf' })
      const { data: vid } = await db.rpc('esg_mn_version_for_pdf', { p_minutes: mid })
      if (!vid) return json({ registered: false, reason: 'no_signed_version' })
      const { data: file, error: fe } = await db.storage.from('office-minutes').download(m.final_pdf_path)
      if (fe || !file) return json({ error: 'file_unreadable' }, 502)
      const sha = await sha256Hex(new Uint8Array(await file.arrayBuffer()))
      const { data: ok, error: re } = await db.rpc('esg_register_pdf', { p_version: vid, p_path: m.final_pdf_path, p_sha256: sha })
      if (re) return json({ error: re.message }, 500)
      return json({ registered: !!ok, sha256: sha })
    }
    return json({ error: 'unknown_action' }, 400)
  } catch (e) {
    console.error('esign', e)
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
