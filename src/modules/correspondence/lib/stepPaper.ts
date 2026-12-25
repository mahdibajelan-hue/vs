import { supabase } from '../../../lib/supabaseClient'
import { sha256Hex } from '../../../lib/esign'
import { loadMySignature } from '../../../lib/userSignature'
import { explainCor } from '../store/useCorStore'
import { paperPdfBlob } from '../../office/lib/paperShell'
import { corLetterHtml, letterUrl } from './letterPaper'
import { DEFAULT_LAYOUT, toLayout } from './model'

export type StepModule = `${'bd' | 'dd'}_${'pack' | 'remind' | 'release'}`
interface Raw { project_id: string; no: string; letter_date: string; code: string; check: string; to: string; subject: string; body: string; from_name: string; from_title: string; follow_no: string | null; docs: { no: string; title: string; rev: string }[] }

/** Makes the paper of a letter that went out with a step of design, and files it. The number is already given, so a failure here is only a missing file: it can be made again from the letter itself. Returns the reason, or null. */
export async function fileStepPaper(module: StepModule, id: string, project: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc('cor_source_paper', { p_module: module, p_source: id })
    if (error) return explainCor(error.message)
    const l = data as Raw | null
    if (!l) return null // it has its file, or it is a letter written before
    const [t, sign] = await Promise.all([supabase.from('cor_templates').select('layout,is_default').order('is_default', { ascending: false }).order('name').limit(1), loadMySignature()])
    const layout = t.data?.[0] ? toLayout(t.data[0].layout) : DEFAULT_LAYOUT
    // the greeting stands in the letterhead's own words; a text that begins with one says it twice
    const body = l.body.replace(/^\s*با سلام و احترام[؛،.:\s]*/, '')
    const pdf = await paperPdfBlob(corLetterHtml({ status: 'issued', no: l.no, letterDate: l.letter_date, toHonor: '', toName: l.to, toTitle: '', toOrg: '', fromName: l.from_name, fromTitle: l.from_title, subject: l.subject, body, cc: '', attachNote: l.docs.length ? `${l.docs.length.toLocaleString('fa-IR', { useGrouping: false })} مدرک` : '', attachments: [], urgent: false, secret: false, followNo: l.follow_no ?? undefined, docs: l.docs }, layout, { project, url: letterUrl(l.code, l.check), sign, mode: 'pdf' }), { title: `${l.no} — ${l.subject}`, subject: l.subject })
    const path = `${l.project_id}/${crypto.randomUUID()}.pdf`
    const up = await supabase.storage.from('bd-files').upload(path, new File([pdf], 'letter.pdf', { type: 'application/pdf' }), { contentType: 'application/pdf' })
    if (up.error) return up.error.message
    const r = await supabase.rpc('cor_source_file', { p_module: module, p_source: id, p_file: path, p_sha: await sha256Hex(await pdf.arrayBuffer()) })
    return r.error ? explainCor(r.error.message) : null
  } catch (e) { return e instanceof Error ? e.message : 'فایل نامه ساخته نشد.' }
}
