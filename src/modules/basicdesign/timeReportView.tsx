import type { ReactNode } from 'react'
import { fa } from '../execution/components/common'
import type { EngDocRow } from '../execution/epcTypes'
import { jalaliText } from '../execution/lib/periods'
import type { SheetRow } from '../engineering/lib/reportOutput'
import { discOf } from './BdWorkList'
import { typeFa, typeOf } from './review/library'
import { dayCounter, timeReport, type Limits, type Side } from './turnCore'
import { W } from './words'

const E = '#0284c7', D = '#0d9488'
const n1 = (v: number | null) => (v == null ? '—' : fa(v, 1)), n0 = (v: number | null) => (v == null ? '—' : fa(Math.round(v))), pc = (v: number | null) => (v == null ? '—' : `${fa(Math.round(v * 100))}٪`)
const r1 = (v: number | null) => (v == null ? '' : Math.round(v * 10) / 10)
const bar = (v: number | null, max: number, c: string) => <span><i style={{ width: `${v == null || max <= 0 ? 0 : (v / max) * 100}%`, minWidth: v ? 4 : 0, ['--c' as string]: c }} /></span>

/** how long documents stood with each party, for the screen, the printout and Excel alike */
export function timeOutput(docs: EngDocRow[], o: { from: string | null; to: string; days: ReturnType<typeof dayCounter>; lim: Limits; unit: string }): { body: ReactNode; sheet: SheetRow[]; sheetName: string; more: { name: string; rows: SheetRow[] }[] } {
  const r = timeReport(docs, o.from, o.to, o.days, o.lim, discOf), { employer: e, designer: d } = r, both = e.total + d.total
  const name = 'زمان نزد دو طرف'
  if (!e.docs && !d.docs) return { body: <div className="er-empty">در این بازه مدرکی در گردش نبوده است.</div>, sheet: [], sheetName: name, more: [] }
  const rows: [string, (s: Side, lim: number) => string | number, ((s: Side) => boolean)?][] = [
    [`مهلت (${o.unit})`, (_, l) => fa(l)],
    ['نوبت‌های پایان‌یافته در بازه', (s) => fa(s.closed)],
    ['میانگین هر نوبت (روز)', (s) => n1(s.mean)],
    ['میانهٔ هر نوبت (روز)', (s) => n1(s.median)],
    ['طولانی‌ترین نوبت (روز)', (s) => n0(s.max)],
    ['پایان در مهلت', (s) => pc(s.inTime)],
    ['جمع روزهای انتظار مدارک (مدرک‌روز)', (s) => fa(s.total)],
    ['میانگین کل روزها برای هر مدرک', (s) => n1(s.perDoc)],
    ['جمع روزهای بیش از مهلت', (s) => fa(s.over), (s) => s.over > 0],
    ['مدارک در دست در پایان بازه', (s) => fa(s.open)],
    ['از آن‌ها: گذشته از مهلت', (s) => fa(s.openLate), (s) => s.openLate > 0],
    ['میانگین عمر مدارک در دست (روز)', (s) => n1(s.openMean)],
  ]
  // the plain answer first
  const judge = (who: string, s: Side, l: number) => !s.closed ? `${who} در این بازه نوبتی را به پایان نرسانده است${s.open ? `؛ ${fa(s.open)} مدرک در دست دارد` : ''}.`
    : `${who} به‌طور میانگین ${n1(s.mean)} ${o.unit} زمان گرفته است (مهلت ${fa(l)}) و ${pc(s.inTime)} نوبت‌ها را در مهلت تمام کرده است${s.openLate ? `؛ ${fa(s.openLate)} مدرک هم‌اکنون از مهلت گذشته است` : ''}.`
  const slow = [...r.byDiscipline].filter((g) => g.designer.closed + g.employer.closed >= 3).sort((a, b) => (b.designer.mean ?? 0) + (b.employer.mean ?? 0) - (a.designer.mean ?? 0) - (a.employer.mean ?? 0))[0]
  const says = [judge(W('کارفرما برای کامنت‌گذاری'), e, o.lim.employer), judge(W('مشاور برای رفع کامنت'), d, o.lim.designer),
    both > 0 ? W`از کل روزهای انتظار مدارک، ${pc(e.total / both)} نزد کارفرما و ${pc(d.total / both)} نزد مشاور بوده است.` : '',
    e.over + d.over > 0 ? W`سهم هر طرف از روزهای بیش از مهلت: کارفرما ${fa(e.over)} و مشاور ${fa(d.over)} مدرک‌روز.` : '',
    slow && r.byDiscipline.length > 1 ? W`کندترین رشته «${slow.name}» است: میانگین ${n1(slow.employer.mean)} روز نزد کارفرما و ${n1(slow.designer.mean)} روز نزد مشاور.` : '',
    r.approved.n ? `${fa(r.approved.n)} مدرک در این بازه تأیید نهایی شده است: به‌طور میانگین با ${n1(r.approved.submissions)} ارسال و ${n0(r.approved.days)} روز پس از ارسال اول؛ ${fa(r.approved.first)} مدرک با همان ارسال اول.` : ''].filter(Boolean)
  const topM = Math.max(1, ...r.byMonth.flatMap((m) => [m.employer ?? 0, m.designer ?? 0]))
  const docRows = r.docs.filter((x) => !o.from || x.now === 'employer' || x.now === 'designer' || x.doc.cycles.some((c) => (c.resultOn ?? c.submittedOn) >= o.from!))
  const pair = (s: { employer: Side; designer: Side }) => <><td className="n">{n1(s.employer.mean)}</td><td className="n">{pc(s.employer.inTime)}</td><td className="n">{fa(s.employer.open)}</td><td className="n">{n1(s.designer.mean)}</td><td className="n">{pc(s.designer.inTime)}</td><td className="n">{fa(s.designer.open)}</td></>
  const pairHead = (first: string) => <thead><tr><th>{first}</th><th>{W('میانگین کارفرما')}</th><th>در مهلت</th><th>در دست</th><th>{W('میانگین مشاور')}</th><th>در مهلت</th><th>در دست</th></tr></thead>
  const who = (p: string | null) => (p === 'employer' ? W('کارفرما') : p === 'designer' ? W('مشاور') : p === 'done' ? 'تأیید نهایی' : '—')
  const body = <>
    <ul className="er-says">{says.map((t) => <li key={t}>{t}</li>)}</ul>
    <table className="er-t er-vs"><thead><tr><th>شاخص</th><th><span className="er-dot" style={{ background: E }} />{W('کارفرما (کامنت‌گذاری)')}</th><th><span className="er-dot" style={{ background: D }} />{W('مشاور (رفع کامنت)')}</th></tr></thead>
      <tbody>{rows.map(([l, f, bad]) => <tr key={l}><td>{l}</td><td className="n" style={{ color: bad?.(e) ? '#dc2626' : undefined }}>{f(e, o.lim.employer)}</td><td className="n" style={{ color: bad?.(d) ? '#dc2626' : undefined }}>{f(d, o.lim.designer)}</td></tr>)}</tbody></table>
    {r.byMonth.length > 1 && <><h3>روند ماهانه: میانگین روز نوبت‌های پایان‌یافته</h3><div className="er-bars">{r.byMonth.map((m) => ({ ...m, label: m.label.replace(/\d/g, (x) => fa(Number(x))) })).flatMap((m) => [<div key={`${m.key}e`} style={{ ['--c' as string]: E }}><span>{m.label}{W(' · کارفرما')}</span>{bar(m.employer, topM, E)}<span className="n">{n1(m.employer)} روز · {fa(m.nE)} نوبت</span></div>, <div key={`${m.key}d`} style={{ ['--c' as string]: D }}><span>{m.label}{W(' · مشاور')}</span>{bar(m.designer, topM, D)}<span className="n">{n1(m.designer)} روز · {fa(m.nD)} نوبت</span></div>])}</div></>}
    <div className="er-two">
      <div><h3>به تفکیک رشته</h3><table className="er-t">{pairHead('رشته')}<tbody>{r.byDiscipline.map((g) => <tr key={g.name}><td>{g.name}</td>{pair(g)}</tr>)}</tbody></table></div>
      <div><h3>به تفکیک دور بررسی</h3><table className="er-t">{pairHead('دور')}<tbody>{r.byRound.map((g) => <tr key={g.round}><td>{g.round >= 4 ? 'چهارم و بیشتر' : ['', 'اول', 'دوم', 'سوم'][g.round]}</td>{pair(g)}</tr>)}</tbody></table></div>
    </div>
    <h3>برای جلسه: مدارک گذشته از مهلت در پایان بازه ({fa(r.late.length)})</h3>
    {!r.late.length ? <p className="er-none">مدرکی از مهلت نگذشته است.</p> : <table className="er-t"><thead><tr><th>ردیف</th><th>شماره مدرک</th><th>عنوان مدرک</th><th>رشته</th><th>Rev</th><th>نزد</th><th>از تاریخ</th><th>انتظار (روز)</th><th>بیش از مهلت (روز)</th></tr></thead>
      <tbody>{r.late.map((x, i) => <tr key={x.turn.doc.id}><td className="c">{fa(i + 1)}</td><td className="code">{x.turn.doc.docNo}</td><td>{x.turn.doc.title}</td><td className="c">{discOf(x.turn.doc)}</td><td className="c">{x.turn.rev}</td><td className="c">{who(x.turn.party)}</td><td className="c">{jalaliText(x.turn.from)}</td><td className="n">{fa(x.days)}</td><td className="n" style={{ color: '#dc2626' }}>{fa(x.over)}</td></tr>)}</tbody></table>}
    <h3>کل زمان هر مدرک نزد دو طرف، از ارسال اول{docRows.length > 20 ? ` (${fa(20)} مدرک کندتر؛ همه در خروجی Excel)` : ''}</h3>
    <table className="er-t"><thead><tr><th>شماره مدرک</th><th>عنوان مدرک</th><th>رشته</th><th>تعداد ارسال</th><th>{W('روز نزد کارفرما')}</th><th>{W('روز نزد مشاور')}</th><th>جمع</th><th>اکنون نزد</th></tr></thead>
      <tbody>{docRows.slice(0, 20).map((x) => <tr key={x.doc.id}><td className="code">{x.doc.docNo}</td><td>{x.doc.title}</td><td className="c">{discOf(x.doc)}</td><td className="n">{fa(x.rounds)}</td><td className="n">{fa(x.employer)}</td><td className="n">{fa(x.designer)}</td><td className="n"><b>{fa(x.employer + x.designer)}</b></td><td className="c">{who(x.now)}{x.nowDays != null && ` · ${fa(x.nowDays)} روز`}</td></tr>)}</tbody></table>
    <p className="er-foot">مبنای شمارش: {o.unit}{W('. نوبت کارفرما از تاریخ صدور ترانسمیتال تا تاریخ پاسخ، و نوبت مشاور از پاسخ «کامنت‌دار»، «ردشده» یا «تأیید با ملاحظات» تا ارسال بعدی است. میانگین از نوبت‌های پایان‌یافته در بازه به دست می‌آید. در درصد «در مهلت»، نوبت بازی که از مهلت گذشته هم خارج از مهلت شمرده می‌شود. جمع روزها فقط روزهای داخل بازه را می‌شمارد.')}</p>
  </>
  const sheet: SheetRow[] = docRows.map((x) => ({ 'شماره مدرک': x.doc.docNo, 'عنوان': x.doc.title, 'نوع': typeFa(typeOf(x.doc.docNo, x.doc.title)), 'رشته': discOf(x.doc), 'تعداد ارسال': x.rounds, [W('روز نزد کارفرما')]: x.employer, [W('روز نزد مشاور')]: x.designer, 'جمع روز': x.employer + x.designer, 'اکنون نزد': who(x.now), 'روز نوبت فعلی': x.nowDays ?? '', 'روز بیش از مهلت': x.left != null && x.left < 0 ? -x.left : '' }))
  const num = (s: Side, l: number) => [l, s.closed, r1(s.mean), r1(s.median), s.max ?? '', s.inTime == null ? '' : `${Math.round(s.inTime * 100)}%`, s.total, r1(s.perDoc), s.over, s.open, s.openLate, r1(s.openMean)], ne = num(e, o.lim.employer), nd = num(d, o.lim.designer)
  const pairRow = (g: { employer: Side; designer: Side }) => ({ [W('میانگین کارفرما')]: r1(g.employer.mean), [W('در مهلت کارفرما (٪)')]: g.employer.inTime == null ? '' : Math.round(g.employer.inTime * 100), [W('در دست کارفرما')]: g.employer.open, [W('میانگین مشاور')]: r1(g.designer.mean), [W('در مهلت مشاور (٪)')]: g.designer.inTime == null ? '' : Math.round(g.designer.inTime * 100), [W('در دست مشاور')]: g.designer.open })
  return { body, sheet, sheetName: 'مدارک', more: [
    { name: 'خلاصه', rows: rows.map(([l], i) => ({ 'شاخص': l, [W('کارفرما')]: ne[i], [W('مشاور')]: nd[i] })) },
    { name: 'رشته و دور', rows: [...r.byDiscipline.map((g) => ({ 'گروه': `رشته: ${g.name}`, ...pairRow(g) })), ...r.byRound.map((g) => ({ 'گروه': `دور ${g.round}${g.round >= 4 ? '+' : ''}`, ...pairRow(g) }))] },
    { name: 'روند ماهانه', rows: r.byMonth.map((m) => ({ 'ماه': m.label, [W('میانگین کارفرما')]: r1(m.employer), [W('نوبت کارفرما')]: m.nE, [W('میانگین مشاور')]: r1(m.designer), [W('نوبت مشاور')]: m.nD })) },
    { name: 'گذشته از مهلت', rows: r.late.map((x) => ({ 'شماره مدرک': x.turn.doc.docNo, 'عنوان': x.turn.doc.title, 'رشته': discOf(x.turn.doc), 'Rev': x.turn.rev, 'نزد': who(x.turn.party), 'از تاریخ': jalaliText(x.turn.from), 'انتظار (روز)': x.days, 'بیش از مهلت (روز)': x.over })) },
  ].filter((x) => x.rows.length) }
}
