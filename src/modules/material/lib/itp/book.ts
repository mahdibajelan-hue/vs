import { supabase } from '../../../../lib/supabaseClient'
import { formatJalali } from '../../../../lib/jalali'
import type { PaperParty } from '../../../../lib/partyHead'
import { block, esc, fa, facts, paper } from '../control/formPapers'
import { CHAPTERS, DOC_FA, RESULT_FA, STEP_FA, VERDICT_FA, WAIVER_FA, type Dossier, type FileRef } from './model'

const day = (d: string | null | undefined) => (d ? (formatJalali(d.slice(0, 10)) || '').replace(/\d/g, (x) => '۰۱۲۳۴۵۶۷۸۹'[+x]) : '')
const table = (head: string[], rows: string[][]) => (rows.length ? `<table class="mt"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td dir="auto">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<div class="muted">موردی ندارد.</div>')

/** where each file of the book stands: its chapter and a name that tells what it is; the same list makes the index and the ZIP */
export interface BookFile { chapter: number; label: string; file: FileRef; bucket: 'mtl-docs' | 'eng-afd' }
export function bookFiles(d: Dossier): BookFile[] {
  const out: BookFile[] = [], put = (chapter: number, label: string, files: FileRef[], bucket: BookFile['bucket'] = 'mtl-docs') => files.forEach((file) => out.push({ chapter, label, file, bucket }))
  for (const x of d.docs) { if (x.need === 'na') continue; if (x.files.length) put(x.chapter, x.title, [x.files[x.files.length - 1]]); else if (x.link) put(x.chapter, `${x.title} ${x.link.no}`, [{ path: x.link.path, name: x.link.name }], 'eng-afd') }
  for (const i of d.itps) if (i.status === 'approved' || i.status === 'superseded') put(3, `${i.kind} Rev.${i.rev}`, i.files)
  for (const v of d.visits) if (v.status !== 'cancelled') { put(5, `${v.req_no} درخواست`, v.attachments); put(5, `${v.req_no} گزارش ${v.report_no}`, v.report_files); put(6, `${v.req_no} تحلیل`, v.cover_files) }
  for (const r of d.remarks) { put(7, `${r.code ?? 'کامنت'} ${r.item_no ?? ''}`, r.files); put(7, `${r.code ?? 'کامنت'} پاسخ`, r.answer_files) }
  for (const w of d.waivers) put(7, `Waiver ایستگاه ${w.item_no}`, w.files)
  for (const r of d.releases) if (r.status === 'confirmed') put(8, r.note_no, r.files)
  for (const s of d.shipments) if (s.doc) put(9, `محموله ${s.no}`, [{ path: s.doc, name: s.doc.split('/').pop()!.replace(/^[0-9a-f-]{36}-/, '') }])
  // a photo that went with the report and with its NCR is one file
  const seen = new Set<string>()
  return out.filter((x) => { const k = `${x.chapter}|${x.file.path}`; if (seen.has(k)) return false; seen.add(k); return true }).sort((a, b) => a.chapter - b.chapter)
}

/** the printed book: every chapter with its records, and the list of the files that go with it */
export function bookHtml(d: Dossier, x: { project: string; parties: PaperParty[] }): string {
  const plan = d.itps.find((i) => i.status === 'approved'), files = bookFiles(d), title = new Map(d.itps.flatMap((i) => i.points).map((p) => [p.id, p]))
  const list = (c: number) => { const f = files.filter((y) => y.chapter === c); return f.length ? `<div class="muted">پیوست‌ها: ${f.map((y) => `${esc(y.label)} (<bdi>${esc(y.file.name)}</bdi>)`).join('؛ ')}</div>` : '' }
  const papers = (c: number) => table(['مدرک', 'وضعیت', 'نسخه', 'تأییدکننده'], d.docs.filter((y) => y.chapter === c).map((y) => [y.title, y.need === 'na' ? `نامربوط: ${y.na_reason}` : `${DOC_FA[y.status].label}${y.need === 'optional' ? ' (اختیاری)' : ''}`, y.link ? `${y.link.no} Rev.${y.link.rev}` : y.files.at(-1)?.rev || (y.files.length ? fa(y.files.length) : ''), y.decided_name]))
  const status = { open: 'باز', passed: 'گذشته', waived: 'با Waiver', rejected: 'مردود' }
  const chapter = (n: number, body: string) => block(`فصل ${fa(n)} — ${CHAPTERS[n]}`, body)
  return paper({
    title: 'کتاب نهایی کالا (Final Book)', no: `${d.code}${d.book_rev ? ` · Rev.${d.book_rev}` : ''}`, date: d.book_closed_at?.slice(0, 10) ?? null, project: x.project, parties: x.parties, attach: files.length > 0, css: ' .mt td, .mt th { font-size: 8pt; } .blk { break-inside: auto; }',
    body: [
      `<div class="muted">${d.book_locked ? `تحویل‌شده توسط ${esc(d.book_closed_name)} در ${esc(day(d.book_closed_at))}` : `پیش‌نمایش؛ ${fa(d.percent)}٪ کامل و هنوز تحویل نشده است`}</div>`,
      chapter(1, facts([['کالا', d.title], ['شمارهٔ سفارش', d.po_number], ['سازنده', d.manufacturer], ['محل ساخت', d.place], ['سریال یا Tag', d.serial], ['شمارهٔ ذوب', d.heat_no], ['مقدار', `${fa(d.qty)} ${d.unit}`], ['مقدار ترخیص‌شده', `${fa(d.released)} ${d.unit}`]])),
      chapter(2, papers(2) + list(2)),
      chapter(3, table(['ویرایش', 'شماره', 'تهیه', 'تأیید فنی', 'تصویب', 'مرجع', 'علت تغییر'], d.itps.filter((i) => i.approved_at).map((i) => [`${i.kind} ${i.rev}`, i.doc_no, i.prepared_name, i.reviewed_name, `${i.approved_name} ${day(i.approved_at)}`, [i.authority, i.approval_ref].filter(Boolean).join(' '), i.change_note])) + list(3)),
      chapter(4, papers(4) + list(4)),
      chapter(5, (plan ? table(['ایستگاه', 'فعالیت', 'M / C / T', 'نتیجه', 'تاریخ'], plan.points.filter((p) => p.rule).map((p) => [p.no, p.title, `${p.m || '–'} / ${p.c || '–'} / ${p.t || '–'}`, status[p.status], day(p.done_at)])) : '') + table(['درخواست', 'ایستگاه‌ها', 'بازرس', 'گزارش', 'نتیجه'], [...d.visits].reverse().filter((v) => v.status !== 'cancelled').map((v) => [v.req_no, v.point_ids.map((id) => title.get(id)?.no ?? '').join('، '), [v.inspector, v.agency].filter(Boolean).join(' / ') || 'بررسی مدارک', `${v.report_no} ${day(v.visited_on ?? v.report_on)}`, v.results.map((r) => `${title.get(r.point)?.no ?? ''}: ${RESULT_FA[r.result].label}${r.note ? ` (${r.note})` : ''}`).join('؛ ')])) + list(5)),
      chapter(6, table(['درخواست', 'تحلیل مشاور', 'نظر', 'تصمیم'], [...d.visits].reverse().filter((v) => v.analysis.summary).map((v) => [v.req_no, `${v.analysis.summary} — ${v.analysed_name} ${day(v.analysis_on)}`, v.analysis.verdict ? VERDICT_FA[v.analysis.verdict].label : '', v.decision ? `${VERDICT_FA[v.decision].label}${v.decision_note ? `: ${v.decision_note}` : ''} — ${v.decided_name} ${day(v.decided_at)}` : ''])) + list(6)),
      chapter(7, table(['شماره', 'ایستگاه', 'شرح', 'پاسخ پیمانکار', 'نتیجه'], [...d.remarks].reverse().map((r) => [r.code ?? 'کامنت', r.item_no ?? '', r.body, r.answer, r.status === 'closed' ? `${r.close_note} (${r.closed_name} ${day(r.closed_at)})` : 'باز'])) + (d.waivers.length ? table(['Waiver ایستگاه', 'دلیل', 'مشاور', 'مدیر پروژهٔ کارفرما', 'وضعیت'], d.waivers.map((w) => [w.item_no, w.reason, `${w.consultant_note} ${w.consultant_name} ${day(w.consultant_at)}`, `${w.manager_note} ${w.manager_name} ${day(w.manager_at)}`, WAIVER_FA[w.status].label])) : '') + list(7)),
      chapter(8, table(['شماره', 'مقدار', 'بازرس', 'تأیید مشاور'], d.releases.filter((r) => r.status === 'confirmed').map((r) => [r.note_no, `${fa(r.qty)} ${d.unit}`, `${r.issued_name} ${day(r.issued_at)}`, `${r.decided_name} ${day(r.decided_at)}`])) + list(8)),
      chapter(9, papers(9) + (d.shipments.length ? table(['محموله', 'تاریخ', 'مقدار'], d.shipments.map((s) => [s.no, day(s.on), `${fa(s.qty)} ${d.unit}`])) : '') + list(9)),
      ...[10, 11].map((c) => chapter(c, papers(c) + list(c))), ...(d.docs.some((y) => y.chapter === 12) ? [chapter(12, papers(12) + list(12))] : []),
      block('سوابق پرونده', table(['زمان', 'اقدام', 'ایستگاه', 'شخص', 'توضیح'], [...d.log].reverse().map((l) => [day(l.at), STEP_FA[l.step] ?? l.step, l.item_no ?? '', l.name, l.note]))),
    ].join(''),
  })
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90)
/** one ZIP: the book to print, a list with the fingerprint of each file, and the files in their chapters */
export async function bookZip(d: Dossier, x: { project: string; parties: PaperParty[] }, onStep: (done: number, all: number) => void): Promise<{ blob: Blob; missing: string[] }> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip(), files = bookFiles(d), missing: string[] = [], rows = [['chapter', 'title', 'file', 'sha256', 'bytes']], used = new Set<string>()
  let done = 0
  const one = async (f: BookFile) => {
    const { data } = await supabase.storage.from(f.bucket).download(f.file.path)
    if (data) {
      const buf = await data.arrayBuffer(), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('')
      const base = `${String(f.chapter).padStart(2, '0')} ${safe(CHAPTERS[f.chapter])}/${safe(f.label)} - ${safe(f.file.name)}`
      let name = base, k = 2; while (used.has(name)) name = base.replace(/(\.[^.]*)?$/, (e) => ` (${k++})${e}`)
      used.add(name); zip.file(name, buf); rows.push([String(f.chapter), f.label, name, hash, String(buf.byteLength)])
    } else missing.push(`${f.label}: ${f.file.name}`)
    onStep(++done, files.length)
  }
  // four at a time: quick on a good line, gentle on a poor one
  const queue = [...files]
  await Promise.all(Array.from({ length: 4 }, async () => { for (let f = queue.shift(); f; f = queue.shift()) await one(f) }))
  zip.file('00 Final Book.html', bookHtml(d, x))
  zip.file('00 files.csv', `\uFEFF${[rows[0], ...rows.slice(1).sort((a, b) => a[2].localeCompare(b[2]))].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\r\n')}`)
  return { blob: await zip.generateAsync({ type: 'blob' }), missing }
}
