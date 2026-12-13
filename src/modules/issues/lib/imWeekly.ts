import { formatJalali } from '../../../lib/jalali'
import { IM_PRIORITY_LABEL_FA, type ImIssue } from '../types'
import { IM_STAGE_LABEL_FA, dayDiff, effectiveDue, isActiveIssue, priorityRank, stageOf } from './imModel'
import type { ImDecision } from './imDecisions'
import { PERSON_STATE_FA, STATE_COLOR, tickRowsHtml, type PersonRow, type PersonState } from './imPeople'

/** One project's week, for the weekly progress meeting. */
export interface WeekProject {
  id: string; name: string
  open: number; created: ImIssue[]; closed: ImIssue[]
  overdue: { issue: ImIssue; late: number }[]
  noPursuer: ImIssue[]
  decisions: { d: ImDecision; late: number }[]
}
export interface WeekReport { from: string; to: string; projects: WeekProject[]; totals: { open: number; created: number; closed: number; overdue: number; critical: number; decisions: number; noPursuer: number } }

const inWeek = (iso: string | null | undefined, from: string, to: string) => !!iso && iso.slice(0, 10) >= from && iso.slice(0, 10) <= to

/** The last seven days up to `today`, per project, most pressing first. Pure: tested in issuesV2.test.mjs. */
export function weeklyReport(issues: ImIssue[], decisions: ImDecision[], projects: { id: string; name: string }[], today: string): WeekReport {
  const from = new Date(Date.parse(`${today}T12:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10)
  const out: WeekProject[] = []
  for (const p of projects) {
    const mine = issues.filter((i) => i.projectId === p.id)
    const active = mine.filter(isActiveIssue)
    const overdue = active.map((issue) => ({ issue, late: dayDiff(effectiveDue(issue), today) })).filter((x) => x.late > 0)
      .sort((a, b) => priorityRank(b.issue.severity ?? b.issue.priority) - priorityRank(a.issue.severity ?? a.issue.priority) || b.late - a.late)
    const decs = decisions.filter((d) => d.projectId === p.id && d.status === 'pending')
      .map((d) => ({ d, late: d.neededBy ? dayDiff(d.neededBy, today) : 0 })).sort((a, b) => b.late - a.late)
    const wp: WeekProject = {
      id: p.id, name: p.name, open: active.length,
      created: mine.filter((i) => inWeek(i.createdAt, from, today)),
      closed: mine.filter((i) => stageOf(i) === 'closed' && inWeek(i.closedAt, from, today)),
      overdue, noPursuer: active.filter((i) => !i.pursuerId), decisions: decs,
    }
    if (wp.open || wp.created.length || wp.closed.length || wp.decisions.length) out.push(wp)
  }
  out.sort((a, b) => b.overdue.length - a.overdue.length || b.open - a.open)
  const sum = (f: (w: WeekProject) => number) => out.reduce((s, w) => s + f(w), 0)
  return {
    from, to: today, projects: out,
    totals: {
      open: sum((w) => w.open), created: sum((w) => w.created.length), closed: sum((w) => w.closed.length), overdue: sum((w) => w.overdue.length),
      critical: sum((w) => w.overdue.filter((x) => priorityRank(x.issue.severity ?? x.issue.priority) >= 3).length),
      decisions: sum((w) => w.decisions.length), noPursuer: sum((w) => w.noPursuer.length),
    },
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

/** Printable A4 report for the weekly meeting (RTL, self-contained). */
export function weeklyPrintHtml(r: WeekReport, user: (id: string | null | undefined) => string, people?: { rows: PersonRow[]; from: string; days: number }): string {
  const t = r.totals
  const fa = (n: number) => n.toLocaleString('fa-IR')
  const states: PersonState[] = ['doneOnTime', 'doneLate', 'openOk', 'openLate']
  const ppl = people && people.rows.length ? `
    <section class="ppl"><h2>عملکرد افراد در پیگیری مسائل و اقدام‌ها</h2>
    <div class="line">از ${formatJalali(people.from)} تا ${formatJalali(r.to)} · ${states.map((st) => `<span class="key"><i style="background:${STATE_COLOR[st]}"></i>${PERSON_STATE_FA[st]}</span>`).join(' ')}</div>
    <div class="chart">${tickRowsHtml(people.rows, (id) => user(id))}</div>
    <table><thead><tr><th>نام</th><th>مسائل بسته‌شده</th><th>مسائل باز</th><th>اقدام انجام‌شده</th><th>اقدام باز</th><th>معوق</th><th>بیشترین تأخیر</th><th>سهم به‌موقع</th><th>ارزیابی</th></tr></thead><tbody>${people.rows.map((p) => `<tr><td>${esc(user(p.userId))}</td><td>${fa(p.issues.closed)}</td><td>${fa(p.issues.open)}</td><td>${fa(p.tasks.done)}</td><td>${fa(p.tasks.open)}</td><td class="${p.count.openLate ? 'late' : ''}">${fa(p.count.openLate)}</td><td>${p.maxLate ? fa(p.maxLate) + ' روز' : '—'}</td><td><b>${fa(p.onTimePct)}٪</b></td><td>${p.verdict === 'good' ? 'خوب' : p.verdict === 'weak' ? '<b class="late">نیازمند پیگیری</b>' : p.verdict === 'few' ? 'دادهٔ کم' : 'متوسط'}</td></tr>`).join('')}</tbody></table>
    <div class="note">خوب = دست‌کم ۸۰٪ به‌موقع و بدون مورد معوق · نیازمند پیگیری = کمتر از ۵۰٪ به‌موقع یا ۳ مورد معوق و بیشتر · فقط کارهای ثبت‌شده به نام فرد شمرده می‌شود.</div></section>` : ''
  const tile = (n: number, l: string, cls = '') => `<div class="tile ${cls}"><b>${n}</b><span>${l}</span></div>`
  const proj = r.projects.map((w) => `
    <section><h2>${esc(w.name)}</h2>
    <div class="line">${w.open} مسئلهٔ باز · ${w.created.length} جدید این هفته · ${w.closed.length} بسته‌شده این هفته · <b class="${w.overdue.length ? 'late' : ''}">${w.overdue.length} تأخیردار</b>${w.noPursuer.length ? ` · <b class="late">${w.noPursuer.length} بدون مسئول</b>` : ''}</div>
    ${w.overdue.length ? `<h3>تأخیردارها</h3><table><thead><tr><th>شناسه</th><th>عنوان</th><th>شدت</th><th>مرحله</th><th>مسئول انجام</th><th>سررسید</th><th>تأخیر</th></tr></thead><tbody>${w.overdue.map(({ issue: i, late }) => `<tr><td>${esc(i.code ?? '')}</td><td>${esc(i.title)}</td><td>${esc(IM_PRIORITY_LABEL_FA[i.severity ?? i.priority] ?? '')}</td><td>${esc(IM_STAGE_LABEL_FA[stageOf(i)] ?? '')}</td><td>${esc(i.pursuerId ? user(i.pursuerId) : 'بدون مسئول')}</td><td>${formatJalali(effectiveDue(i))}</td><td class="late">${late} روز</td></tr>`).join('')}</tbody></table>` : ''}
    ${w.decisions.length ? `<h3>تصمیم‌های منتظر</h3><table><thead><tr><th>شناسه</th><th>تصمیم</th><th>تصمیم‌گیرنده</th><th>موعد</th><th>وضعیت</th></tr></thead><tbody>${w.decisions.map(({ d, late }) => `<tr><td>${esc(d.code)}</td><td>${esc(d.title)}</td><td>${esc(user(d.deciderId))}</td><td>${d.neededBy ? formatJalali(d.neededBy) : '—'}</td><td class="${late > 0 ? 'late' : ''}">${late > 0 ? `${late} روز گذشته` : 'در مهلت'}</td></tr>`).join('')}</tbody></table>` : ''}
    ${w.created.length ? `<h3>ثبت‌شده در این هفته</h3><ul>${w.created.map((i) => `<li>${esc(i.code ?? '')} — ${esc(i.title)} (${esc(i.pursuerId ? user(i.pursuerId) : 'بدون مسئول')})</li>`).join('')}</ul>` : ''}
    ${w.closed.length ? `<h3>بسته‌شده در این هفته</h3><ul>${w.closed.map((i) => `<li>${esc(i.code ?? '')} — ${esc(i.title)}</li>`).join('')}</ul>` : ''}
    </section>`).join('')
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش هفتگی موانع و اقدامات</title><style>
body{font-family:Vazirmatn,Tahoma,sans-serif;margin:24px;color:#111;font-size:12px;line-height:1.8}h1{font-size:20px;margin:0}h2{font-size:15px;margin:18px 0 4px;border-bottom:2px solid #111;padding-bottom:3px}h3{font-size:12.5px;margin:10px 0 4px}
.sub{color:#555;margin-bottom:12px}.tiles{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-bottom:6px}.tile{border:1px solid #cbd5e1;border-radius:6px;padding:6px;text-align:center}.tile b{display:block;font-size:18px}.tile span{font-size:10.5px;color:#444}.tile.bad b{color:#b91c1c}
table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:right;vertical-align:top}th{background:#e2e8f0}.late{color:#b91c1c;font-weight:700}ul{margin:0;padding-inline-start:18px}
.line{color:#333}.ppl{background:#F0EFEB;color:#58402E;border-radius:14px;padding:10px 14px;margin-top:12px}.ppl h2{border-color:#58402E}.key{display:inline-flex;align-items:center;gap:4px;margin-inline-end:10px}.key i{width:9px;height:9px;border-radius:2px;display:inline-block}.chart svg{width:100%;height:auto}.note{font-size:10px;color:#7a6a5c;margin-top:4px}.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:28px}.sign div{border-top:1px solid #999;padding-top:4px;text-align:center;color:#555}
@media print{body{margin:10mm}section{break-inside:avoid-page}thead{display:table-header-group}tr{break-inside:avoid}}</style></head><body>
<h1>گزارش هفتگی موانع و اقدامات</h1>
<div class="sub">از ${formatJalali(r.from)} تا ${formatJalali(r.to)} · ${r.projects.length} پروژه</div>
<div class="tiles">${tile(t.open, 'مسئلهٔ باز')}${tile(t.created, 'جدید این هفته')}${tile(t.closed, 'بسته‌شده این هفته')}${tile(t.overdue, 'تأخیردار', t.overdue ? 'bad' : '')}${tile(t.critical, 'تأخیردار با شدت بالا', t.critical ? 'bad' : '')}${tile(t.decisions, 'تصمیم منتظر')}${tile(t.noPursuer, 'بدون مسئول', t.noPursuer ? 'bad' : '')}</div>
${ppl}
${proj || '<p>در این بازه موردی نیست.</p>'}
<div class="sign"><div>تهیه‌کننده</div><div>مدیر پروژه</div><div>مجری طرح</div></div>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`
}
