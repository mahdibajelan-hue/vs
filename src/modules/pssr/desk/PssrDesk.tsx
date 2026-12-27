import { useCallback, useMemo, type ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Todo } from '../../../components/common/works/WorksFrame'
import { fa, faCount } from '../../../lib/faNum'
import { jalaliText } from '../../execution/lib/periods'
import { todayTehran } from '../../../lib/today'
import { useModuleStore } from '../../../store/useModuleStore'
import { STAGE_FA, STAGE_ORDER, type projectReadiness, type SystemStatus } from '../lib/pssrCore'
import { usePssrStore } from '../store/usePssrStore'
import type { PssrSystem } from '../types'

export type PssrTab = 'dash' | 'map' | 'systems' | 'punches' | 'settings'
type Info = { marks: { code: string; at: Point; foot: Point }[]; flare: Point }
const SHOWN = 8, jd = (d: string) => jalaliText(d.slice(0, 10))
const place = (s: PssrSystem) => (s.kmFrom == null ? '' : s.kmTo != null && s.kmTo > s.kmFrom ? `، کیلومتر ${fa(s.kmFrom, 1)} تا ${fa(s.kmTo, 1)}` : `، کیلومتر ${fa(s.kmFrom, 1)}`)

/** Start-up readiness on a computer (THE GAS-IN): from the pipe to the flame, each system a gate with a lamp for every stage it has passed. */
export function PssrDesk({ tab, record, go, open, wait, message, project, statusOf, summary, actions, charts, children }: {
  tab: PssrTab; record: boolean; go: (t: PssrTab) => void; open: (id: string) => void; wait: boolean; message: ReactNode; project: string
  statusOf: Map<string, SystemStatus>; summary: ReturnType<typeof projectReadiness>; actions: ReactNode; charts: ReactNode; children: ReactNode
}) {
  const st = usePssrStore(), adv = st.advisories, today = todayTehran()
  // along the route, a stretch before the station at its end
  const line = useMemo(() => [...st.systems].sort((a, b) => (a.kmFrom ?? 1e9) - (b.kmFrom ?? 1e9) || (a.kmTo ?? 0) - (b.kmTo ?? 0)), [st.systems]), row = line.slice(0, SHOWN)
  const data = useMemo(() => ({ systems: row.map((s) => ({ code: s.code, stage: STAGE_ORDER.indexOf(statusOf.get(s.id)?.stage ?? 'mc') + 1 })) }), [line, statusOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useCallback((info: Info): Mark[] => {
    const all = summary.systems > 0 && summary.live === summary.systems
    const out = info.marks.map((m, i): Mark => { const s = row[i], x = statusOf.get(s.id)!, on = x.stage === 'live'; return { key: s.id, name: `${s.code}${row.length < 5 ? place(s) : ''}`, value: on ? 'تحت گاز' : `${fa(x.readiness)}٪`, note: on ? '' : STAGE_FA[x.stage], tone: on ? 'ok' : x.punches.A.open || x.checks.fail ? 'bad' : 'wait', x: m.foot[0], y: m.foot[1], go: () => open(s.id) } })
    return row.length ? [...out, { key: 'flare', name: 'مشعل', value: all ? 'روشن' : 'خاموش', tone: all ? 'ok' : 'still', x: info.flare[0], y: .7 }] : []
  }, [line, statusOf, summary]) // eslint-disable-line react-hooks/exhaustive-deps

  const shut = line.filter((s) => statusOf.get(s.id)?.stage !== 'live'), openA = st.punches.filter((p) => p.category === 'A' && p.status === 'open'), code = (id: string) => st.systems.find((s) => s.id === id)?.code ?? ''
  const early = line.filter((s) => statusOf.get(s.id)?.stage === 'live' && s.kmFrom != null).map((s) => ({ s, before: line.find((q) => q.id !== s.id && statusOf.get(q.id)?.stage !== 'live' && q.kmTo != null && q.kmTo <= s.kmFrom! + .001) })).filter((x) => x.before)
  const rows: Row[] = shut.map((s) => ({ s, x: statusOf.get(s.id)! })).sort((a, b) => a.x.readiness - b.x.readiness).slice(0, 5).map(({ s, x }) => ({ key: s.id, name: s.code, value: x.readiness, text: `${fa(x.readiness)}٪${x.punches.A.open ? `، ${fa(x.punches.A.open)} پانچ A` : ''}`, tone: x.readiness < 20 ? 'bad' : x.readiness < 100 ? 'wait' : 'ok', go: () => open(s.id) }))
  const next = shut.map((s) => ({ s, x: statusOf.get(s.id)! })).filter(({ x }) => x.stage === 'ready' || x.stage === 'signing' || x.stage === 'rfsu' || x.stage === 'permit')
  const todo: Todo[] = [
    ...[...openA].sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).slice(0, early.length || adv?.packs.length ? 1 : 2).map((p) => ({ key: p.id, title: `پانچ A: ${p.title}`, note: [code(p.systemId), p.owner && `مسئول: ${p.owner}`, p.dueDate && (p.dueDate < today ? `سررسید گذشته، ${jd(p.dueDate)}` : `تا ${jd(p.dueDate)}`)].filter(Boolean).join(' · '), door: 'رفع پانچ', go: () => open(p.systemId) })),
    ...next.map(({ s, x }) => ({ key: s.id, title: `${s.code}: ${STAGE_FA[x.stage]}`, note: x.nextStep ? `نوبت ${x.nextStep.label}` : 'مجوز و چک‌لیست روز تزریق گاز', door: x.nextStep ? 'رفتن به امضا' : 'مجوز گاز', go: () => open(s.id) })),
    ...early.slice(0, 1).map(({ s, before }) => ({ key: `e${s.id}`, title: `توالی گاز ${s.code} با ثبت‌ها نمی‌خواند`, note: `تحت گاز ثبت شده، ولی ${before!.code} که پیش از آن در مسیر است هنوز نیست`, door: 'بررسی', go: () => open(s.id) })),
    ...(adv?.packs.length ? [{ key: 'packs', title: `${fa(adv.packs.length)} بستهٔ آزمون ایستگاه ناتمام`, note: adv.packs.slice(0, 3).map((x) => x.code).join('، '), door: 'آزمایش‌ها', go: () => useModuleStore.getState().enterModule('testing', 'project') }] : []),
    ...shut.filter((s) => !next.some((n) => n.s.id === s.id) && !openA.some((p) => p.systemId === s.id)).map((s) => { const x = statusOf.get(s.id)!; return { key: `c${s.id}`, title: `${fa(x.checks.pending)} بند چک‌لیست بی‌پاسخ در ${s.code}`, note: x.checks.fail ? `${fa(x.checks.fail)} بند رد شده` : STAGE_FA[x.stage], door: 'چک‌لیست', go: () => open(s.id) } }),
  ]
  const others: [string, string, number, string][] = adv ? [['ht', 'هیدروتست باز', adv.ht.length, 'قطعه'], ['docs', 'مدرک تأییدنشده', adv.docs.length, 'مدرک'], ['moc', 'تغییر باز', adv.moc.length, 'مورد'], ['ncr', 'NCR باز', adv.ncr.length, 'مورد'], ['eq', 'نصب ناتمام', adv.equipment.length, 'تجهیز']] : [], top = Math.max(1, ...others.map((o) => o[2]))
  const target = shut.map((s) => s.targetGasIn).filter((d): d is string => !!d).sort()[0]
  const said = !line.length ? { first: 'هنوز سیستمی تعریف نشده است', strong: 'پروژه را به سیستم‌ها تقسیم کنید', note: 'برای هر سیستم چک‌لیست PSSR خودکار ساخته می‌شود.' }
    : { first: `از ${faCount(line.length)} سیستم، ${summary.live ? `${faCount(summary.live)} سیستم` : 'هیچ‌کدام'} تحت گاز ${summary.live ? 'است' : 'نیست'}`, strong: summary.live === line.length ? 'مشعل روشن است' : summary.openA ? `${faCount(summary.openA)} پانچ A شیر را بسته نگه داشته` : next.length ? `${fa(next.length)} سیستم در نوبت امضا یا مجوز گاز` : 'چک‌لیست PSSR هنوز کامل نیست', note: `هر دروازه یک سیستم است و هشت چراغ آن، هشت مرحله از تکمیل مکانیکی تا گاز. مشعل وقتی روشن می‌شود که همهٔ سیستم‌ها تحت گاز باشند.${line.length > SHOWN ? ` ${fa(SHOWN)} سیستم اول مسیر در تصویر است.` : ''}` }
  return (
    <WorksFrame<Info, PssrTab> kind="gas" data={data} marks={marks} word="THE GAS-IN" wide={365} label="The Gas-in، آمادگی راه‌اندازی" icon={ShieldCheck} title="آمادگی راه‌اندازی (PSSR)" project={project} tab={tab} home={tab === 'dash' && !record} onTab={go} onHome={() => go('dash')} back="همهٔ سیستم‌ها"
      sections={[
        { id: 'systems', label: 'سیستم‌ها', note: `${fa(line.length)} سیستم، ${fa(st.checks.length)} بند چک‌لیست` },
        { id: 'punches', label: 'پانچ‌لیست', note: summary.openA ? `${fa(summary.openA)} پانچ A باز` : `${fa(summary.openB + summary.openC)} پانچ باز`, tone: summary.openA ? 'bad' : undefined },
        { id: 'map', label: 'نقشهٔ آمادگی', note: 'روی مسیر' },
        { id: 'settings', label: 'تنظیمات', note: 'زنجیرهٔ امضا', cut: true },
      ]}
      said={said} live={!wait && !message} wait={wait} message={message} actions={actions} charts={charts}
      low={line.length > 0 ? <Low columns={[
        ['چه چیزی شیر را بسته نگه داشته؟', rows.length ? 'سهم شرط‌های RFSU که برآورده شده است' : '', rows.length ? <Bars rows={rows} /> : <p>همهٔ سیستم‌ها تحت گازند.</p>],
        ['امروز سراغ چه برویم؟', '', <Todos list={todo} none="کار بازی در راه‌اندازی نیست." />],
        ['ماژول‌های دیگر چه می‌گویند؟', '', adv ? <Bars rows={others.filter((o) => o[2] > 0 || o[0] !== 'eq').map(([key, name, n, unit]) => ({ key, name, value: (n / top) * 100, text: n ? `${fa(n)} ${unit}` : 'ندارد', tone: n ? (key === 'ht' || key === 'ncr' ? 'bad' : 'wait') : 'ok' }))} /> : <p>{st.adviceError ? 'خوانده نشد؛ پیش از امضا صفحه را تازه کنید.' : 'در حال خواندن…'}</p>],
      ]} facts={[['تحت گاز', `${fa(summary.live)} از ${fa(line.length)}`], ['RFSU صادرشده', `${fa(summary.withRfsu)} از ${fa(line.length)}`], ['میانگین آمادگی', `${fa(summary.avgReadiness)}٪`], ['پانچ A / B / C', `${fa(summary.openA)} / ${fa(summary.openB)} / ${fa(summary.openC)}`, () => go('punches')], ['سررسید گذشته', fa(summary.overdue), () => go('punches')], ['نزدیک‌ترین تزریق هدف', target ? jd(target) : '—']]} /> : undefined}>
      {children}
    </WorksFrame>
  )
}
