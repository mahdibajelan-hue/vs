// حضور و غیاب دستگاه نظارت — the phone of each person.
//
// Two kinds of phone. 'key' (since 016, the one phones are connected with): a key pair made by the phone's own browser,
// whose private half cannot be read out of it; no Google, Apple or fingerprint step. 'passkey': the phones registered before.
//   { action: 'bio-options' | 'bio-register', personId, credentialId, response }      → adds the phone's fingerprint to its key
//   { action: 'key-options', personId, for: 'register'|'punch' }                     → { challenge }
//   { action: 'key-register', personId, publicKey, signature, installId, label }      → { credentialId, status }
//   { action: 'key-verify', personId, credentialId, signature, installId }            → { token }
//
// Actions (POST JSON, the caller's session in Authorization); a passkey registered earlier signs after fingerprint, face or
// screen lock, new ones are no longer registered:
//   { action: 'punch-options', personId }                              → options for navigator.credentials.get
//   { action: 'punch-verify', personId, response, installId }           → { token }: one use, five minutes (the face check comes between), for sv_punch
//
// For passkeys the relying party is the page's own host (Origin header), limited to SV_PASSKEY_HOSTS (comma list) plus the
// production host and localhost. Writes use the service role; the caller must be the account linked to the person.

import { createClient } from 'npm:@supabase/supabase-js@2'
// read only when a passkey is really used: connecting a phone does not depend on it
const webauthn = () => import('npm:@simplewebauthn/server@13')
const helpers = () => import('npm:@simplewebauthn/server@13/helpers')
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0))
/** did the phone that owns this public key sign this challenge for this person? */
async function signed(publicKey: string, signature: string, personId: string, challenge: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('spki', bytes(publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(signature), new TextEncoder().encode(`farin-sv|${personId}|${challenge}`))
  } catch { return false }
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const fail = (code: string, s = 400) => json({ error: code }, s)
const DEFAULT_HOSTS = ['mahdibajelan-hue.github.io', 'localhost']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail('method', 405)
  const env = Deno.env.toObject()
  const url = env.SUPABASE_URL!
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return fail('service_role_not_available', 500)

  // who is calling
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  const userClient = createClient(url, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${jwt}` } } })
  const { data: u } = await userClient.auth.getUser()
  const user = u?.user
  if (!user) return fail('unauthorized', 401)
  if ((await userClient.rpc('sec_session_ok')).data !== true) return fail('unauthorized', 403) // closed, or waiting for its second step

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return fail('bad_json') }
  const action = String(body.action ?? '')
  const personId = String(body.personId ?? '')
  const installId = String(body.installId ?? '').slice(0, 64)
  const db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY)

  const { data: person } = await db.from('sv_people').select('id, master_project_id, full_name, user_id, active').eq('id', personId).maybeSingle()
  if (!person || person.user_id !== user.id || !person.active) return fail('not_linked', 403)
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 60)
  const ua = (req.headers.get('user-agent') ?? '').slice(0, 300)

  const saveChallenge = (kind: 'register' | 'punch' | 'bio', challenge: string) =>
    db.from('sv_passkey_challenges').insert({ user_id: user.id, person_id: person.id, kind, challenge, expires_at: new Date(Date.now() + 5 * 60_000).toISOString() })
  const takeChallenge = async (kind: 'register' | 'punch' | 'bio') => {
    const { data } = await db.from('sv_passkey_challenges').select('id, challenge').eq('user_id', user.id).eq('person_id', person.id).eq('kind', kind)
      .is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (data) await db.from('sv_passkey_challenges').update({ used_at: new Date().toISOString() }).eq('id', data.id)
    return data?.challenge as string | undefined
  }

  /** which site is asking: fingerprints and passkeys are bound to that host */
  const site = (): { origin: string; host: string } | null => {
    const origin = req.headers.get('Origin') ?? ''
    let host = ''
    try { host = new URL(origin).hostname } catch { /* no origin */ }
    const hosts = new Set([...DEFAULT_HOSTS, ...(env.SV_PASSKEY_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean)])
    return host && hosts.has(host) ? { origin, host } : null
  }
  const newToken = async (deviceId: string, bio = false) => {
    const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, '')
    const { error } = await db.from('sv_punch_tokens').insert({ token, user_id: user.id, person_id: person.id, device_id: deviceId, bio, install_id: installId, expires_at: new Date(Date.now() + 5 * 60_000).toISOString() })
    return error ? null : token
  }
  /** a browser that already holds the phone of another account is refused; one person in two projects is one person */
  const usedByOther = async () => {
    const { data } = await db.from('sv_devices').select('id').eq('install_id', installId).neq('user_id', user.id).neq('status', 'revoked').limit(1)
    return !!data?.length
  }

  // ── the key of the phone's own browser
  if (action === 'key-options') {
    const kind = body.for === 'punch' ? 'punch' as const : 'register' as const, challenge = b64(crypto.getRandomValues(new Uint8Array(32)))
    const { error } = await saveChallenge(kind, challenge)
    if (error) return fail('save_failed', 500)
    // the phone's fingerprint, when it has been added: asked for with the same challenge
    const { data: d } = kind === 'punch' && body.credentialId ? await db.from('sv_devices').select('bio_credential_id').eq('person_id', person.id).eq('credential_id', String(body.credentialId)).eq('status', 'active').maybeSingle() : { data: null }
    return json({ challenge, bio: d?.bio_credential_id ?? null })
  }
  if (action === 'key-register') {
    const challenge = await takeChallenge('register')
    if (!challenge) return fail('challenge_expired')
    if (!/^[\w-]{8,64}$/.test(installId)) return fail('install_id_missing')
    const publicKey = String(body.publicKey ?? '').slice(0, 400)
    if (!await signed(publicKey, String(body.signature ?? ''), person.id, challenge)) return fail('verify_failed')
    if (await usedByOther()) return fail('device_in_use', 409)
    const [{ data: had }, { data: set }] = await Promise.all([
      db.from('sv_devices').select('id, status, decided_by, kind, install_id').eq('person_id', person.id),
      db.from('sv_settings').select('auto_first_phone').eq('master_project_id', person.master_project_id).maybeSingle(),
    ])
    // the first phone is active at once; not when one is active already, or when the head refused or closed one
    const first = !(had ?? []).some((d) => d.status === 'active' || (d.status === 'revoked' && d.decided_by))
    // the same browser asking again (its key was lost, the rest of its data was not) keeps the place it had
    const again = (had ?? []).filter((d) => d.status === 'active' && d.kind === 'key' && d.install_id === installId).map((d) => d.id as string)
    const status = again.length || (first && set?.auto_first_phone !== false) ? 'active' : 'pending'
    if (again.length) await db.from('sv_devices').update({ status: 'revoked', decided_at: new Date().toISOString(), decide_note: 'همان گوشی دوباره وصل شد' }).in('id', again)
    // attempts of the same person that were never approved make way for this one
    await db.from('sv_devices').update({ status: 'revoked', decided_at: new Date().toISOString(), decide_note: 'جایگزین با ثبت تازهٔ خود فرد' }).eq('person_id', person.id).eq('status', 'pending')
    const credentialId = `k_${crypto.randomUUID()}`
    const { error } = await db.from('sv_devices').insert({
      master_project_id: person.master_project_id, person_id: person.id, user_id: user.id, kind: 'key', credential_id: credentialId, public_key: publicKey,
      label: String(body.label ?? '').slice(0, 80), user_agent: ua, install_id: installId, ip, status,
      ...(status === 'active' ? { decided_at: new Date().toISOString(), decide_note: again.length ? 'همان گوشی دوباره وصل شد' : 'گوشی اول؛ تأیید خودکار' } : {}),
    })
    return error ? fail('save_failed', 500) : json({ credentialId, status })
  }
  if (action === 'key-verify') {
    const challenge = await takeChallenge('punch')
    if (!challenge) return fail('challenge_expired')
    const { data: dev } = await db.from('sv_devices').select('id, public_key, status, bio_credential_id, bio_public_key, bio_count').eq('person_id', person.id).eq('kind', 'key').eq('credential_id', String(body.credentialId ?? '')).maybeSingle()
    if (!dev || dev.status === 'revoked') return fail('device_revoked', 403)
    if (dev.status !== 'active') return fail('device_pending', 403)
    if (!await signed(dev.public_key, String(body.signature ?? ''), person.id, challenge)) return fail('verify_failed')
    let bio = false
    const answer = body.bio as { id?: string } | undefined, at = site()
    if (answer?.id && dev.bio_credential_id === answer.id && at) {
      try {
        const v = await (await webauthn()).verifyAuthenticationResponse({
          response: answer as never, expectedChallenge: challenge, expectedOrigin: at.origin, expectedRPID: at.host, requireUserVerification: true,
          credential: { id: dev.bio_credential_id, publicKey: (await helpers()).isoBase64URL.toBuffer(dev.bio_public_key), counter: Number(dev.bio_count ?? 0) },
        })
        bio = v.verified
        if (bio) await db.from('sv_devices').update({ bio_count: v.authenticationInfo.newCounter }).eq('id', dev.id)
      } catch (e) { console.error('bio', e) }
    }
    await db.from('sv_devices').update({ last_used_at: new Date().toISOString() }).eq('id', dev.id)
    const token = await newToken(dev.id, bio)
    return token ? json({ token, bio }) : fail('save_failed', 500)
  }

  // ── the fingerprint, face or screen lock of a connected phone. «residentKey: discouraged» keeps the key in the phone
  //    itself, without a Google account; where the phone cannot do it, the check-in works without it
  if (action === 'bio-options' || action === 'bio-register') {
    const at = site()
    if (!at) return fail('origin_not_allowed', 403)
    const { data: dev } = await db.from('sv_devices').select('id, status').eq('person_id', person.id).eq('kind', 'key').eq('credential_id', String(body.credentialId ?? '')).maybeSingle()
    if (!dev || dev.status === 'revoked') return fail('device_revoked', 403)
    if (action === 'bio-options') {
      const o = await (await webauthn()).generateRegistrationOptions({
        rpName: 'فرین', rpID: at.host, userName: person.full_name || 'ناظر', userDisplayName: person.full_name || 'ناظر', userID: new TextEncoder().encode(person.id), attestationType: 'none', timeout: 90_000,
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'discouraged', userVerification: 'required' },
      })
      await saveChallenge('bio', o.challenge)
      return json(o)
    }
    const expectedChallenge = await takeChallenge('bio')
    if (!expectedChallenge) return fail('challenge_expired')
    try {
      const v = await (await webauthn()).verifyRegistrationResponse({ response: body.response as never, expectedChallenge, expectedOrigin: at.origin, expectedRPID: at.host, requireUserVerification: true })
      if (!v.verified || !v.registrationInfo) return fail('verify_failed')
      const c = v.registrationInfo.credential
      const { error } = await db.from('sv_devices').update({ bio_credential_id: c.id, bio_public_key: (await helpers()).isoBase64URL.fromBuffer(c.publicKey), bio_count: c.counter, bio_at: new Date().toISOString() }).eq('id', dev.id)
      return error ? fail('save_failed', 500) : json({ ok: true })
    } catch (e) { return json({ error: 'verify_failed', detail: String((e as Error)?.message ?? e).slice(0, 200) }, 400) }
  }

  // ── passkeys
  const here = site()
  if (!here) return fail('origin_not_allowed', 403)
  const { origin, host: rpID } = here

  if (action === 'punch-options') {
    const { data: act } = await db.from('sv_devices').select('credential_id, transports').eq('person_id', person.id).eq('kind', 'passkey').eq('status', 'active')
    if (!act?.length) return fail('no_active_device', 409)
    const options = await (await webauthn()).generateAuthenticationOptions({
      rpID, userVerification: 'required', timeout: 90_000,
      allowCredentials: act.map((d) => ({ id: d.credential_id as string, transports: (d.transports ?? []) as never })),
    })
    await saveChallenge('punch', options.challenge)
    return json(options)
  }

  if (action === 'punch-verify') {
    const expectedChallenge = await takeChallenge('punch')
    if (!expectedChallenge) return fail('challenge_expired')
    const credId = String((body.response as { id?: string })?.id ?? '')
    const { data: dev } = await db.from('sv_devices').select('id, credential_id, public_key, sign_count, transports').eq('person_id', person.id).eq('status', 'active').eq('credential_id', credId).maybeSingle()
    if (!dev) return fail('device_not_active', 403)
    let v
    try {
      v = await (await webauthn()).verifyAuthenticationResponse({
        response: body.response as never, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: dev.credential_id, publicKey: (await helpers()).isoBase64URL.toBuffer(dev.public_key), counter: Number(dev.sign_count ?? 0), transports: (dev.transports ?? []) as never },
      })
    } catch (e) { return json({ error: 'verify_failed', detail: String((e as Error)?.message ?? e).slice(0, 200) }, 400) }
    if (!v.verified) return fail('verify_failed')
    await db.from('sv_devices').update({ sign_count: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq('id', dev.id)
    const token = await newToken(dev.id)
    if (!token) return fail('save_failed', 500)
    return json({ token })
  }

  return fail('unknown_action')
})
