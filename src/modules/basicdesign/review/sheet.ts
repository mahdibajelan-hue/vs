/** The comments of a document as a table — the reply sheet and the pages added to a marked-up PDF — in Persian, English or both. */
import type { BdComment } from '../bdFlow'
import type { EngCycleRow, EngDocRow } from '../../execution/epcTypes'
import { ANSWER, byPlace, KIND, labelsOf, MAND, STATUS, type L2 } from './reviewCore'

export type OutLang = 'fa' | 'en' | 'both'
export const say = (l: OutLang, x: L2, sep = ' / ') => (l === 'fa' ? x.fa : l === 'en' ? x.en : `${x.fa}${sep}${x.en}`)
export const HEAD = {
  no: { fa: 'شماره', en: 'No.' }, docNo: { fa: 'شماره مدرک', en: 'Document No.' }, title: { fa: 'عنوان مدرک', en: 'Title' }, rev: { fa: 'ویرایش', en: 'Rev' }, page: { fa: 'صفحه', en: 'Page' }, disc: { fa: 'تخصص', en: 'Discipline' }, kind: { fa: 'نوع کامنت', en: 'Type' },
  level: { fa: 'درجه', en: 'Level' }, body: { fa: 'متن کامنت', en: 'Comment' }, by: { fa: 'بررسی‌کننده', en: 'Reviewer' }, answer: { fa: 'پاسخ مشاور', en: 'Consultant reply' }, state: { fa: 'وضعیت بررسی', en: 'Status' }, result: { fa: 'نتیجهٔ نهایی', en: 'Final result' }, owner: { fa: 'مسئول پیگیری', en: 'Follow-up' }, due: { fa: 'مهلت', en: 'Due' },
} satisfies Record<string, L2>
export interface SheetLine { id: string; no: string; docNo: string; title: string; rev: string; page: string; disc: string; kind: string; level: string; mandatory: boolean; body: string; by: string; answer: string; state: string; color: string; result: string; owner: string; due: string }
export function sheetLines(roots: BdComment[], replies: Map<string, BdComment[]>, doc: Pick<EngDocRow, 'docNo' | 'title' | 'discipline' | 'cycles'>, lang: OutLang, date: (iso: string) => string, digits: (t: string) => string): SheetLine[] {
  // two languages in a narrow column: one under the other
  const two = (x: L2) => say(lang, x, '\n')
  const names = labelsOf(roots), revOf = (id: string) => doc.cycles.find((c: EngCycleRow) => c.id === id)?.rev ?? ''
  return [...roots].sort(byPlace).map((c) => {
    const rs = (replies.get(c.id) ?? []).filter((r) => r.sentAt), said = rs.filter((r) => r.side === 'designer'), back = rs.filter((r) => r.side === 'employer')
    return {
      id: c.id, no: names.get(c.id) ?? '', docNo: doc.docNo, title: doc.title, rev: revOf(c.cycleId), page: c.page ? digits(String(c.page)) : two({ fa: 'کل مدرک', en: 'General' }), disc: c.discipline || doc.discipline, kind: two(KIND[c.kind]), level: two(MAND[`${c.mandatory}`]), mandatory: c.mandatory,
      body: [c.topic && `${c.topic}:`, c.body, c.stdRef && `(${c.stdRef})`].filter(Boolean).join(' '), by: c.authorName,
      answer: said.map((r) => [r.answerAct && say(lang, ANSWER[r.answerAct]), r.body].filter(Boolean).join(' — ')).join('\n'), state: two(STATUS[c.status]), color: STATUS[c.status].color,
      result: c.status === 'waived' ? c.waiveReason : back.length ? back[back.length - 1].body : c.status === 'closed' ? say(lang, { fa: 'پذیرفته شد', en: 'Accepted' }) : '', owner: c.ownerName, due: c.dueOn ? date(c.dueOn) : '',
    }
  })
}
