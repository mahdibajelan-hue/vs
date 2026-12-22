import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, BookMarked, Calculator, Check, FileStack, GitBranch, Layers, Layers3, Plus, Radio, Route, Search, SquareDashed, Trash2, Waves, Wind, Workflow, X } from 'lucide-react'
import { formatJalali } from '../../../lib/jalali'
import { useEstimatorStore } from '../store/useEstimatorStore'
import type { EstProjectDraft } from '../types'
import { scopeLabels } from '../lib/calc'
import { BORDER, fmtEUR, fmtEURm, INK, INK_SOFT, MUTED_FG, SAFETY, SECTION_COLOR, SURFACE, SURFACE_2, toFa, SAFETY_INK } from '../lib/theme'
import { AnimatedNumber, Btn, Stepper, TextField } from '../components/ui'
import { RouteSchematic } from '../components/RouteSchematic'
import { Guide } from '../components/Guide'
import { samplePlanParts } from '../mega/PlanPages'
import { KIND, type Component } from '../mega/engine'
import { KindIcon, mNum } from '../mega/format'

const EMPTY_DRAFT: EstProjectDraft = { name: '', hasOnshore: true, hasOffshore: false, hasCompressorStation: false, tieInCount: 0, hasTelecomScada: true }

/** starting points for the scope — one click instead of five yes/no questions */
const PRESETS: { key: string; title: string; hint: string; scope: Omit<EstProjectDraft, 'name'> }[] = [
  { key: 'land', title: 'خط انتقال خشکی', hint: 'خط زمینی با مخابرات', scope: { hasOnshore: true, hasOffshore: false, hasCompressorStation: false, tieInCount: 0, hasTelecomScada: true } },
  { key: 'boost', title: 'خط با تقویت فشار', hint: 'خط زمینی، ایستگاه تقویت و دو انشعاب', scope: { hasOnshore: true, hasOffshore: false, hasCompressorStation: true, tieInCount: 2, hasTelecomScada: true } },
  { key: 'coast', title: 'خط ساحلی–دریایی', hint: 'بخش خشکی که به دریا می‌رسد', scope: { hasOnshore: true, hasOffshore: true, hasCompressorStation: false, tieInCount: 0, hasTelecomScada: true } },
  { key: 'subsea', title: 'خط زیردریایی', hint: 'فقط بخش دریایی', scope: { hasOnshore: false, hasOffshore: true, hasCompressorStation: false, tieInCount: 0, hasTelecomScada: false } },
]

export function ProjectListPage({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  const projects = useEstimatorStore((s) => s.projects)
  const summaries = useEstimatorStore((s) => s.summaries)
  const fetchSummaries = useEstimatorStore((s) => s.fetchSummaries)
  const selectProject = useEstimatorStore((s) => s.selectProject)
  const deleteProject = useEstimatorStore((s) => s.deleteProject)
  const [creating, setCreating] = useState(false)
  const [q, setQ] = useState('')

  useEffect(() => { void fetchSummaries() }, [fetchSummaries])

  const shown = useMemo(() => projects.filter((p) => !q.trim() || p.name.includes(q.trim())), [projects, q])
  const versions = Object.values(summaries).reduce((a, s) => a + s.versions, 0)
  const portfolio = projects.reduce((a, p) => a + (summaries[p.id]?.latestEur ?? 0), 0)
  const priced = projects.filter((p) => summaries[p.id]).length

  return (
    <div className="h-full overflow-y-auto est-font est-scroll">
      <div className="mx-auto max-w-6xl px-4 py-6 space-y-6 pb-24 lg:pb-8">
        {/* hero: what the module does, as the route it estimates */}
        <section className="est-hero est-fade-in">
          <div className="est-hero-text">
            <span className="est-eyebrow"><Calculator size={13} /> برآورد هزینهٔ سرمایه‌ای و طرح توجیهی</span>
            <h1>از ترکیب طرح تا عدد قابل تصویب</h1>
            <p>هر پروژه، از یک خط لوله تا طرح جامع توسعهٔ میدان، اول ترکیبش را می‌گیرد: خط لوله با برآورد تفصیلی چهار روشی، و سکو، چاه، فرآورش، تقویت فشار، مخازن، راه، ابنیه، مخابرات و اراضی با روش راهنمای برآورد شرکت ملی نفت. بعد جمع برآورد با احتیاط و تعدیل، طرح توجیهی و گزارش قابل چاپ.</p>
            <ol className="est-flow-steps">
              <li><b>۱</b> ترکیب طرح</li>
              <li><b>۲</b> مبانی برآورد</li>
              <li><b>۳</b> برآورد هر واحد</li>
              <li><b>۴</b> جمع، طرح توجیهی و گزارش</li>
            </ol>
            <div className="flex flex-wrap gap-2 mt-5">
              <Btn kind="primary" onClick={() => setCreating(true)}><Plus size={15} /> تعریف پروژهٔ جدید</Btn>
              <Btn kind="ghost" onClick={onOpenLibrary}><BookMarked size={15} /> کتابخانهٔ مرجع</Btn>
            </div>
          </div>
          <div className="est-hero-art" aria-hidden>
            <RouteSchematic project={{ hasOnshore: true, hasOffshore: true, hasCompressorStation: true, tieInCount: 2, hasTelecomScada: true }} lengthKm={180} height={170} />
            <div className="est-legend">
              <Legend color={SECTION_COLOR.launcher} label="فرستنده" />
              <Legend color={SECTION_COLOR.blockValve} label="شیر بین‌راهی" />
              <Legend color={SECTION_COLOR.compressor} label="تقویت فشار" />
              <Legend color={SECTION_COLOR.tieIn} label="انشعاب" />
              <Legend color={SECTION_COLOR.telecom} label="مخابرات" />
              <Legend color={SECTION_COLOR.receiver} label="گیرنده" />
            </div>
          </div>
        </section>

        <Guide onOpenLibrary={onOpenLibrary} />

        {/* portfolio strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat icon={<Layers size={16} />} label="پروژه‌ها" value={toFa(projects.length)} />
          <Stat icon={<Check size={16} />} label="دارای برآورد ذخیره‌شده" value={toFa(priced)} />
          <Stat icon={<FileStack size={16} />} label="نسخه‌های ذخیره‌شده" value={toFa(versions)} />
          <Stat icon={<Calculator size={16} />} label="جمع آخرین برآوردها" value={<AnimatedNumber value={portfolio} format={(n) => (n ? fmtEURm(n) : '—')} />} />
        </div>

        {creating && <CreateProject onClose={() => setCreating(false)} />}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-extrabold" style={{ color: INK }}>پروژه‌ها</h2>
          {projects.length > 3 && (
            <label className="est-search">
              <Search size={14} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی نام پروژه" />
            </label>
          )}
        </div>

        {projects.length === 0 && !creating ? (
          <div className="est-empty est-fade-in">
            <RouteSchematic project={{ hasOnshore: true, hasOffshore: false, hasCompressorStation: false, tieInCount: 0, hasTelecomScada: false }} height={80} />
            <p className="text-sm font-bold" style={{ color: INK }}>هنوز پروژه‌ای برای برآورد تعریف نشده است</p>
            <p className="text-xs" style={{ color: MUTED_FG }}>با «تعریف پروژهٔ جدید» نوع شروع را انتخاب کنید: یک خط لوله، نمونهٔ طرح جامع یا طرح خالی.</p>
            <Btn kind="primary" onClick={() => setCreating(true)}><Plus size={15} /> تعریف پروژهٔ جدید</Btn>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {shown.map((p, i) => {
              const sm = summaries[p.id]
              return (
                <article key={p.id} className="est-pcard est-fade-in" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
                  <button type="button" className="est-pcard-main" onClick={() => selectProject(p.id)}>
                    <div className="est-pcard-art">{p.hasPipeline ? <RouteSchematic project={p} height={78} /> : <UnitStrip components={p.components as Component[]} />}</div>
                    <div className="p-4 pt-3 space-y-2.5">
                      <p className="text-sm font-extrabold truncate" style={{ color: INK }}>{p.name}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {p.components.length > 0 && <Badge icon={<Layers3 size={11} />} label={`${toFa(p.components.length + (p.hasPipeline ? 1 : 0))} واحد`} />}
                        {p.hasPipeline && p.hasOnshore && <Badge icon={<GitBranch size={11} />} label="خشکی" />}
                        {p.hasPipeline && p.hasOffshore && <Badge icon={<Waves size={11} />} label="دریایی" />}
                        {p.hasPipeline && p.hasCompressorStation && <Badge icon={<Wind size={11} />} label="تقویت فشار" />}
                        {p.hasPipeline && p.hasTelecomScada && <Badge icon={<Radio size={11} />} label="اسکادا" />}
                        {p.hasPipeline && p.tieInCount > 0 && <Badge icon={<Workflow size={11} />} label={`${toFa(p.tieInCount)} انشعاب`} />}
                      </div>
                      <div className="flex items-end justify-between gap-2 pt-2" style={{ borderTop: `1px dashed ${BORDER}` }}>
                        {p.planTotalUsd ? (
                          <div>
                            <div className="text-[11px]" style={{ color: MUTED_FG }}>هزینهٔ کل طرح</div>
                            <div className="est-mono text-base font-bold" style={{ color: SAFETY_INK }}>{mNum(p.planTotalUsd)} <small>M$</small></div>
                          </div>
                        ) : sm ? (
                          <div>
                            <div className="text-[11px]" style={{ color: MUTED_FG }}>آخرین برآورد · {formatJalali(sm.latestAt)}</div>
                            <div className="est-mono text-base font-bold" style={{ color: SAFETY_INK }}>{fmtEUR(sm.latestEur)}</div>
                          </div>
                        ) : (
                          <div className="text-[11px]" style={{ color: MUTED_FG }}>هنوز برآوردی ذخیره نشده</div>
                        )}
                        <span className="flex items-center gap-1 text-[11px] font-semibold" style={{ color: INK_SOFT }}>
                          {sm ? `${toFa(sm.versions)} نسخه` : 'باز کردن'} <ArrowLeft size={13} className="est-arrow" />
                        </span>
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => { if (confirm(`پروژه «${p.name}» و همهٔ نسخه‌های برآورد آن حذف شود؟`)) deleteProject(p.id) }}
                    className="est-pcard-del" title="حذف پروژه" aria-label={`حذف پروژه ${p.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </article>
              )
            })}
            {shown.length === 0 && <p className="text-xs" style={{ color: MUTED_FG }}>پروژه‌ای با این نام پیدا نشد.</p>}
          </div>
        )}
      </div>
      <style>{PAGE_STYLE}</style>
    </div>
  )
}

type StartKind = 'pipeline' | 'sample' | 'empty'
const STARTS: { key: StartKind; title: string; hint: string; icon: ReactNode }[] = [
  { key: 'pipeline', title: 'خط لوله', hint: 'یک خط لوله با برآورد تفصیلی؛ واحدهای دیگر را بعداً هم می‌شود افزود', icon: <Route size={18} /> },
  { key: 'sample', title: 'نمونهٔ طرح جامع', hint: 'توسعهٔ میدان: سکو، چاه، CPF، تقویت فشار، خط صادراتی، مخازن و زیرساخت', icon: <Layers3 size={18} /> },
  { key: 'empty', title: 'طرح خالی', hint: 'ترکیب را خودتان واحد به واحد بسازید', icon: <SquareDashed size={18} /> },
]

/** Name, then how to start (one pipeline, the sample field development, or empty); the composition comes next. */
function CreateProject({ onClose }: { onClose: () => void }) {
  const createProject = useEstimatorStore((s) => s.createProject)
  const [draft, setDraft] = useState<EstProjectDraft>({ ...EMPTY_DRAFT })
  const [start, setStart] = useState<StartKind>('pipeline')
  const [preset, setPreset] = useState('land')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof EstProjectDraft>(k: K, v: EstProjectDraft[K]) => { setDraft((d) => ({ ...d, [k]: v })); setPreset('') }
  const pipe = start === 'pipeline'
  const sample = useMemo(() => samplePlanParts(), [])

  async function submit() {
    if (!draft.name.trim()) return setError('نام پروژه را وارد کنید.')
    if (pipe && !draft.hasOnshore && !draft.hasOffshore) return setError('دست‌کم یکی از بخش‌های خشکی یا دریایی را انتخاب کنید.')
    setBusy(true); setError('')
    const base = { ...draft, name: draft.name.trim() }
    const id = await createProject(pipe ? { ...base, hasPipeline: true }
      : { ...base, hasPipeline: false, hasOnshore: false, hasOffshore: false, hasCompressorStation: false, tieInCount: 0, hasTelecomScada: false,
          ...(start === 'sample' ? { description: sample.description, components: sample.components, fin: sample.fin as unknown as Record<string, unknown> } : {}) })
    setBusy(false)
    if (!id) setError('پروژه ایجاد نشد؛ دوباره تلاش کنید.')
  }

  return (
    <section className="est-create est-fade-in" aria-label="تعریف پروژهٔ جدید">
      <header className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-extrabold" style={{ color: INK }}>تعریف پروژهٔ جدید</h2>
          <p className="text-[11px] mt-0.5" style={{ color: MUTED_FG }}>بعد از ایجاد، در «ترکیب طرح» هر واحدی را که پروژه دارد اضافه یا حذف می‌کنید.</p>
        </div>
        <Btn kind="quiet" onClick={onClose} title="بستن"><X size={16} /></Btn>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <TextField label="نام پروژه" value={draft.name} onChange={(v) => setDraft((d) => ({ ...d, name: v }))} placeholder="مثلاً طرح توسعهٔ میدان آزادگان یا خط انتقال گاز ۴۸ اینچ" autoFocus />

          <p className="text-xs font-medium mb-2" style={{ color: INK_SOFT }}>نوع شروع</p>
          <div className="grid gap-2 sm:grid-cols-3 mb-4" role="radiogroup" aria-label="نوع شروع">
            {STARTS.map((st) => (
              <button key={st.key} type="button" role="radio" aria-checked={start === st.key} className={`est-start ${start === st.key ? 'is-on' : ''}`} onClick={() => setStart(st.key)}>
                <span className="est-start-ic">{st.icon}</span><b>{st.title}</b><span>{st.hint}</span>
              </button>
            ))}
          </div>

          {pipe && (<>
            <p className="text-xs font-medium mb-2" style={{ color: INK_SOFT }}>الگوی خط لوله</p>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {PRESETS.map((pr) => (
                <button key={pr.key} type="button" className={`est-preset ${preset === pr.key ? 'is-on' : ''}`}
                  onClick={() => { setDraft((d) => ({ ...d, ...pr.scope })); setPreset(pr.key) }}>
                  <b>{pr.title}</b><span>{pr.hint}</span>
                </button>
              ))}
            </div>

            <p className="text-xs font-medium mb-2" style={{ color: INK_SOFT }}>دامنهٔ خط لوله</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <ScopeTile on={draft.hasOnshore} onClick={() => set('hasOnshore', !draft.hasOnshore)} icon={<GitBranch size={18} />} color={SECTION_COLOR.onshore} label="خط خشکی" />
              <ScopeTile on={draft.hasOffshore} onClick={() => set('hasOffshore', !draft.hasOffshore)} icon={<Waves size={18} />} color={SECTION_COLOR.offshore} label="خط دریایی" />
              <ScopeTile on={draft.hasCompressorStation} onClick={() => set('hasCompressorStation', !draft.hasCompressorStation)} icon={<Wind size={18} />} color={SECTION_COLOR.compressor} label="تقویت فشار" />
              <ScopeTile on={draft.hasTelecomScada} onClick={() => set('hasTelecomScada', !draft.hasTelecomScada)} icon={<Radio size={18} />} color={SECTION_COLOR.telecom} label="مخابرات و اسکادا" />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 mt-2" style={{ background: SURFACE_2, border: `1px solid ${BORDER}` }}>
              <div className="flex items-center gap-2">
                <Workflow size={16} style={{ color: SECTION_COLOR.tieIn }} />
                <div>
                  <div className="text-sm font-medium" style={{ color: INK }}>ایستگاه‌های انشعاب</div>
                  <div className="text-[11px]" style={{ color: MUTED_FG }}>فرستنده/گیرنده توپک و شیرهای بین‌راهی بعداً از طول خط محاسبه می‌شوند.</div>
                </div>
              </div>
              <Stepper value={draft.tieInCount} onChange={(v) => set('tieInCount', v)} max={20} />
            </div>
          </>)}
        </div>

        <div className="est-create-preview">
          <span className="text-[11px] font-semibold" style={{ color: MUTED_FG }}>پیش‌نمایش</span>
          {pipe ? <RouteSchematic project={draft} lengthKm={draft.hasOnshore || draft.hasOffshore ? undefined : 0} height={150} />
            : <UnitStrip components={start === 'sample' ? sample.components : []} big />}
          <p className="text-sm font-extrabold truncate" style={{ color: INK }}>{draft.name.trim() || 'پروژهٔ بی‌نام'}</p>
          <p className="text-[11px] leading-relaxed" style={{ color: INK_SOFT }}>
            {pipe ? (scopeLabels(draft).map((l) => l.replace(/\d+/g, (d) => toFa(d))).join(' · ') || 'هیچ بخشی انتخاب نشده')
              : start === 'sample' ? sample.description : 'بدون واحد؛ در گام بعد واحدها را اضافه کنید.'}
          </p>
          {error && <p className="text-xs font-semibold" role="alert" style={{ color: 'var(--est-danger-ink)' }}>{error}</p>}
          <div className="flex justify-end gap-2 mt-auto pt-2">
            <Btn kind="quiet" onClick={onClose}>انصراف</Btn>
            <Btn kind="primary" onClick={submit} disabled={busy}>{busy ? 'در حال ایجاد…' : <>ایجاد و رفتن به ترکیب طرح <ArrowLeft size={14} /></>}</Btn>
          </div>
        </div>
      </div>
    </section>
  )
}

/** a plan without the detailed pipeline, drawn as a row of its unit icons */
function UnitStrip({ components, big = false }: { components: Component[]; big?: boolean }) {
  const list = components.slice(0, big ? 12 : 8)
  return (
    <div className={`est-units${big ? ' is-big' : ''}`} aria-hidden>
      {list.length === 0 ? <span className="est-units-empty"><SquareDashed size={big ? 22 : 16} /></span>
        : list.map((c) => <span key={c.id} className="est-unit" title={KIND[c.kind]?.label}><KindIcon kind={c.kind} size={big ? 17 : 14} /></span>)}
      {components.length > list.length && <span className="est-unit is-more">+{toFa(components.length - list.length)}</span>}
    </div>
  )
}

function ScopeTile({ on, onClick, icon, color, label }: { on: boolean; onClick: () => void; icon: ReactNode; color: string; label: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`est-tile ${on ? 'is-on' : ''}`} style={{ ['--c' as string]: color }}>
      <span className="est-tile-check" aria-hidden><Check size={11} /></span>
      <span className="est-tile-icon">{icon}</span>
      <span className="text-xs font-semibold">{label}</span>
    </button>
  )
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="est-stat est-fade-in">
      <span style={{ color: SAFETY_INK }}>{icon}</span>
      <div className="min-w-0">
        <div className="text-[11px]" style={{ color: MUTED_FG }}>{label}</div>
        <div className="est-mono text-lg font-bold truncate" style={{ color: INK }}>{value}</div>
      </div>
    </div>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return <span className="inline-flex items-center gap-1"><i style={{ background: color }} />{label}</span>
}

function Badge({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: SURFACE_2, color: INK_SOFT, border: `1px solid ${BORDER}` }}>
      {icon} {label}
    </span>
  )
}

const PAGE_STYLE = `
  .est-hero { display: grid; gap: 1.5rem; grid-template-columns: 1fr; align-items: center; padding: 1.6rem; border-radius: 22px; border: 1px solid ${BORDER};
    background: radial-gradient(120% 140% at 0% 0%, rgba(57,135,229,.12), transparent 55%), radial-gradient(90% 120% at 100% 100%, color-mix(in srgb, var(--est-safety) 8%, transparent), transparent 60%), ${SURFACE}; }
  @media (min-width: 900px) { .est-hero { grid-template-columns: 1.05fr 1fr; padding: 2rem 2.2rem; } }
  .est-eyebrow { display: inline-flex; align-items: center; gap: .4rem; font-size: 11px; font-weight: 700; color: ${SAFETY_INK}; background: color-mix(in srgb, var(--est-safety) 8%, transparent); border: 1px solid color-mix(in srgb, var(--est-safety) 25%, transparent); padding: .25rem .6rem; border-radius: 99px; }
  .est-hero h1 { font-size: clamp(1.5rem, 2.6vw, 2.15rem); font-weight: 900; line-height: 1.35; letter-spacing: -.01em; color: ${INK}; margin: .8rem 0 .6rem; }
  .est-hero p { font-size: 13px; line-height: 2; color: ${INK_SOFT}; max-width: 60ch; }
  .est-flow-steps { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: 1rem; }
  .est-flow-steps li { display: inline-flex; align-items: center; gap: .45rem; font-size: 12px; color: ${INK_SOFT}; padding: .3rem .7rem .3rem .4rem; border-radius: 99px; background: color-mix(in srgb, var(--est-ink) 3%, transparent); border: 1px solid ${BORDER}; }
  .est-flow-steps b { width: 20px; height: 20px; border-radius: 99px; display: grid; place-items: center; background: ${SAFETY}; color: #1A1400; font-size: 11px; }
  .est-hero-art { border-radius: 16px; border: 1px solid ${BORDER}; background: color-mix(in srgb, var(--est-bg) 55%, transparent); padding: .6rem .8rem .8rem; }
  .est-legend { display: flex; flex-wrap: wrap; gap: .4rem .9rem; justify-content: center; font-size: 10.5px; color: ${MUTED_FG}; }
  .est-legend i { width: 8px; height: 8px; border-radius: 99px; display: inline-block; }

  .est-stat { display: flex; align-items: center; gap: .75rem; padding: .85rem 1rem; border-radius: 14px; background: ${SURFACE}; border: 1px solid ${BORDER}; }

  .est-search { display: flex; align-items: center; gap: .4rem; color: ${MUTED_FG}; background: ${SURFACE}; border: 1px solid ${BORDER}; border-radius: 10px; padding: .45rem .7rem; min-width: 220px; }
  .est-search input { background: transparent; outline: none; color: ${INK}; font-size: 12px; flex: 1; }
  .est-search:focus-within { border-color: ${SAFETY}; }

  .est-empty { display: grid; justify-items: center; gap: .6rem; text-align: center; padding: 2.2rem 1rem; border-radius: 20px; border: 1px dashed ${BORDER}; background: ${SURFACE}; }
  .est-empty svg { max-width: 320px; }

  .est-pcard { position: relative; border-radius: 18px; background: ${SURFACE}; border: 1px solid ${BORDER}; overflow: hidden; transition: border-color .2s ease, box-shadow .25s ease, transform .25s var(--ease); }
  @media (hover: hover) and (pointer: fine) { .est-pcard:hover { border-color: var(--est-border-strong); box-shadow: 0 22px 40px -28px rgba(0,0,0,.9); transform: translateY(-2px); } }
  .est-pcard-main { display: block; width: 100%; text-align: right; }
  .est-pcard-art { background: linear-gradient(180deg, rgba(57,135,229,.07), transparent); border-bottom: 1px solid ${BORDER}; padding: .2rem .4rem 0; }
  .est-pcard:not(:hover) .est-route * { animation-play-state: paused !important; }
  .est-pcard .est-arrow { transition: transform .25s var(--ease); }
  @media (hover: hover) and (pointer: fine) { .est-pcard:hover .est-arrow { transform: translateX(-4px); } }
  .est-pcard-del { position: absolute; left: .6rem; top: .6rem; padding: .45rem; border-radius: 9px; color: ${MUTED_FG}; background: color-mix(in srgb, var(--est-bg) 70%, transparent); transition: opacity .15s ease, color .15s ease; }
  @media (hover: hover) and (pointer: fine) { .est-pcard-del:hover { color: var(--est-danger-ink); } }
  @media (hover: hover) { .est-pcard-del { opacity: 0; } .est-pcard:hover .est-pcard-del, .est-pcard-del:focus-visible { opacity: 1; } }

  .est-create { padding: 1.4rem; border-radius: 20px; background: ${SURFACE}; border: 1px solid color-mix(in srgb, var(--est-safety) 35%, transparent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--est-safety) 5%, transparent); }
  .est-create-preview { display: flex; flex-direction: column; gap: .5rem; padding: 1rem; border-radius: 16px; background: color-mix(in srgb, var(--est-bg) 60%, transparent); border: 1px solid ${BORDER}; min-height: 100%; }
  .est-preset { text-align: right; padding: .6rem .75rem; border-radius: 12px; background: ${SURFACE_2}; border: 1px solid ${BORDER}; transition: border-color .15s ease, transform .14s var(--ease); display: grid; gap: .15rem; }
  .est-preset b { font-size: 12px; color: ${INK}; }
  .est-preset span { font-size: 10.5px; color: ${MUTED_FG}; }
  .est-preset:active { transform: scale(.98); }
  .est-preset.is-on { border-color: ${SAFETY}; background: color-mix(in srgb, var(--est-safety) 7%, transparent); }
  .est-start { display: grid; gap: .25rem; justify-items: start; text-align: right; padding: .75rem .8rem; border-radius: 14px; background: ${SURFACE_2}; border: 1px solid ${BORDER}; transition: border-color .15s ease, background .15s ease, transform .14s var(--ease); }
  .est-start:active { transform: scale(.98); }
  .est-start b { font-size: 12.5px; color: ${INK}; }
  .est-start span:last-child { font-size: 10.5px; line-height: 1.7; color: ${MUTED_FG}; }
  .est-start-ic { width: 32px; height: 32px; display: grid; place-items: center; border-radius: 10px; color: ${MUTED_FG}; background: color-mix(in srgb, var(--est-ink) 5%, transparent); margin-bottom: .2rem; }
  .est-start.is-on { border-color: ${SAFETY}; background: color-mix(in srgb, var(--est-safety) 8%, ${SURFACE_2}); }
  .est-start.is-on .est-start-ic { color: #1A1400; background: ${SAFETY}; }
  .est-units { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: .35rem; min-height: 78px; padding: .6rem .4rem; }
  .est-units.is-big { min-height: 150px; gap: .5rem; }
  .est-unit { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 9px; color: ${INK_SOFT}; background: ${SURFACE_2}; border: 1px solid ${BORDER}; font-size: 11px; }
  .est-units.is-big .est-unit { width: 40px; height: 40px; border-radius: 12px; }
  .est-unit.is-more { width: auto; padding: 0 .5rem; color: ${MUTED_FG}; }
  .est-units-empty { color: ${MUTED_FG}; }
  .est-tile { position: relative; display: grid; justify-items: center; gap: .4rem; padding: .85rem .5rem; border-radius: 14px; background: ${SURFACE_2}; border: 1px solid ${BORDER}; color: ${MUTED_FG}; transition: border-color .15s ease, color .15s ease, background .15s ease, transform .14s var(--ease); }
  .est-tile:active { transform: scale(.97); }
  .est-tile-icon { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--est-ink) 4%, transparent); transition: background .2s ease, color .2s ease; }
  .est-tile.is-on { color: ${INK}; border-color: var(--c); background: color-mix(in srgb, var(--c) 9%, ${SURFACE_2}); }
  .est-tile.is-on .est-tile-icon { background: var(--c); color: #fff; }
  .est-tile-check { position: absolute; top: .4rem; left: .4rem; width: 16px; height: 16px; border-radius: 99px; display: grid; place-items: center; background: var(--c); color: #fff; opacity: 0; transform: scale(.6); transition: opacity .18s ease, transform .22s var(--ease); }
  .est-tile.is-on .est-tile-check { opacity: 1; transform: scale(1); }
`
