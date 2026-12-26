import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ExternalLink, Map as MapIcon, Pause, Play, Route as RouteIcon, Settings, X } from 'lucide-react'
import { ReliefTitle } from '../../../components/common/ReliefTitle'
import { useAppTheme } from '../../../components/common/useAppTheme'
import { useAuthStore } from '../../../store/useAuthStore'
import { fa } from '../../../lib/faNum'
import { formatJalaliFa } from '../../../lib/jalali'
import { todayTehran } from '../../../lib/today'
import { AssetDrawer, AssetForm, AssetPanel } from '../components/AssetPanel'
import { ConstructionPanel } from '../components/ConstructionPanel'
import { ElevationProfile } from '../components/ElevationProfile'
import { ExecPanel } from '../components/ExecPanel'
import { JointPanel } from '../components/JointPanel'
import { OperationPanel, OP_COLOR } from '../components/OperationPanel'
import { openLineWork } from '../lib/openLineWork'
import type { Official } from '../hooks/useOfficial'
import { jointStageStateAsOf } from '../lib/jointHistory'
import { cumulativeDistances, pointAtChainage } from '../lib/chainage'
import { CONDITION_COLOR, dueState, jointNoOfId, OPSTATE_FA, type Asset } from '../lib/twinCore'
import { usePdtStore, type Lens } from '../store/usePdtStore'
import type { Joint } from '../types'
import { countJoints } from './counted'
import { LineScene, type Mark } from './LineScene'
import { buildLine, dayOf, frontsAt, isoOfDay, kmByLayer, LAYER_FA, lastMoves, layerAt, runsAt, WORK_FA, WORKS, type Layer, type Line } from './lineModel'
import './line.css'

const LENSES: { key: Lens; label: string }[] = [{ key: 'construction', label: 'ساخت' }, { key: 'assets', label: 'دارایی‌ها' }, { key: 'operation', label: 'بهره‌برداری' }, { key: 'executive', label: 'مدیریتی' }]
/** the height of the time bar, which lies over the foot of the picture */
const BAR = 56
const SPEEDS = [.5, 1, 2, 4], PLAY_SECONDS = 26
const BLOCKED = new Set(['acquiring', 'risk', 'critical', 'review'])
/** the same states in one or two words, for the list under the picture */
const SHORT: Record<Layer, string> = { 0: 'شروع نشده', 1: 'مسیر آماده', 2: 'ریسه‌شده', 3: 'جوش‌شده', 4: 'کانال کنده', 5: 'کنار کانال', 6: 'در کانال باز', 7: 'خاک‌ریزی', 8: 'گرده‌ماهی' }
const jd = (day: number) => formatJalaliFa(isoOfDay(day)), rejected = (j: { ndtStatus: string; coatingStatus: string }) => j.ndtStatus === 'failed' || j.ndtStatus === 'repair_required' || j.coatingStatus === 'failed'
const by = () => useAuthStore.getState().profile?.email ?? ''

/**
 * The digital twin on a computer: the line laid through a landscape that shows, on every kilometre, what has really been
 * built there on the chosen day, with the crews at the ends of the finished stretches. The land is a picture, not the map of
 * the route (that is «نقشهٔ واقعی», the 3D globe, loaded only when asked for); the places along the line are true. What is
 * built is read from the execution module and recorded there. Every panel of the four roles opens from here. Phones and tablets keep the globe page.
 */
export function LinePage({ projectName, official, actions, onMap, onSettings }: { projectName: string; official: Official; actions: ReactNode; onMap: () => void; onSettings: () => void }) {
  const st = usePdtStore(), { dark } = useAppTheme(), { route, joints, startKm, field, lens } = st, km = route.lengthMeters / 1000, today = dayOf(todayTehran())
  const line = useMemo(() => buildLine(km, joints, field ?? {}, today), [km, joints, field, today])
  const counted = useMemo(() => countJoints(joints, field, today), [joints, field, today])
  const [day, setDay] = useState<number | null>(null), at = day ?? today + .999, past = day != null
  const [near, setNear] = useState<number | null>(null), [sheet, setSheet] = useState<Lens | null>(null), [form, setForm] = useState<Asset | 'new' | null>(null)

  const runs = useMemo(() => runsAt(line, at), [line, at]), fronts = useMemo(() => frontsAt(line, at), [line, at]), amount = useMemo(() => kmByLayer(runs), [runs])
  const asset = st.assets.find((a) => a.id === st.selectedAssetId) ?? null, joint = counted.find((j) => j.id === st.selectedJointId) ?? null
  useEffect(() => { if (asset) setSheet(null) }, [asset])
  useEffect(() => { if (!st.flash) return; const t = setTimeout(() => usePdtStore.setState({ flash: null }), 2600); return () => clearTimeout(t) }, [st.flash])
  useEffect(() => { if (near == null) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setNear(null) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [near])

  const bad = useMemo(() => (past ? counted.filter((j) => j.history.some((h) => h.toValue === 'repair_required' || h.toValue === 'failed')).filter((j) => rejected(jointStageStateAsOf(j, `${isoOfDay(at)}T23:59:59.999Z`))) : counted.filter(rejected)).map((j) => j.chainageMeters / 1000), [counted, past, at])
  const marks: Mark[] = useMemo(() => {
    if (lens === 'assets' || lens === 'operation') return st.assets.filter((a) => a.km >= startKm && a.km <= startKm + km && (lens === 'assets' || a.kind === 'valve')).map((a) => ({
      key: a.id, km: a.km - startKm, text: a.name || a.tag, small: lens === 'operation' ? OPSTATE_FA[a.opState] : a.tag, color: lens === 'operation' ? OP_COLOR[a.opState] : CONDITION_COLOR[a.condition], red: lens === 'assets' && dueState(a, todayTehran()) === 'overdue', onClick: () => st.selectAsset(a.id),
    }))
    const works: Mark[] = fronts.map((f) => ({ key: `${f.work}${Math.round(f.from)}`, km: f.km, text: WORK_FA[f.work], small: fa(startKm + f.km, 1), onClick: () => setNear(f.km - .02) }))
    if (bad.length) works.push({ key: 'bad', km: bad[Math.floor(bad.length / 2)], text: `${fa(bad.length)} جوش تعمیری یا مردود`, red: true, onClick: () => setNear(bad[Math.floor(bad.length / 2)]) })
    return works
  }, [lens, st, startKm, km, fronts, bad])

  const pickLens = (l: Lens) => { st.setLens(l); if (l === 'operation' || l === 'executive') setSheet(l) }
  const jointAt = (k: number) => counted[Math.min(counted.length - 1, Math.max(0, Math.round((k * 1000) / st.settings.stockLengthM) - 1))]
  const said = sayingOf(line, amount, past, at, today, official.landBlockedKm)

  return (
    <div className="ln" dir="rtl" data-dark={dark || undefined}>
      <div className="ln-page" data-still={line.first == null || undefined}>
        <div className="ln-view" data-near={near != null || undefined}>
          <LineScene line={line} runs={runs} fronts={fronts} day={at} dark={dark} startKm={startKm} marks={marks} bad={lens === 'construction' ? bad : []} crews={lens === 'construction'} near={near} bar={line.first != null ? BAR : 0} onPick={setNear} />
          <div className="ln-veil" />
          <header className="ln-top"><span className="ln-logo"><RouteIcon size={22} aria-hidden /></span><div className="ln-id"><b>دوقلوی دیجیتال خط لوله</b><small title={projectName}>{projectName}</small></div><div className="ln-name"><ReliefTitle id="ln-letters" text="THE LINE" label="The Line، خط لوله" width={330} /></div>{actions}</header>
          <section className="ln-say"><h1>{said.head}</h1><p>{said.detail}</p>{route.source === 'demo' && st.routeOrigin === 'twin' && <p>مسیر این پروژه نمونه (فرضی) است.</p>}</section>
          {near == null ? <div className="ln-acts"><button type="button" onClick={onMap}><MapIcon size={17} aria-hidden />نقشهٔ واقعی</button><button type="button" onClick={openLineWork} title="کار روزانه در میز کار خط ثبت می‌شود و این صفحه آن را خودکار می‌خواند"><ExternalLink size={17} aria-hidden />ثبت در ماژول اجرا</button><button type="button" onClick={onSettings}><Settings size={17} aria-hidden />مشخصات خط</button></div>
            : <Near line={line} km={near} startKm={startKm} at={at} bad={bad} official={official} assets={st.assets} onBack={() => setNear(null)} joint={counted.length ? jointAt(near) : null} onJoint={joints.length ? () => { st.selectJoint(jointAt(near).id); setNear(null) } : null} />}
        </div>
        {line.first != null && <TimeBar first={line.first} today={today} day={day} onDay={setDay} lens={lens} onLens={pickLens} />}
        <Answers line={line} amount={amount} past={past} at={at} today={today} dark={dark} startKm={startKm} bad={bad} joints={counted} assets={st.assets} onOpen={setSheet} />
      </div>
      <div className="tw ln-over" data-lens={lens}>
        {form ? <AssetForm asset={form === 'new' ? null : form} onClose={(saved) => { setForm(null); if (saved) st.selectAsset(saved.id) }} />
          : asset ? <AssetDrawer key={asset.id} asset={asset} onEdit={() => setForm(asset)} onClose={() => st.selectAsset(null)} />
          : joint ? <JointSide joint={joint} /> : null}
        {st.flash && <div className="tw-flash" role="status">{st.flash}</div>}
        {st.error && <button type="button" className="tw-flash" role="alert" style={{ background: '#b91c1c', color: '#fff' }} onClick={() => usePdtStore.setState({ error: null })}>{st.error} ✕</button>}
      </div>
      {sheet && <Sheet title={sheet === 'construction' ? 'پیشرفت ساخت' : sheet === 'assets' ? 'دارایی‌های خط' : sheet === 'operation' ? 'بهره‌برداری' : 'نمای مدیریتی'} lens={sheet} onClose={() => setSheet(null)}>
        {sheet === 'construction' ? <><ConstructionPanel joints={counted} official={official} /><ElevationProfile route={route} joints={counted} /></> : sheet === 'assets' ? <AssetPanel onNew={() => { setSheet(null); setForm('new') }} /> : sheet === 'operation' ? <OperationPanel official={official} /> : <ExecPanel official={official} />}
      </Sheet>}
    </div>
  )
}

/** the headline: fixed rules, only what is recorded */
function sayingOf(l: Line, k: Record<Layer, number>, past: boolean, at: number, today: number, blocked: number | null) {
  const over = k[7] + k[8], total = fa(l.km), b = (n: number) => <em>{fa(n, 1)} کیلومتر</em>
  const begun = l.km - k[0], head = over >= .05 ? <>از {total} کیلومتر، {b(over)} خاک‌ریزی شده</> : begun >= .05 ? <>از {total} کیلومتر، کار روی {b(begun)} شروع شده</> : <>کار روی این {total} کیلومتر هنوز شروع نشده</>
  if (past) return { head, detail: `وضعیت خط در ${jd(at)}` }
  const idle = l.last == null ? null : today - l.last, bits: string[] = []
  if (idle != null) bits.push(idle <= 7 ? 'خط در هفتهٔ گذشته جلو رفته است.' : `آخرین پیشروی خط ${fa(idle)} روز پیش ثبت شده است.`)
  if (blocked != null && blocked >= .5) bits.push(blocked >= l.km * .98 ? 'زمین هیچ بخشی از مسیر هنوز آزاد نشده است.' : `زمین ${fa(blocked, 1)} کیلومتر از مسیر هنوز آزاد نشده است.`)
  return { head, detail: bits.join(' ') || 'با ارسال صورت‌جلسه‌ها در ماژول اجرا، کار انجام‌شده خودکار روی خط دیده می‌شود.' }
}

/** Plays the building of the line from its first recorded day; the speed can be changed while it plays. */
function TimeBar({ first, today, day, onDay, lens, onLens }: { first: number; today: number; day: number | null; onDay: (d: number | null) => void; lens: Lens; onLens: (l: Lens) => void }) {
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1), now = useRef(day ?? today), pace = useRef(speed)
  pace.current = speed
  const span = Math.max(1, today + 1 - first)
  useEffect(() => {
    if (!playing) return
    let raf = 0, last = performance.now()
    const go = (t: number) => { now.current += (Math.min(120, t - last) / 1000) * (span / PLAY_SECONDS) * pace.current; last = t; if (now.current >= today + .99) { onDay(null); setPlaying(false); return } onDay(now.current); raf = requestAnimationFrame(go) }
    raf = requestAnimationFrame(go)
    return () => cancelAnimationFrame(raf)
  }, [playing, span, today, onDay])
  const play = () => { if (!playing && day == null) now.current = first - 1; setPlaying(!playing) }
  const move = (v: number) => { setPlaying(false); now.current = v; onDay(v >= today ? null : v + .5) }
  return (
    <div className="ln-time">
      <button type="button" className="ln-play" onClick={play}>{playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}{playing ? 'توقف' : day != null ? 'ادامهٔ پخش' : 'پخش ساخت خط'}</button>
      <div className="ln-seg" role="group" aria-label="سرعت پخش">{SPEEDS.map((s) => <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} title={`سرعت ${fa(s, 1)} برابر`}>{s === .5 ? '½' : fa(s)}×</button>)}</div>
      <output>{jd(day ?? today)}</output>
      <input type="range" min={first - 1} max={today} step={1} value={Math.floor(day ?? today)} onChange={(e) => move(Number(e.target.value))} aria-label="تاریخ نمایش" aria-valuetext={jd(day ?? today)} />
      <div className="ln-seg" role="group" aria-label="نمای نقش">{LENSES.map((l) => <button key={l.key} type="button" aria-pressed={lens === l.key} onClick={() => onLens(l.key)}>{l.label}</button>)}</div>
    </div>
  )
}

const ago = (n: number) => (n <= 0 ? 'امروز' : n === 1 ? 'دیروز' : `${fa(n)} روز پیش`)
function Answers({ line, amount, past, at, today, dark, startKm, bad, joints, assets, onOpen }: { line: Line; amount: Record<Layer, number>; past: boolean; at: number; today: number; dark: boolean; startKm: number; bad: number[]; joints: { ndtStatus: string; coatingStatus: string; history: { field: string; at: string }[] }[]; assets: Asset[]; onOpen: (l: Lens) => void }) {
  const states = ([8, 7, 6, 5, 3, 4, 2, 1, 0] as Layer[]).filter((x) => amount[x] >= .05)
  const moves = useMemo(() => {
    const of = (f: string) => joints.reduce((m, j) => { for (const h of j.history) if (h.field === f) m = Math.max(m, dayOf(h.at)); return m }, -1), l = lastMoves(line).map((x) => ({ name: WORK_FA[x.work], day: x.day, order: WORKS.indexOf(x.work) }))
    const twin = l.find((x) => x.name === WORK_FA.filled), bund = l.find((x) => x.name === WORK_FA.bund)
    const all = [...l.filter((x) => !(x === bund && twin?.day === bund?.day)), { name: 'رادیوگرافی', day: of('ndtStatus'), order: 2.3 }, { name: 'پوشش سرجوش', day: of('coatingStatus'), order: 2.6 }].filter((x) => x.day > 0)
    // room for six: the ones waiting longest matter most, shown in the order of the work
    return all.sort((a, b) => a.day - b.day).slice(0, 6).sort((a, b) => a.order - b.order)
  }, [line, joints])
  const top = Math.max(1, ...moves.map((m) => today - m.day)), due = assets.filter((a) => dueState(a, todayTehran()) === 'overdue').sort((a, b) => (a.nextInspection ?? '').localeCompare(b.nextInspection ?? ''))
  const a0 = Math.floor(Math.min(...bad)), b0 = Math.ceil(Math.max(...bad)), width = Math.max(1, b0 - a0)
  return (
    <div className="ln-low">
      <button type="button" onClick={() => onOpen('construction')}>
        <h2>{past ? `خط در ${jd(at)}` : 'خط امروز در چه وضعی است؟'}</h2>
        <ul className="ln-states" data-many={states.length > 4 || undefined}>{states.slice(0, 6).map((x) => <li key={x} title={LAYER_FA[x]}><i className={`ln-swatch is-${dark ? 'night' : 'day'}`} data-l={x} /><span><b>{fa(amount[x], 1)} <small>km</small></b>{SHORT[x]}</span></li>)}</ul>
      </button>
      <button type="button" onClick={() => onOpen('construction')}>
        <h2>آخرین پیشروی هر گروه کی بود؟</h2>
        {moves.length ? <div className="ln-moves">{moves.map((m) => <div key={m.name}><span>{m.name}</span><s><i data-late={today - m.day > 14 || undefined} style={{ width: `${Math.max(2, ((today - m.day) / top) * 100)}%` }} /></s><span>{ago(today - m.day)}</span></div>)}</div> : <p>هنوز کاری با تاریخ روی خط ثبت نشده است</p>}
      </button>
      <button type="button" onClick={() => onOpen(bad.length || !due.length ? 'construction' : 'assets')}>
        <h2>چه چیزی باید برگردد؟</h2>
        {bad.length ? <><p>{fa(bad.length)} سرجوش نیازمند تعمیر یا مردود، بین کیلومتر {fa(startKm + Math.min(...bad), 1)} تا {fa(startKm + Math.max(...bad), 1)}</p><div className="ln-ruler">{bad.slice(0, 120).map((k, i) => <i key={i} style={{ right: `${((k - a0) / width) * 100}%` }} />)}<small>km {fa(startKm + a0)}</small><small>km {fa(startKm + b0)}</small></div></> : <p>سرجوش مردودی روی خط نیست</p>}
        <p>{due.length ? <>بازرسی عقب‌افتاده: {due.slice(0, 3).map((a, i) => <span key={a.id}>{i > 0 && '، '}{i === 0 ? <em>{a.name || a.tag} {fa(today - dayOf(a.nextInspection!))} روز</em> : `${a.name || a.tag} ${fa(today - dayOf(a.nextInspection!))}`}</span>)}{due.length > 3 && ` و ${fa(due.length - 3)} مورد دیگر`}</> : assets.length ? 'بازرسی عقب‌افتاده‌ای نیست' : 'دارایی‌ای روی خط ثبت نشده است'}</p>
      </button>
    </div>
  )
}

function Near({ line, km, startKm, at, bad, official, assets, joint, onBack, onJoint }: { line: Line; km: number; startKm: number; at: number; bad: number[]; official: Official; assets: Asset[]; joint: Joint | null; onBack: () => void; onJoint: (() => void) | null }) {
  const b = Math.max(0, Math.min(line.bins - 1, Math.floor(km / line.step))), land = official.land?.find((s) => km * 1000 >= s.startMeters && km * 1000 <= s.endMeters), rej = bad.filter((x) => Math.abs(x - km) < .25).length, here = assets.filter((a) => Math.abs(a.km - startKm - km) < .3)
  const later = Math.max(...WORKS.map((w, i) => (line.at[w][b] <= at ? i : -1))), rows: { w: string; label: string; text: string; done: boolean }[] = WORKS.map((w, i) => { const d = line.at[w][b]; return { w, label: WORK_FA[w], text: d <= at ? (d > 0 ? jd(d) : 'انجام شده') : i < later ? 'گزارشی ندارد' : '—', done: d <= at } })
  // radiography and coating are of the joint, not of the stretch: the one nearest to this place
  const is = joint ? jointStageStateAsOf(joint, `${isoOfDay(at)}T23:59:59.999Z`) : null, when = (f: string) => { const h = joint?.history.findLast((x) => x.field === f && dayOf(x.at) <= at); return h ? jd(dayOf(h.at)) : 'انجام شده' }
  if (is) rows.splice(3, 0, { w: 'ndt', label: 'رادیوگرافی', text: is.ndtStatus === 'passed' ? when('ndtStatus') : is.ndtStatus === 'pending' ? '—' : 'نیازمند تعمیر', done: is.ndtStatus === 'passed' }, { w: 'coat', label: 'پوشش سرجوش', text: is.coatingStatus === 'completed' ? when('coatingStatus') : is.coatingStatus === 'failed' ? 'ناموفق' : '—', done: is.coatingStatus === 'completed' })
  return (
    <aside className="ln-near" aria-label={`کیلومتر ${fa(startKm + km, 1)}`}>
      <h3>کیلومتر {fa(startKm + km, 1)}: {LAYER_FA[layerAt(line, b, at)]}</h3>
      <dl>{rows.map((r) => <div key={r.w} data-done={r.done || undefined}><dt>{r.label}</dt><dd>{r.text}</dd></div>)}
        {rej > 0 && <div><dt>باید برگردد</dt><dd><em>{fa(rej)} سرجوش در این محدوده</em></dd></div>}
        {land && <div><dt>زمین</dt><dd>{BLOCKED.has(land.status) ? <em>{land.label}</em> : land.label}</dd></div>}
        {here.map((a) => <div key={a.id}><dt>دارایی</dt><dd>{a.name || a.tag}</dd></div>)}</dl>
      <footer>{onJoint && <button type="button" className="is-go" onClick={onJoint}>سرجوش این‌جا</button>}<button type="button" onClick={onBack}>برگشت</button></footer>
    </aside>
  )
}

function JointSide({ joint }: { joint: Joint }) {
  const st = usePdtStore(), i = jointNoOfId(joint.id) - 1, position = useMemo(() => pointAtChainage(st.route.points, cumulativeDistances(st.route.points), joint.chainageMeters), [st.route.points, joint.chainageMeters])
  return <JointPanel joint={joint} pipe={st.pipe} position={position} startKm={st.startKm} prevJointNumber={st.joints[i - 1]?.jointNumber ?? null} nextJointNumber={st.joints[i + 1]?.jointNumber ?? null} onNote={(t) => void st.saveJointNote(joint.id, t, by())} onClose={() => st.selectJoint(null)} />
}

function Sheet({ title, lens, children, onClose }: { title: string; lens: Lens; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal() }, [])
  return <dialog ref={ref} className="ln-sheet tw" data-lens={lens} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close() }}><div><button type="button" className="ln-x" onClick={() => ref.current?.close()} aria-label="بستن"><X size={20} aria-hidden /></button>{children}</div></dialog>
}
