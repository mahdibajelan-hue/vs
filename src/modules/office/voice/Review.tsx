import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { BellRing, CalendarClock, Check, ChevronDown, CircleHelp, Folder, Gavel, Handshake, ListChecks, Loader2, Pause, Pencil, Play, Signpost, Sparkles, Split, Undo2, UserCheck, UserRound, X } from 'lucide-react'
import { formatJalaliFa } from '../../../lib/jalali'
import { useVoice, type VItem } from './useVoice'
import { Picture, Rosette } from './Scene'
import { useProposals, type Judged, type ProposalsIn } from './useProposals'
import { GROUPS, KIND, TRUST, clock, fa, noteOnly, personOf, tint } from './words'

const LOOK: Record<VItem['kind'], { icon: typeof Gavel; c: string }> = { resolution: { icon: Gavel, c: 'var(--ofc-ink)' }, commitment: { icon: Handshake, c: 'var(--ofc-teal)' }, action: { icon: ListChecks, c: 'var(--ofc-sky)' }, decision: { icon: Signpost, c: 'var(--ofc-violet)' }, followup: { icon: BellRing, c: 'var(--ofc-amber)' }, disagreement: { icon: Split, c: 'var(--ofc-rose)' }, open: { icon: CircleHelp, c: 'var(--ofc-slate)' } }

/**
 * The review desk of the computer: every proposal is one line, one of them lies open. Who, who confirms and when are read at a glance, the sentence
 * it came from lights up in the talk beside it, and after each judgement the next one opens by itself.
 */
export function Review({ edit, resIds, show, analyse, canAsk, ...rest }: ProposalsIn & { edit: boolean; resIds: string[]; /** lights the turns up in the talk */ show: (ids: string[]) => void; analyse: () => void; canAsk: boolean }) {
  const v = useVoice(), p = useProposals(rest), { people, topics } = rest, [kind, setKind] = useState<VItem['kind'] | ''>(''), [sel, setSel] = useState<string | null>(null), [done, setDone] = useState(false), [last, setLast] = useState<Judged | null>(null), [busy, setBusy] = useState('')
  const run = v.runs[0], order = useMemo(() => GROUPS.flatMap((g) => v.items.filter((i) => i.kind === g.k)), [v.items]), fresh = order.filter((i) => i.state === 'new'), yes = order.filter((i) => i.state === 'accepted').length, no = order.length - fresh.length - yes
  const shown = order.filter((i) => (done || i.state === 'new') && (!kind || i.kind === kind)), open = sel === '' ? null : shown.find((i) => i.id === sel) ?? shown.find((i) => i.state === 'new') ?? null, openId = open?.id
  useEffect(() => { const i = useVoice.getState().items.find((x) => x.id === openId); if (i) show(i.segments) }, [openId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!last) return; const t = setTimeout(() => setLast(null), 7000); return () => clearTimeout(t) }, [last])
  useEffect(() => { if (kind && !order.some((i) => i.kind === kind && (done || i.state === 'new'))) setKind('') }, [kind, order, done])
  const judged = async (i: VItem, f: () => Promise<Judged | null>) => {
    if (busy) return; const at = shown.findIndex((x) => x.id === i.id), next = shown.slice(at + 1).find((x) => x.state === 'new') ?? shown.find((x) => x.state === 'new' && x.id !== i.id)
    setBusy(i.id); const r = await f(); setBusy(''); if (r) { p.setForm(null); setLast(r); setSel(next?.id ?? null) }
  }
  const voiceOf = (i: VItem) => [...new Set(i.segments.map((id) => v.segments.find((x) => x.id === id)?.speaker_id))].map((id) => v.speakers.find((k) => k.id === id)).filter((s) => !!s), nameOf = (s: (typeof v.speakers)[number]) => people.find((x) => x.id === s.person_id)?.name ?? (s.name || `گویندهٔ ${fa(s.n)}`)
  const face = (user: string, person: string | null, name: string) => { const who = people.find((x) => (user ? x.user_id === user : x.id === person)), s = who && v.speakers.find((k) => k.person_id === who.id); return s ? <span style={{ ['--t' as string]: tint(s) }}><Rosette n={s.n} /></span> : <span className="vd-face" aria-hidden>{name.trim().replace(/^(آقای|خانم|مهندس|دکتر)\s+/, '').charAt(0)}</span> }

  const line = (i: VItem) => {
    const L = LOOK[i.kind], s0 = p.start(i), owner = noteOnly(i.kind) || i.kind === 'decision' ? '' : p.who(s0.owner, i.person_id, i.owner_name)
    return <button type="button" className="vd-row" aria-expanded={false} onClick={() => { p.setForm(null); setSel(i.id) }}>
      <span className="vd-ico"><L.icon size={17} aria-hidden /></span><span className="vd-t"><b>{i.final_title ?? i.title}</b><small>{[i.state === 'new' && KIND[i.kind], owner, i.due_date ? formatJalaliFa(i.due_date) : i.due_quote].filter(Boolean).join('، ')}</small></span>
      {i.state === 'new' ? <span className="vd-dot" style={{ ['--c' as string]: TRUST[i.trust].c }} title={TRUST[i.trust].t}><i className="ofc-sr">{TRUST[i.trust].t}</i></span> : <span className={`vd-end is-${i.state}`}>{i.state === 'accepted' ? <><Check size={13} aria-hidden /> ثبت شد</> : 'رد شد'}</span>}<ChevronDown size={16} className="vd-chev" aria-hidden />
    </button>
  }
  const card = (i: VItem) => {
    const L = LOOK[i.kind], f = p.form?.id === i.id ? p.form : null, s0 = p.start(i), task = !noteOnly(i.kind) && i.kind !== 'decision', seg = v.segments.find((s) => s.id === i.segments[0]), voices = voiceOf(i), on = !!v.playing && i.segments.includes(v.playing), can = edit && i.state === 'new'
    const slot = (label: string, icon: ReactNode, value: string, extra = '') => { const inside = <><span className="vd-pic1">{icon}</span><span><small>{label}</small><b className={value ? '' : 'is-none'}>{value || 'گفته نشده'}</b>{extra && <small>{extra}</small>}</span></>; return can ? <button type="button" className={value ? '' : 'is-none'} title="تغییر" onClick={() => p.setForm(p.start(i))}>{inside}</button> : <div className={value ? '' : 'is-none'}>{inside}</div> }
    const owner = p.who(s0.owner, i.person_id, i.owner_name), approver = p.who(s0.approver, i.approver_person, i.approver_name)
    return <article className="vd-card">
      <header><button type="button" className="vd-kind" aria-expanded title="بستن" onClick={() => setSel('')}><span className="vd-ico"><L.icon size={17} aria-hidden /></span>{KIND[i.kind]}<small>{GROUPS.find((g) => g.k === i.kind)!.say}</small></button><span className="vc-trust" style={{ ['--c' as string]: TRUST[i.trust].c }}>{i.state === 'accepted' ? 'پذیرفته شد' : i.state === 'rejected' ? 'رد شد' : TRUST[i.trust].t}</span></header>
      {f ? p.fields(i, f) : <>
        <h4>{i.final_title ?? i.title}</h4>{(i.final_body ?? i.body) && <p>{i.final_body ?? i.body}</p>}
        {task && <div className="vd-slots">
          {slot('مسئول اقدام', owner ? face(s0.owner, i.person_id, owner) : <UserRound size={18} aria-hidden />, owner, owner && !s0.owner ? 'خارج از سامانه' : '')}
          {slot('تأییدکننده', approver ? face(s0.approver, i.approver_person, approver) : <UserCheck size={18} aria-hidden />, approver, approver && !s0.approver ? 'خارج از سامانه' : '')}
          {slot('مهلت', <CalendarClock size={18} aria-hidden />, i.due_date ? formatJalaliFa(i.due_date) : i.due_quote, [i.due_date && i.due_quote && `«${i.due_quote}»`, i.start_date && `شروع: ${formatJalaliFa(i.start_date)}`].filter(Boolean).join('، '))}
        </div>}
        {(i.topic_id || i.topic_title) && <p className="vd-topic"><Folder size={14} aria-hidden /> {topics.find((t) => t.id === i.topic_id)?.title ?? `${i.topic_title} (تازه)`}{!i.topic_sure && i.state === 'new' && ' — پیشنهادی'}</p>}
      </>}
      <button type="button" className={`vd-quote${on ? ' is-on' : ''}`} style={{ ['--t' as string]: tint(voices[0]) }} onClick={() => { show(i.segments); if (on) v.quiet(); else if (seg?.part_id) void v.play(seg.id).catch(() => undefined) }}>
        <Rosette n={voices[0]?.n ?? 0}>{on ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}</Rosette><span><q>{i.quote}</q><small>{[voices.map(nameOf).join('، '), i.at_ms !== null && clock(i.at_ms)].filter(Boolean).join('، ')}<i className="ofc-sr">، دیدن و شنیدن</i></small></span></button>
      {i.state === 'new' && i.why && <ul className="vc-why">{i.why.split(' · ').map((w) => <li key={w}>{w}</li>)}</ul>}
      {i.state !== 'new' && i.decided_at && <small className="vc-dim">{personOf(p.dir, i.decided_by)}، {formatJalaliFa(i.decided_at.slice(0, 10))}</small>}
      {can && <footer>
        <button type="button" className="ofc-btn is-primary" disabled={!!busy || (!!f && f.title.trim().length < 3)} onClick={() => void judged(i, () => p.take(i, f ?? p.start(i)))}>{busy === i.id ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} {GROUPS.find((g) => g.k === i.kind)!.put}</button>
        {f ? <button type="button" className="ofc-btn is-ghost" onClick={() => p.setForm(null)}>انصراف</button> : <button type="button" className="ofc-btn" onClick={() => p.setForm(p.start(i))}><Pencil size={14} /> ویرایش</button>}
        <button type="button" className="ofc-btn is-ghost vd-no" disabled={!!busy} onClick={() => void judged(i, () => p.reject(i))}><X size={15} /> رد</button></footer>}
      {edit && (i.state === 'rejected' || (i.state === 'accepted' && i.resolution_id && !resIds.includes(i.resolution_id))) && <footer>{i.state === 'accepted' && <small className="vc-dim">این مصوبه از پیش‌نویس حذف شده است.</small>}<button type="button" className="ofc-btn" onClick={() => p.restore(i)}><Undo2 size={15} /> برگرداندن</button></footer>}
    </article>
  }
  const said = v.analysing ? 'برای جلسهٔ بلند چند دقیقه طول می‌کشد.' : run?.state === 'done' ? `آخرین تحلیل: ${formatJalaliFa(run.at.slice(0, 10))}${run.error === 'inside' ? '؛ چون جلسه محرمانه است فقط با قواعد داخلی' : run.error === 'part' ? '؛ بخشی از متن پاسخ نگرفت، دوباره بزنید' : run.error ? '؛ هوش مصنوعی پاسخ نداد و قواعد داخلی به کار رفت' : ''}` : 'همهٔ نتیجه‌ها پیشنهاد است و فقط با تأیید شما وارد صورت‌جلسه می‌شود.'
  const ask = edit && <button type="button" className={`ofc-btn${run && order.length ? '' : ' is-primary'}`} disabled={!canAsk} onClick={analyse}>{v.analysing ? <><Loader2 size={15} className="animate-spin" /> در حال تحلیل…</> : <><Sparkles size={15} /> {run ? 'تحلیل دوباره' : 'تحلیل مذاکرات و استخراج مصوبات'}</>}</button>
  if (!order.length) return <div className="vd-none"><Picture of="result" /><b>{run?.state === 'done' ? 'در این گفت‌وگو مصوبه‌ای پیدا نشد' : 'هنوز پیشنهادی نیست'}</b><p>{said}</p>{ask}</div>
  return (
    <div className="vd-rev">
      <header className="vd-top"><div><h3>{fresh.length ? `${fa(fresh.length)} پیشنهاد منتظر تأیید شماست` : 'همه را بررسی کردید'}</h3><small>{said}</small></div>{ask}</header>
      <div className="vd-map" role="img" aria-label={`${fa(yes)} مورد ثبت شد، ${fa(no)} مورد رد شد، ${fa(fresh.length)} مورد مانده است`}>{order.map((i) => <i key={i.id} className={`is-${i.state}${i.id === openId ? ' is-open' : ''}`} style={{ ['--k' as string]: LOOK[i.kind].c }} />)}</div>
      <div className="vd-kinds" role="group" aria-label="نوع پیشنهاد">{(done || fresh.length > 0) && <button type="button" aria-pressed={!kind} onClick={() => setKind('')}>همه <em>{fa(done ? order.length : fresh.length)}</em></button>}{GROUPS.map((g) => { const n = order.filter((i) => i.kind === g.k && (done || i.state === 'new')).length, L = LOOK[g.k]; return n > 0 && <button key={g.k} type="button" aria-pressed={kind === g.k} style={{ ['--k' as string]: L.c }} onClick={() => { setKind(kind === g.k ? '' : g.k); setSel(null) }}><L.icon size={14} aria-hidden /> {g.t} <em>{fa(n)}</em></button> })}
        {yes + no > 0 && <button type="button" className="vd-old" aria-pressed={done} onClick={() => setDone((x) => !x)}>{done ? 'پنهان کردن بررسی‌شده‌ها' : `دیدن ${fa(yes + no)} مورد بررسی‌شده`}</button>}</div>
      {!fresh.length && !done && <div className="vd-none"><Picture of="result" /><b>{fa(yes)} مورد ثبت شد{no > 0 && ` و ${fa(no)} مورد رد شد`}</b></div>}
      {shown.length > 0 && <ol className="vd-list">{shown.map((i) => <li key={i.id} className={i.id === openId ? 'is-open' : ''} style={{ ['--k' as string]: LOOK[i.kind].c }}>{i.id === openId ? card(i) : line(i)}</li>)}</ol>}
      {edit && order.some((i) => i.state === 'accepted' && i.resolution_id) && <p className="ofc-hint">مصوبه‌های پذیرفته‌شده در مرحلهٔ «مصوبات» هستند. مثل همیشه، پس از امضا و ابلاغ، هر مصوبهٔ نیازمند پیگیری به اقدام در «مدیریت موانع و اقدامات» تبدیل می‌شود.</p>}
      {last && <div className="vd-undo" role="status"><span>«{last.title}» {last.accepted ? 'ثبت شد' : 'رد شد'}</span><button type="button" className="ofc-btn is-sm" onClick={() => { const l = last; setLast(null); void l.back().catch(() => undefined) }}><Undo2 size={14} /> برگرداندن</button></div>}
    </div>
  )
}
