// «مرکز اعتبار اسناد» — the server's part (supabase/esign/001 holds the rules and the records).
// Actions (POST JSON, signed-in user):
//   evidence {documentId}          the evidence package of a document the caller may see: the document, every version
//                                  with its content and SHA-256, the signers and signatures, the document's events with
//                                  their chain hashes, the whole chain's check and head — sealed with the system's
//                                  Ed25519 key when ESIGN_SEAL_KEY is set (seal.ts)
//   register_minutes_pdf {minutesId}  after the final PDF of minutes is stored: reads the stored bytes, hashes them and
//                                  binds the hash to the signed version (once; later calls change nothing)
//   seal_key                       the public key of the seal (also kept in esg_settings for the verification page)
import { createClient } from 'npm:@supabase/supabase-js@2'
import { canonical, seal, sealKey, sha256Hex } from './seal.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  const { data: u } = jwt ? await db.auth.getUser(jwt) : { data: null }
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
