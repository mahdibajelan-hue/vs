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
//   report {code, check, file}     the official report of a check, for whatever the asker may see (also signed out)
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
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from 'npm:@simplewebauthn/server@13'
import { isoBase64URL } from 'npm:@simplewebauthn/server@13/helpers'
import { keyKind, onPhone, signedByPhone } from './phone.ts'
import { checkMark, fromB64, signMark } from './mark.ts'
import { modelOf, reportModel } from './models.ts'
import type { SealKeys } from './pades.ts'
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

  try {
    if (body.action === 'seal_key') return json({ public_key: k?.publicKey ?? null })

    if (body.action === 'sealed_pdf') {
      const id = String(body.documentId ?? '')
      const { data: can } = await asUser.rpc('esg_can_see', { p_doc: id })
      if (!can) return json({ error: 'not_allowed' }, 403)
      const { data: x, error } = await db.rpc('esg_seal_input', { p_document: id })
      if (error || !x) return json({ error: error?.message ?? 'not_found' }, 404)
      if (x.path) return json({ path: x.path })
      if (!x.strict || x.status !== 'signed') return json({ error: 'not_signed' }, 409)
      if (!x.intact) return json({ error: 'content_changed' }, 409)
      if (!k) return json({ error: 'seal_key_missing' }, 503)
      // the address on the paper: the site's own host; the page's address only where no host is set (test installations)
      const host = (env.SV_PASSKEY_HOSTS ?? '').split(',')[0]?.trim()
      let site = host ? `https://${host}/` : ''
      if (!site) { const b = new URL(String(body.site ?? req.headers.get('Origin') ?? '')); if (!PK_HOSTS.includes(b.hostname)) return json({ error: 'origin_not_allowed' }, 403); site = `${b.origin}${b.pathname}` }
      const at = new Date(), facts = (await db.rpc('esg_facts', { p_doc: id })).data ?? [], secret = fromB64(await sha256Hex(`farin-mark|${env.ESIGN_SEAL_KEY}`)).slice(0, 32), keyId = Number(env.ESIGN_SEAL_KEY_NO ?? 1) || 1
      const { makeSealed } = await import('./sealedPdf.ts')
      const out = await makeSealed({ model: modelOf(x.content), code: x.code, version: x.version, check: x.check, hash: x.sha256, at, signatures: x.signatures, secret, pdf: pdfKeys,
        qr: async ({ pages }) => `${site}?verify=${x.code}&v=${x.version}&k=${x.check}#s=${await signMark({ key: keyId, at: Math.floor(at.getTime() / 1000), version: x.version, pages: Math.min(255, pages), code: x.code, check: x.check, hash: x.sha256, facts }, k!.key)}` })
      const path = `${id}/v${x.version}-${crypto.randomUUID().slice(0, 8)}.pdf`
      const up = await db.storage.from('esg-pdf').upload(path, out.bytes, { contentType: 'application/pdf', upsert: false })
      if (up.error) return json({ error: 'store_failed' }, 502)
      const { data: kept, error: se } = await db.rpc('esg_seal_store', { p_version: x.version_id, p_path: path, p_sha256: await sha256Hex(out.bytes), p: { key_id: keyId, qr: out.qr, facts, pages: out.pages, page_seals: out.pageSeals, page_facts: out.pageFacts, signed_pdf: out.signedPdf, tsa: out.tsa } })
      if (se) return json({ error: se.message }, 500)
      if (kept) return json({ path })
      // someone else opened it at the same moment: theirs is the file
      await db.storage.from('esg-pdf').remove([path])
      return json({ path: (await db.rpc('esg_seal_input', { p_document: id })).data?.path })
    }

    if (body.action === 'evidence') {
      const id = String(body.documentId ?? '')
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
        recomputed,
      }
      const sealed = k ? await seal(manifest, k) : null
      return json({ manifest, seal: sealed, manifest_sha256: await sha256Hex(canonical(manifest)) })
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
