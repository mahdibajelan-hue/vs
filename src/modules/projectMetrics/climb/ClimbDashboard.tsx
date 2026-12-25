import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LayoutDashboard, X } from 'lucide-react'
import { ModuleHeaderActions } from '../../../components/common/ModuleHeaderActions'
import { ReliefTitle } from '../../../components/common/ReliefTitle'
import { useAppTheme } from '../../../components/common/useAppTheme'
import { formatJalaliFa } from '../../../lib/jalali'
import type { ProjectSnapshot } from '../projectMetricsLoader'
import { climbOf, gapParts, purseOf, saidOf } from './climbModel'
import { ClimbScene } from './ClimbScene'
import './climb.css'

const fa = (v: number, d = 0) => v.toLocaleString('fa-IR', { maximumFractionDigits: d }), bn = (v: number) => fa(v / 1e9)
export type Detail = 'phases' | 'all' | 'gap' | 'money' | 'weeks'
const TITLE: Record<Detail, string> = { phases: 'مراحل چرخهٔ عمر', all: 'همهٔ شاخص‌ها و نمودارها', gap: 'پیشرفت مهندسی، کالا و اجرا', money: 'ارزش کسب‌شده و هزینه', weeks: 'پیشرفت هفتگی و توقف‌ها' }

/**
 * The project dashboard on a computer. The radar says where the problems are; this page answers whether the project reaches
 * the summit, when and with what money: the plan's S-curve as a mountain, the work done as the part already walked, and below
 * it where the distance comes from, how far the budget reaches, and the last weeks' steps. Every panel of the former page
 * opens from here (`detail`); phones and tablets keep that page.
 */
export function ClimbDashboard({ m, message, projectName, onExitToHub, detail }: { m: ProjectSnapshot | null | undefined; /** why there is nothing to show */ message: string | null; projectName: string; onExitToHub: () => void; detail: (k: Detail) => ReactNode }) {
  const { dark } = useAppTheme(), [open, setOpen] = useState<Detail | null>(null)
  const climb = useMemo(() => (m ? climbOf(m) : null), [m]), said = m ? saidOf(m) : null
  return (
    <div className="cl" dir="rtl" data-dark={dark || undefined}>
      <div className="cl-page" data-bare={!m || undefined}>
        <div className="cl-sky"><i /><i />
          {climb && <ClimbScene climb={climb} dark={dark} />}
          <header className="cl-top"><span className="cl-logo"><LayoutDashboard size={22} aria-hidden /></span>
            <div className="cl-id"><b>داشبورد پروژه</b><small title={projectName}><span>{projectName}</span>{m && <span>&nbsp;· داده {formatJalaliFa(m.asOf)}</span>}</small></div>
            {m && <><button type="button" className="cl-btn" onClick={() => setOpen('phases')}>مراحل چرخهٔ عمر</button><button type="button" className="cl-btn" onClick={() => setOpen('all')}>همهٔ شاخص‌ها</button></>}
            <ModuleHeaderActions onExitToHub={onExitToHub} hideModuleHome />
          </header>
          <ReliefTitle id="cl-letters" text="THE CLIMB" label="The Climb، صعود پروژه" width={400} />
          <section className="cl-say" aria-busy={m === undefined}>{said ? <><h1 data-tone={said.tone}>{said.strong && <em>{said.strong}</em>} {said.rest}</h1><p>{said.detail}</p></> : <h1>{message ?? 'در حال محاسبهٔ مسیر پروژه…'}</h1>}</section>
        </div>
        {m && <Answers m={m} onOpen={setOpen} />}
      </div>
      {open && <Sheet title={TITLE[open]} wide={open === 'all' || open === 'phases'} onClose={() => setOpen(null)}>{detail(open)}</Sheet>}
    </div>
  )
}

function Answers({ m, onOpen }: { m: ProjectSnapshot; onOpen: (k: Detail) => void }) {
  const parts = gapParts(m), late = parts.filter((p) => p.points > .05), gap = m.planned - m.earned, purse = purseOf(m), top = Math.max(.1, ...m.weekly.map((w) => Math.max(w.planned, w.earned))), stop = m.delays.reduce((s, d) => s + d.value, 0), share = (v: number) => `${purse ? Math.min(100, (v / purse.scale) * 100) : 0}%`
  return (
    <div className="cl-low">
      <button type="button" onClick={() => onOpen('gap')}>
        <h2>{gap >= 1 ? `${fa(gap)} واحد عقب‌ماندگی از کجاست؟` : 'سه رشته کجای راه‌اند؟'}</h2>
        <p>{!parts.length ? 'مهندسی، کالا و اجرا هنوز داده‌ای ندارند' : late.length && gap >= 1 ? `بیشترین سهم از ${late[0].name} است` : 'هر سه نزدیک برنامه یا جلوترند'}</p>
        {gap >= 1 && late.length > 0 && <div className="cl-split">{late.map((p) => <span key={p.key} style={{ flex: p.points }} title={`${p.name}: ${fa(p.points, 1)} واحد`}>{p.points / gap > .14 ? `${p.name} ${fa(p.points)}` : ''}</span>)}</div>}
        <div className="cl-legend">{parts.map((p) => <span key={p.key}>{p.name} <b>{fa(p.actual)}٪</b> از {fa(p.planned)}٪</span>)}</div>
      </button>
      <button type="button" onClick={() => onOpen('money')}>
        <h2>{!purse ? 'پول تا کجا می‌رسد؟' : purse.over > 0 ? 'با این روند، پول تا قله نمی‌رسد' : 'با این روند، پول تا قله می‌رسد'}</h2>
        <p>{!purse ? 'قرارداد EPC یا کارکرد تأییدشده ثبت نشده است' : purse.end == null ? 'برای برآورد نهایی هنوز کاری ثبت نشده است' : purse.over > 0 ? <><em>{bn(purse.over)} میلیارد ریال</em> بیشتر از بودجه لازم است</> : `${bn(-purse.over)} میلیارد ریال کمتر از بودجه`}</p>
        {purse && <><div className="cl-purse"><i className="is-budget" style={{ width: share(purse.budget) }} /><i className="is-spent" style={{ width: share(purse.spent) }} /><i className="is-earned" style={{ width: share(purse.earned) }} /></div>
          <div className="cl-legend"><span><i className="is-earned" />ارزش کار <b>{bn(purse.earned)}</b></span><span><i className="is-spent" />خرج‌شده <b>{bn(purse.spent)}</b></span><span><i className="is-budget" />بودجه <b>{bn(purse.budget)}</b></span>{purse.end != null && <span><i className="is-over" />برآورد نهایی <b>{bn(purse.end)}</b></span>}<span>میلیارد ریال</span></div></>}
      </button>
      <button type="button" onClick={() => onOpen('weeks')}>
        <h2>قدم‌های هفته‌های اخیر</h2><p>{m.weekly.length ? <><i className="is-plan" /> برنامه <i className="is-earned" /> انجام‌شده</> : 'هفته‌ای برای نمایش نیست'}</p>
        <div className="cl-steps">{m.weekly.map((w) => <span key={w.from} title={`هفتهٔ ${formatJalaliFa(w.from)}: برنامه ${fa(w.planned, 1)}٪، انجام‌شده ${fa(w.earned, 2)}٪`}><i style={{ height: `${(w.planned / top) * 100}%` }} /><u style={{ height: `${(w.earned / top) * 100}%` }} /></span>)}</div>
        {stop > 0 && <div className="cl-legend"><span>توقف‌ها: {m.delays.slice(0, 2).map((d) => `${d.label} ${fa((d.value / stop) * 100)}٪`).join('، ')}</span></div>}
      </button>
    </div>
  )
}

function Sheet({ title, wide, children, onClose }: { title: string; wide: boolean; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal() }, [])
  return <dialog ref={ref} className="cl-sheet" data-wide={wide || undefined} aria-labelledby="cl-sheet-t" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close() }}><div><header><h2 id="cl-sheet-t">{title}</h2><button type="button" onClick={() => ref.current?.close()} aria-label="بستن"><X size={20} aria-hidden /></button></header>{children}</div></dialog>
}
