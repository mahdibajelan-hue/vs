import { formatJalali } from '../../../lib/jalali'
import { reportPaperHtml } from '../../../lib/reportPaper'
import { IM_PRIORITY_LABEL_FA, type ImIssue } from '../types'
import { IM_STAGE_LABEL_FA, effectiveDue, stageOf } from './imModel'
import { PERSON_STATE_FA, type PersonRow, type PersonState } from './imPeople'
import type { WeekReport } from './imWeekly'
import { PERSON_COLOR, SEV_COLOR, WC, flowSvg, legendHtml, openBySeverity, peopleBarsSvg, ranking, severityDonutSvg, weeklyFlow } from './imWeeklyCharts'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

/** Printable A4 report for the weekly meeting: company header, KPI tiles, the dashboard charts, the people board,
 * then each project's late issues and waiting decisions (RTL, the app's font). */
export function weeklyPrintHtml(r: WeekReport, user: (id: string | null | undefined) => string, people?: { rows: PersonRow[]; from: string; days: number }, all?: ImIssue[]): string {
  const t = r.totals
  const fa = (n: number) => n.toLocaleString('fa-IR')
  const issues = all ?? []
  const flow = weeklyFlow(issues, r.to)
  const sev = openBySeverity(issues)
  const states: PersonState[] = ['doneOnTime', 'doneLate', 'openOk', 'openLate']
  const rank = people ? ranking(people.rows) : []
  const tile = (n: number, l: string, c: string, bad = false) => `<div class="tile${bad && n ? ' bad' : ''}" style="--c:${c}"><b>${fa(n)}</b><span>${l}</span></div>`
  const charts = `
    <div class="grid2">
      <div class="rp-card"><h3>روند هفتگی: ثبت‌شده، بسته‌شده و مسائل باز</h3><div class="keys">${legendHtml([[WC.created, 'ثبت‌شده'], [WC.closed, 'بسته‌شده'], [WC.backlog, 'باز در پایان هفته']])}</div>${flowSvg(flow)}</div>
      <div class="rp-card"><h3>مسائل باز به تفکیک شدت</h3><div class="donut">${severityDonutSvg(sev)}<div class="keys col">${sev.map((p) => `<span class="wk-key"><i style="background:${SEV_COLOR[p.k]}"></i>${IM_PRIORITY_LABEL_FA[p.k]}<b>${fa(p.n)}</b></span>`).join('')}</div></div></div>
    </div>`
  const ppl = people && people.rows.length ? `
    <div class="rp-card"><h3>مقایسهٔ افراد در پیگیری مسائل و اقدام‌ها · ${fa(people.days)} روز اخیر</h3><div class="keys">${legendHtml(states.map((k) => [PERSON_COLOR[k], PERSON_STATE_FA[k]] as [string, string]))}</div>${peopleBarsSvg(people.rows, (id) => user(id), 14)}</div>
    ${rank.length ? `<div class="rp-card"><h3>جدول رتبه‌بندی به‌موقع‌بودن</h3><table><thead><tr><th class="num">رتبه</th><th>نام</th><th class="num">سهم به‌موقع</th><th class="num">انجام‌شده</th><th class="num">باز</th><th class="num">معوق</th><th class="num">بیشترین تأخیر</th></tr></thead><tbody>${rank.map((p, i) => `<tr><td class="num">${i < 3 ? ['🥇', '🥈', '🥉'][i] : fa(i + 1)}</td><td><b>${esc(user(p.userId))}</b></td><td class="num"><span class="pct" style="--p:${p.onTimePct}%">${fa(p.onTimePct)}٪</span></td><td class="num">${fa(p.count.doneOnTime + p.count.doneLate)}</td><td class="num">${fa(p.count.openOk + p.count.openLate)}</td><td class="num ${p.count.openLate ? 'late' : ''}">${fa(p.count.openLate)}</td><td class="num">${p.maxLate ? fa(p.maxLate) + ' روز' : '—'}</td></tr>`).join('')}</tbody></table><p class="note">سهم به‌موقع = کارهای انجام‌شده در مهلت و کارهای بازِ هنوز در مهلت، بر کل کارهای ثبت‌شده به نام فرد. افراد با کمتر از ۳ مورد رتبه‌بندی نمی‌شوند.</p></div>` : ''}` : ''
  const proj = r.projects.map((w) => `
    <section class="rp-card"><h3 class="proj">${esc(w.name)}</h3>
    <div class="line">${fa(w.open)} مسئلهٔ باز · ${fa(w.created.length)} جدید این هفته · ${fa(w.closed.length)} بسته‌شده این هفته · <b class="${w.overdue.length ? 'late' : ''}">${fa(w.overdue.length)} تأخیردار</b>${w.noPursuer.length ? ` · <b class="late">${fa(w.noPursuer.length)} بدون مسئول</b>` : ''}</div>
    ${w.overdue.length ? `<h4>تأخیردارها</h4><table><thead><tr><th>شناسه</th><th>عنوان</th><th>شدت</th><th>مرحله</th><th>مسئول انجام</th><th class="num">سررسید</th><th class="num">تأخیر</th></tr></thead><tbody>${w.overdue.map(({ issue: i, late }) => `<tr><td class="code">${esc(i.code ?? '')}</td><td>${esc(i.title)}</td><td>${esc(IM_PRIORITY_LABEL_FA[i.severity ?? i.priority] ?? '')}</td><td>${esc(IM_STAGE_LABEL_FA[stageOf(i)] ?? '')}</td><td>${esc(i.pursuerId ? user(i.pursuerId) : 'بدون مسئول')}</td><td class="num">${formatJalali(effectiveDue(i))}</td><td class="num late">${fa(late)} روز</td></tr>`).join('')}</tbody></table>` : ''}
    ${w.decisions.length ? `<h4>تصمیم‌های منتظر</h4><table><thead><tr><th>شناسه</th><th>تصمیم</th><th>تصمیم‌گیرنده</th><th class="num">موعد</th><th class="num">وضعیت</th></tr></thead><tbody>${w.decisions.map(({ d, late }) => `<tr><td class="code">${esc(d.code)}</td><td>${esc(d.title)}</td><td>${esc(user(d.deciderId))}</td><td class="num">${d.neededBy ? formatJalali(d.neededBy) : '—'}</td><td class="num ${late > 0 ? 'late' : ''}">${late > 0 ? `${fa(late)} روز گذشته` : 'در مهلت'}</td></tr>`).join('')}</tbody></table>` : ''}
    ${w.created.length ? `<h4>ثبت‌شده در این هفته</h4><ul>${w.created.map((i) => `<li>${esc(i.code ?? '')} — ${esc(i.title)} (${esc(i.pursuerId ? user(i.pursuerId) : 'بدون مسئول')})</li>`).join('')}</ul>` : ''}
    ${w.closed.length ? `<h4>بسته‌شده در این هفته</h4><ul>${w.closed.map((i) => `<li>${esc(i.code ?? '')} — ${esc(i.title)}</li>`).join('')}</ul>` : ''}
    </section>`).join('')
  const css = `
.rp-tiles{display:grid;grid-template-columns:repeat(7,1fr);gap:2.4mm;margin:2mm 0 4mm}.tile{border:1px solid var(--line);border-radius:3mm;padding:2.6mm 2mm 2mm;text-align:center;border-top:3px solid var(--c)}.tile b{display:block;font-size:17pt;font-weight:900;line-height:1.15;color:var(--navy)}.tile span{font-size:8.2pt;color:var(--muted)}.tile.bad b{color:var(--bad)}
.rp-card{border:1px solid var(--line);border-radius:3.5mm;padding:3mm 4mm;margin-bottom:4mm;break-inside:avoid}.rp-card h3{margin:0 0 1.5mm;font-size:11pt;font-weight:800;color:var(--navy)}.rp-card h3.proj{font-size:12.5pt}.rp-card h4{margin:3mm 0 1mm;font-size:9.6pt}
.grid2{display:grid;grid-template-columns:1.7fr 1fr;gap:4mm}.donut{display:flex;align-items:center;gap:4mm;justify-content:center}
.keys{display:flex;flex-wrap:wrap;gap:1mm 4mm;margin-bottom:2mm;font-size:8.4pt;color:var(--muted)}.keys.col{flex-direction:column}.wk-key{display:inline-flex;align-items:center;gap:1.4mm}.wk-key i{width:3mm;height:3mm;border-radius:1mm;display:inline-block}.wk-key b{margin-inline-start:2mm;color:var(--ink)}
.pct{display:inline-block;min-width:16mm;padding:0 2mm;border-radius:99px;background:linear-gradient(90deg,#d1fae5 var(--p),#f1f5f9 var(--p));font-weight:800}
.note{font-size:8pt;color:var(--muted);margin:1.5mm 0 0}.line{color:var(--muted)}ul{margin:0;padding-inline-start:5mm}
.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:10mm;margin-top:10mm}.sign div{border-top:1px solid #8b90a5;padding-top:1.5mm;text-align:center;color:var(--muted)}`
  return reportPaperHtml({
    title: 'گزارش هفتگی موانع و اقدامات',
    projectId: r.projects.length === 1 ? r.projects[0].id : undefined,
    project: r.projects.length === 1 ? r.projects[0].name : `${fa(r.projects.length)} پروژه`,
    meta: [['از', formatJalali(r.from)], ['تا', formatJalali(r.to)]],
    css,
    body: `<div class="rp-tiles">${tile(t.open, 'مسئلهٔ باز', '#6366f1')}${tile(t.created, 'جدید این هفته', '#0ea5e9')}${tile(t.closed, 'بسته‌شده این هفته', '#10b981')}${tile(t.overdue, 'تأخیردار', '#ef4444', true)}${tile(t.critical, 'تأخیردار با شدت بالا', '#dc2626', true)}${tile(t.decisions, 'تصمیم منتظر', '#f59e0b')}${tile(t.noPursuer, 'بدون مسئول', '#a855f7', true)}</div>
${issues.length ? charts : ''}${ppl}${proj || '<p>در این بازه موردی نیست.</p>'}
<div class="sign"><div>تهیه‌کننده</div><div>مدیر پروژه</div><div>مجری طرح</div></div>`,
  })
}
