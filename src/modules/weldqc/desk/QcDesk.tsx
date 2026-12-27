import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { ScanSearch } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Section, type Todo, type Tone } from '../../../components/common/works/WorksFrame'
import { fa, faCount } from '../../../lib/faNum'
import { todayTehran } from '../../../lib/today'
import { coveredKm } from '../../testing/lib/htCore'
import { useTestingStore } from '../../testing/store/useTestingStore'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { isQcRelated } from '../../execution/lib/formCatalog'
import { nonconformities } from '../../execution/lib/nonconformity'
import { useCapa } from '../lib/useCapa'
import { ESCALATE_FA } from '../lib/capa'
import { coatOf, useQc } from '../lib/useQc'
import { repairAnalysis } from '../lib/analytics'
import type { QcTab } from '../WeldQcApp'

export type Gate = 'weld' | 'coating' | 'linecoat' | 'pretest' | 'station' | 'ncr' | 'capa' | 'forms'
type Info = { marks: { key: Gate; at: Point }[] }
interface G { key: Gate; tab: QcTab; name: string; ok: number; bad: number; late: number; text: string; tone: Tone; /** done of all, for the list of slow gates */ share: [number, number, string] | null }
const p1 = (v: number) => `${fa(Math.round(v * 10) / 10, 1)}٪`

/** The quality of the project on a computer (THE GATES): every stream of inspection is a gate a pipe passes through, lit as far as its work is accepted. */
export function QcDesk({ projectId, project, sections: areas, tab, record, go, onHome, ready, message, actions, charts, children }: {
  projectId: string | null; project: string; /** the areas this project has, each with its first page */ sections: { k: string; label: string; tab: QcTab }[]; tab: QcTab; /** the file of a weld is open */ record: boolean; go: (t: QcTab, filter?: string) => void; onHome: () => void; /** the welds and the reports are read */ ready: boolean; message: ReactNode; actions: ReactNode; charts: ReactNode; children: ReactNode
}) {
  const qc = useQc(), capa = useCapa(), ht = useTestingStore(), epc = useEpcStore(), ex = useExecutionStore(), today = todayTehran()
  useEffect(() => { if (!epc.loaded) void useEpcStore.getState().fetchAll() }, [epc.loaded])
  const has = useCallback((k: string) => areas.some((a) => a.k === k), [areas])
  const m = useMemo(() => {
    const rows = qc.rows, n = (...s: string[]) => rows.filter((r) => s.includes(r.state)).length
    const ok = n('accepted', 'site_ok'), due = n('repair_due', 'reshoot', 'site_open'), cut = n('cut_out'), toRead = n('quality', 'interpret'), toSign = n('to_sign'), shot = [...qc.last.values()].filter((e) => e.round === 0).length
    const ra = repairAnalysis({ evals: qc.qEvals, defects: qc.qDefects, repairs: qc.qRepairs, monthOf: (x) => x.slice(0, 7) })
    const jc = coatOf(rows), coated = jc.coated.length, coatBad = jc.bad.length, seen = jc.seen.length, coatOk = seen - coatBad
    const km = coveredKm(ht.coated), holKm = Math.min(km || Infinity, coveredKm(ht.records.filter((r) => r.kind === 'holiday' && r.result === 'pass').map((r) => [r.kmFrom, r.kmTo] as [number, number]))), flaws = ht.defects.filter((d) => d.status === 'open').length
    const pre = ht.packs.filter((p) => p.category === 'pretest'), preOk = pre.filter((p) => p.stage === 'accepted').length, preBad = pre.filter((p) => p.failed).length
    const nc = nonconformities(epc.ncrs.filter((x) => x.projectId === projectId), epc.findings.filter((x) => x.projectId === projectId)), ncOpen = nc.filter((x) => !x.closedAt), ncLate = ncOpen.filter((x) => x.dueDate && x.dueDate < today).length
    const cases = capa.cases.filter((x) => x.c.status !== 'void'), live = cases.filter((x) => x.c.status !== 'closed'), late = live.filter((x) => x.late.late).sort((a, b) => b.late.days - a.late.days)
    const forms = ex.reports.filter((r) => r.projectId === projectId && isQcRelated(r.formKey) && r.status !== 'rejected' && r.status !== 'draft'), waitForms = forms.filter((r) => r.status === 'submitted' || r.status === 'partially_approved').length, back = forms.filter((r) => r.status === 'returned' || r.status === 'incomplete').length
    return { rows, ok, due, cut, toRead, toSign, shot, ra, coated, coatOk, coatBad, seen, km, holKm: Number.isFinite(holKm) ? holKm : 0, flaws, pre, preOk, preBad, nc, ncOpen, ncLate, cases, live, late, forms, waitForms, back, pending: capa.pending.filter((t) => t.mandatory).length }
  }, [qc, ht.coated, ht.records, ht.defects, ht.packs, epc.ncrs, epc.findings, ex.reports, projectId, capa, today])
  const gates = useMemo(() => {
    const r = (a: number, b: number) => (b ? Math.max(0, Math.min(1, a / b)) : 0), out: G[] = [], N = m.rows.length, still = (key: Gate, tab: QcTab, name: string): G => ({ key, tab, name, ok: 0, bad: 0, late: 0, text: 'ثبت نشده', tone: 'still', share: null })
    if (has('weld')) out.push(!N ? still('weld', 'dash', 'جوش و رادیوگرافی') : { key: 'weld', tab: 'dash', name: 'جوش و رادیوگرافی', ok: r(m.ok, N), bad: r(m.due + m.cut, N), late: 0, text: `${fa(m.ok)} از ${fa(N)}`, tone: m.due > N * .1 ? 'bad' : m.due ? 'wait' : m.ok ? 'ok' : 'run', share: [m.ok, N, `${fa(m.ok)} از ${fa(N)}`] })
    if (has('jcoat')) out.push(!m.coated ? still('coating', 'coating', 'پوشش سرجوش') : { key: 'coating', tab: 'coating', name: 'پوشش سرجوش', ok: r(m.coatOk, m.coated), bad: r(m.coatBad, m.coated), late: 0, text: m.seen < m.coated ? `${fa(m.coated - m.seen)} بازرسی‌نشده` : m.coatBad ? `${fa(m.coatBad)} مردود از ${fa(m.seen)}` : `${fa(m.coatOk)} از ${fa(m.coated)}`, tone: m.coatBad || m.seen < m.coated ? 'wait' : 'ok', share: [m.coatOk, m.coated, `${fa(m.coatOk)} از ${fa(m.coated)}`] })
    if (has('lcoat')) out.push(!m.km ? still('linecoat', 'linecoat', 'تست پوشش خط') : { key: 'linecoat', tab: 'linecoat', name: 'تست پوشش خط', ok: r(m.holKm, m.km), bad: m.flaws ? .02 : 0, late: 0, text: `${fa(m.holKm, 1)} از ${fa(m.km, 1)} km`, tone: m.holKm >= m.km - .5 ? 'ok' : 'wait', share: [m.holKm, m.km, `${fa(m.holKm, 1)} از ${fa(m.km, 1)} km`] })
    if (has('pretest')) out.push(!m.pre.length ? still('pretest', 'pretest', 'پیش‌تست قطعات') : { key: 'pretest', tab: 'pretest', name: 'پیش‌تست قطعات', ok: r(m.preOk, m.pre.length), bad: r(m.preBad, m.pre.length), late: 0, text: `${fa(m.preOk)} از ${fa(m.pre.length)}`, tone: m.preBad ? 'bad' : m.preOk === m.pre.length ? 'ok' : 'run', share: [m.preOk, m.pre.length, `${fa(m.preOk)} از ${fa(m.pre.length)}`] })
    if (has('station')) out.push({ ...still('station', 'csqc', 'کنترل کیفیت ایستگاه'), text: 'NDT و ITP', tone: 'run' })
    out.push(!m.nc.length ? { ...still('ncr', 'ncr', 'NCR و عدم انطباق'), ok: 1, text: 'بدون مورد', tone: 'ok' } : { key: 'ncr', tab: 'ncr', name: 'NCR و عدم انطباق', ok: r(m.nc.length - m.ncOpen.length, m.nc.length), bad: r(m.ncOpen.length, m.nc.length), late: m.ncLate, text: m.ncOpen.length ? `${fa(m.ncOpen.length)} باز` : 'همه بسته', tone: m.ncOpen.length ? 'bad' : 'ok', share: [m.nc.length - m.ncOpen.length, m.nc.length, `${fa(m.nc.length - m.ncOpen.length)} بسته از ${fa(m.nc.length)}`] })
    out.push(!m.cases.length ? { ...still('capa', 'capa', 'بهبود کیفیت'), ok: m.pending ? 0 : 1, text: m.pending ? `${fa(m.pending)} بی‌پرونده` : 'بدون پرونده', tone: m.pending ? 'wait' : 'ok' } : { key: 'capa', tab: 'capa', name: 'بهبود کیفیت', ok: r(m.cases.length - m.live.length, m.cases.length), bad: r(m.late.length, m.cases.length), late: m.late.length, text: m.late.length ? `${fa(m.late.length)} دیرکرد` : m.live.length ? `${fa(m.live.length)} در جریان` : 'همه بسته', tone: m.late.length ? 'bad' : m.live.length ? 'run' : 'ok', share: [m.cases.length - m.live.length, m.cases.length, `${fa(m.cases.length - m.live.length)} بسته از ${fa(m.cases.length)}`] })
    const F = m.forms.length, done = F - m.waitForms - m.back
    out.push(!F ? still('forms', 'forms', 'فرم‌های کیفی') : { key: 'forms', tab: 'forms', name: 'فرم‌های کیفی', ok: r(done, F), bad: r(m.back, F), late: 0, text: `${fa(done)} از ${fa(F)}`, tone: m.back ? 'wait' : m.waitForms ? 'run' : 'ok', share: [done, F, `${fa(done)} از ${fa(F)}`] })
    return out
  }, [m, has])
  const data = useMemo(() => ({ gates: gates.map(({ key, ok, bad, late }) => ({ key, ok: Math.round(ok * 1000) / 1000, bad: Math.round(Math.min(bad, 1 - ok) * 1000) / 1000, late })) }), [gates])
  const marks = useCallback((info: Info): Mark[] => info.marks.map((x): Mark => { const g = gates.find((q) => q.key === x.key)!; return { key: g.key, name: g.name, value: g.text, tone: g.tone, x: x.at[0], y: x.at[1], go: () => go(g.tab) } }), [gates, go])

  const gap = m.km - m.holKm, fpy = m.ra.evaluated ? 100 - m.ra.firstRepairPct : null, note = 'هر دروازه یک جریان کیفیت است و لوله از آن می‌گذرد. بخش سبز حلقه یعنی پذیرفته، سرخ یعنی نیازمند تعمیر یا دیرشده و خاموش یعنی هنوز بازرسی نشده. چراغ بالای دروازه مهلت گذشته را نشان می‌دهد.'
  const said = {
    first: fpy != null ? `${fa(Math.round(fpy))}٪ جوش‌ها بار نخست قبول شده‌اند` : m.rows.length ? `${faCount(m.rows.length)} سرجوش هنوز رادیوگرافی نشده` : 'هنوز سرجوشی ثبت نشده است',
    strong: m.late.length && gap <= 5 ? `${faCount(m.late.length)} پروندهٔ اقدام اصلاحی از مهلت گذشته` : gap > .5 ? `${fa(Math.round(gap))} کیلومتر پوشش هنوز آزموده نشده` : m.due ? `${faCount(m.due)} سرجوش منتظر تعمیر یا عکس مجدد است` : m.ncOpen.length ? `${faCount(m.ncOpen.length)} عدم انطباق باز است` : 'مورد باز و دیرشده‌ای نیست', note,
  }
  const strip: Record<string, [string, ('bad' | 'wait')?]> = {
    weld: m.due ? [`${fa(m.due)} منتظر تعمیر یا عکس`, 'bad'] : [`${fa(m.rows.length)} سرجوش`], jcoat: m.coated > m.seen ? [`${fa(m.coated - m.seen)} بازرسی‌نشده`, 'wait'] : [`${fa(m.seen)} بازرسی‌شده`], lcoat: m.flaws ? [`${fa(m.flaws)} عیب باز`, 'bad'] : ['هالیدی و الکتریکی'], pretest: m.preBad ? [`${fa(m.preBad)} مردود`, 'bad'] : m.pre.length ? [`${fa(m.pre.length)} قطعه`] : ['بدون قطعه'],
    station: ['NDT، ITP و قواعد'], ncr: m.ncOpen.length ? [`${fa(m.ncOpen.length)} باز`, 'bad'] : ['بدون مورد باز'], capa: m.late.length ? [`${fa(m.late.length)} پروندهٔ دیرشده`, 'bad'] : m.pending ? [`${fa(m.pending)} الگوی بی‌پرونده`, 'wait'] : [`${fa(m.live.length)} پروندهٔ باز`], forms: m.back ? [`${fa(m.back)} برگشتی`, 'wait'] : m.waitForms ? [`${fa(m.waitForms)} در انتظار بررسی`] : [`${fa(m.forms.length)} فرم`], guide: ['قواعد و معیار'],
  }
  const SHORT: Record<string, string> = { station: 'کیفیت ایستگاه', forms: 'فرم‌ها و گزارش‌ها', capa: 'بهبود کیفیت' }
  const sections = areas.filter((a) => a.k !== 'home').map((a): Section<QcTab> => ({ id: a.tab, label: a.label, short: SHORT[a.k], note: strip[a.k]?.[0], tone: strip[a.k]?.[1], cut: a.k === 'ncr' || a.k === 'forms' }))
  const slow: Row[] = gates.filter((g) => g.share).map((g) => ({ g, v: (g.share![0] / Math.max(1e-9, g.share![1])) * 100 })).sort((a, b) => a.v - b.v).slice(0, 5).map(({ g, v }) => ({ key: g.key, name: g.name, value: v, text: g.share![2], tone: v >= 92 ? 'ok' : v < 50 ? 'bad' : 'wait', go: () => go(g.tab) }))
  const openCase = (id: string) => { go('capa'); setTimeout(() => window.dispatchEvent(new CustomEvent('qc:capa', { detail: { capa: id } })), 60) }
  const todo: Todo[] = [
    ...m.late.map(({ c, late }): Todo & { w: number } => ({ w: 100 + late.days, key: c.id, title: `${c.code}: ${c.title}`, note: `${fa(late.days)} روز دیرکرد در ${late.what}؛ ارجاع به ${ESCALATE_FA[late.level]}`, door: 'باز کردن پرونده', go: () => openCase(c.id) })).slice(0, m.due || m.ncLate ? 2 : 3),
    ...(m.ncLate ? [{ w: 99, key: 'ncl', title: `${faCount(m.ncLate)} NCR از مهلت گذشته`, note: 'تعیین تکلیف یا بستن هر مورد با شواهد', door: 'دیدن NCRها', go: () => go('ncr') }] : []),
    ...(m.due ? [{ w: 98, key: 'due', title: `${faCount(m.due)} سرجوش منتظر تعمیر یا عکس مجدد`, note: m.toRead || m.toSign ? `${m.toRead ? `${faCount(m.toRead)} سرجوش منتظر تفسیر` : ''}${m.toRead && m.toSign ? ' و ' : ''}${m.toSign ? `${faCount(m.toSign)} سرجوش منتظر تأیید بازرس NDT` : ''}` : 'تعمیر ثبت می‌شود و سپس رادیوگرافی دوباره', door: 'دیدن سرجوش‌ها', go: () => go('joints', 'repair_due') }] : []),
    ...(!m.due && m.toRead + m.toSign ? [{ w: 97, key: 'read', title: `${faCount(m.toRead + m.toSign)} سرجوش منتظر تفسیر یا تأیید`, note: 'فیلم رسیده و نتیجه ثبت نشده است', door: 'دیدن سرجوش‌ها', go: () => go('joints') }] : []),
    ...(m.coated > m.seen ? [{ w: 96.5, key: 'jc', title: `${fa(m.coated - m.seen)} سرجوش پوشش‌شده بدون بازرسی`, note: 'آزمون چسبندگی و منفذیابی ثبت نشده است', door: 'دیدن سرجوش‌ها', go: () => go('coating') }] : []),
    ...(gap > .5 ? [{ w: 96, key: 'gap', title: `${fa(gap, 1)} کیلومتر پوشش بدون آزمون هالیدی`, note: 'پیش از پایین‌گذاری لوله آزموده شود', door: 'ثبت آزمون', go: () => go('linecoat') }] : []),
    ...(m.back ? [{ w: 95, key: 'back', title: `${faCount(m.back)} فرم کیفی برگشت خورده`, note: 'اصلاح و ارسال دوباره', door: 'دیدن فرم‌ها', go: () => go('forms') }] : []),
  ].sort((a, b) => b.w - a.w)
  const full = ready && epc.loaded && ht.projectId === projectId && !ht.loading, home = tab === 'home' && !record
  const N = Math.max(1, m.rows.length), closed = m.rows.filter((r) => r.joint?.closed).length
  return (
    <WorksFrame<Info, QcTab> kind="gates" data={data} marks={marks} word="THE GATES" wide={360} label="The Gates، دروازه‌های کنترل کیفیت" icon={ScanSearch} title="کنترل کیفیت" project={project} sections={sections} tab={tab} home={home} onTab={go} onHome={onHome} back="دروازه‌ها"
      said={said} live={full && !message} wait={home && !full && !message} message={message} actions={actions} charts={charts}
      low={<Low columns={[
        ['کدام دروازه کند است؟', 'سهم پذیرفته یا بسته‌شده از کل', slow.length ? <Bars rows={slow} /> : <p>هنوز کاری برای بازرسی ثبت نشده است.</p>],
        ['امروز سراغ کدام برویم؟', '', <Todos list={todo} none="پرونده، سرجوش یا فرمی منتظر شما نیست." />],
        ['جوش‌ها بار نخست قبول می‌شوند؟', 'از زنجیرهٔ رادیوگرافی هر سرجوش', fpy == null ? <p>هنوز نتیجهٔ رادیوگرافی ثبت نشده است.</p> : <Bars rows={[
          { key: 'f', name: 'قبولی بار نخست', value: fpy, text: p1(fpy), tone: fpy >= 90 ? 'ok' : fpy >= 75 ? 'wait' : 'bad', go: () => go('dash') },
          ...(m.ra.succeeded + m.ra.failed ? [{ key: 'r', name: 'تعمیر موفق', value: m.ra.successPct, text: p1(m.ra.successPct), tone: (m.ra.successPct >= 85 ? 'ok' : 'wait') as Tone, go: () => go('repairs') }] : []),
          { key: 's', name: 'رادیوگرافی‌شده', value: (m.shot / N) * 100, text: `${fa(m.shot)} از ${fa(m.rows.length)}`, tone: 'run', go: () => go('joints') },
          { key: 'c', name: 'پروندهٔ بسته', value: (closed / N) * 100, text: `${fa(closed)} از ${fa(m.rows.length)}`, tone: closed / N > .8 ? 'ok' : 'wait', go: () => go('joints') },
        ]} />],
      ]} facts={[['سرجوش', fa(m.rows.length), () => go('joints')], ['نرخ تعمیر نخستین عکس', fpy == null ? '—' : p1(m.ra.firstRepairPct), () => go('dash')], ['برش', fa(m.cut), () => go('joints')], ['عدم انطباق باز', fa(m.ncOpen.length), () => go('ncr')], ['پروندهٔ CAPA باز', fa(m.live.length), () => go('capa')], ...(has('lcoat') ? [['عیب پوشش باز', fa(m.flaws), () => go('linecoat')] as [string, string, () => void]] : [])]} />}>
      {children}
    </WorksFrame>
  )
}
