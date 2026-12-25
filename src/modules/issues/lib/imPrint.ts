import { formatJalali } from '../../../lib/jalali'
import { IM_PRIORITY_LABEL_FA, type ImIssue } from '../types'
import { IM_STAGE_LABEL_FA, dayDiff, effectiveDue, stageOf } from './imModel'
import { openPrintDocument } from '../../../lib/printWindow'
import { reportPaperHtml } from '../../../lib/reportPaper'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

export interface PrintCtx { project: (id: string) => string; user: (id: string | null | undefined) => string; today: string; filterSummary: string[]; title?: string }

/** The printed register of the issues matching the current filters: company header, the project once at the top (the
 * column goes when every row is the same project), the app's font. */
export function issuesPrintHtml(list: ImIssue[], ctx: PrintCtx): string {
  const projects = [...new Set(list.map((i) => i.projectId))]
  const one = projects.length === 1
  const fa = (n: number) => n.toLocaleString('fa-IR')
  const rows = list.map((i, n) => {
    const due = effectiveDue(i)
    const late = dayDiff(due, ctx.today)
    const closed = stageOf(i) === 'closed'
    const delay = closed ? '<span class="ok">بسته‌شده</span>' : late > 0 ? `<span class="late">${fa(late)} روز تأخیر</span>` : `${fa(-late)} روز مانده`
    const sev = i.severity ?? i.priority
    return `<tr><td class="num">${fa(n + 1)}</td><td class="code">${esc(i.code ?? '')}</td><td><b>${esc(i.title)}</b></td>${one ? '' : `<td>${esc(ctx.project(i.projectId))}</td>`}<td>${esc(IM_STAGE_LABEL_FA[stageOf(i)] ?? '')}</td><td><span class="chip" style="color:${SEV[sev] ?? '#475569'}">${esc(IM_PRIORITY_LABEL_FA[sev] ?? '')}</span></td><td>${esc(ctx.user(i.pursuerId))}</td><td class="num">${formatJalali(due)}</td><td class="num">${delay}</td></tr>`
  }).join('')
  const open = list.filter((i) => stageOf(i) !== 'closed').length
  const overdue = list.filter((i) => stageOf(i) !== 'closed' && dayDiff(effectiveDue(i), ctx.today) > 0).length
  return reportPaperHtml({
    title: ctx.title ?? 'گزارش مسائل و موانع',
    projectId: one ? projects[0] : undefined,
    project: one ? ctx.project(projects[0]) : projects.length ? `${fa(projects.length)} پروژه` : undefined,
    meta: [['تاریخ تهیه', formatJalali(ctx.today)], ['تعداد', `${fa(list.length)} مسئله`]],
    facts: [`${fa(open)} باز`, `${fa(list.length - open)} بسته`, ...(overdue ? [`!${fa(overdue)} با تأخیر`] : []), ...ctx.filterSummary.filter((x) => !(one && x.startsWith('پروژه:')))],
    body: `<table><thead><tr><th class="num">#</th><th>شناسه</th><th>عنوان مسئله</th>${one ? '' : '<th>پروژه</th>'}<th>مرحله</th><th>شدت</th><th>مسئول انجام</th><th class="num">سررسید</th><th class="num">وضعیت زمانی</th></tr></thead><tbody>${rows}</tbody></table>`,
    landscape: !one,
  })
}

const SEV: Record<string, string> = { critical: '#b91c1c', high: '#c2410c', medium: '#a16207', low: '#475569' }

/** opens the report and, once the app's font has loaded, the print dialog */
export function openPrint(html: string): boolean {
  return openPrintDocument(html, { print: true })
}
