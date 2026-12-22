import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, DatabaseZap, Lightbulb, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { supabase } from '../platform'
import { useMissionStore } from '../store/useMissionStore'
import { DISCIPLINE_LABEL } from '../lib/discipline'
import { faNum } from '../lib/fa'
import { loadTemplates, saveTemplate, seedTemplates } from '../repo/planRepo'
import type { PlanStation, PlanTemplate } from '../lib/visitPlan'
import { VISIT_TYPE_LABEL, type VisitType } from '../types'
import { Card, SectionHead } from '../components/ui'

const lines = (v: string) => v.split('\n').map((x) => x.trim()).filter(Boolean)

/** what the finished trips say about the templates (missions 023 · ms_template_learning) */
interface Learning {
  add: { title: string; trips: number; minutes: number; discipline: string | null; template_key: string | null; guidance: string }[]
  drop: { template_key: string; station_key: string; title: string; uses: number; undone: number }[]
}
async function loadLearning(): Promise<Learning> {
  const { data, error } = await supabase.rpc('ms_template_learning')
  return error || !data ? { add: [], drop: [] } : (data as Learning)
}

/**
 * «الگوهای بازدید»: the stations, guides and checklists each field starts its visit plans from. Written once with the
 * system; the head of each field (a template owner), the system admin, or anyone with «configure» on missions edits them.
 */
export function PlanTemplatesPage() {
  const user = useMissionStore((s) => s.user)
  const people = useMissionStore((s) => s.people)
  const [list, setList] = useState<PlanTemplate[] | null>(null)
  const [fromDefaults, setFromDefaults] = useState(false)
  const [sel, setSel] = useState<string>('')
  const [draft, setDraft] = useState<PlanTemplate | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const [learning, setLearning] = useState<Learning>({ add: [], drop: [] })
  useEffect(() => { void loadLearning().then(setLearning) }, [])
  const reload = async () => { const r = await loadTemplates(); setList(r.templates); setFromDefaults(r.fromDefaults); return r.templates }
  useEffect(() => { reload().then((t) => { if (t[0]) { setSel(t[0].key); setDraft(structuredClone(t[0])) } }) }, [])
  const pick = (k: string) => { setSel(k); setDraft(structuredClone(list!.find((t) => t.key === k)!)); setMsg(null) }
  const canEdit = (t: PlanTemplate | null) => !!t && !fromDefaults && (!!user?.isAdmin || !!user?.isManager || (!!user?.id && t.ownerIds.includes(user.id)))
  const run = async (fn: () => Promise<string>) => { setBusy(true); setMsg(null); try { setMsg({ ok: true, text: await fn() }) } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) } }
  const st = (i: number, p: Partial<PlanStation>) => setDraft((d) => d && ({ ...d, stations: d.stations.map((s, j) => (j === i ? { ...s, ...p } : s)) }))
  const move = (i: number, dir: -1 | 1) => setDraft((d) => { if (!d) return d; const a = [...d.stations]; const j = i + dir; if (j < 0 || j >= a.length) return d; [a[i], a[j]] = [a[j], a[i]]; return { ...d, stations: a } })

  if (!list) return <p className="ms-muted flex items-center gap-2 text-sm"><Loader2 size={15} className="animate-spin" aria-hidden /> در حال خواندن الگوها…</p>
  const edit = canEdit(draft)

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div>
        <p className="ms-eyebrow mb-1">برنامهٔ بازدید</p>
        <h1 className="text-[22px] font-black leading-9">الگوهای بازدید</h1>
        <p className="ms-muted text-[12.5px] leading-7">هر حوزه یک الگو دارد: ایستگاه‌های بازدید، زمان تقریبی، راهنمای کوتاه و چک‌لیست «چه چیزهایی را ببین». متقاضی برنامهٔ مأموریت را از این الگو می‌چیند و گزارش روزانه و نهایی بر پایهٔ همین چک‌لیست‌ها پرسیده می‌شود.</p>
      </div>
      {fromDefaults && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-[12.5px] leading-7">این الگوها هنوز در پایگاه داده ثبت نشده‌اند و فعلاً نسخهٔ پیش‌فرض سامانه نمایش داده می‌شود.</p>
          {user?.isAdmin && <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={() => run(async () => { const n = await seedTemplates(); await reload(); return `${faNum(n)} الگو ثبت شد؛ حالا قابل ویرایش است.` })}><DatabaseZap size={14} aria-hidden /> ثبت الگوها در پایگاه</button>}
        </Card>
      )}
      <div className="ms-tpl-tabs" role="tablist">
        {list.map((t) => <button key={t.key} role="tab" aria-selected={sel === t.key} className={sel === t.key ? 'is-on' : ''} onClick={() => pick(t.key)}>{t.title}<small>{faNum(t.stations.length)} ایستگاه{t.active ? '' : ' · غیرفعال'}</small></button>)}
      </div>
      {draft && (
        <Card className="p-5">
          <SectionHead eyebrow={DISCIPLINE_LABEL[draft.discipline as keyof typeof DISCIPLINE_LABEL] ?? 'همهٔ حوزه‌ها'} title={draft.title} sub={edit ? undefined : 'فقط سرپرست این حوزه، مدیر سامانه یا مجری طرح این الگو را ویرایش می‌کند.'} />
          <fieldset disabled={!edit || busy} className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-[12px] font-bold">عنوان<input className="ms-input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
              <label className="grid gap-1 text-[12px] font-bold">شرح کوتاه<input className="ms-input" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[12px]">
              <span className="font-bold">برای نوع بازدید:</span>
              {Object.entries(VISIT_TYPE_LABEL).map(([k, v]) => <label key={k} className="ms-chip" style={{ cursor: 'pointer' }}><input type="checkbox" checked={draft.visitTypes.includes(k)} onChange={(e) => setDraft({ ...draft, visitTypes: e.target.checked ? [...draft.visitTypes, k as VisitType] : draft.visitTypes.filter((x) => x !== k) })} /> {v}</label>)}
            </div>
            {user?.isAdmin && (
              <label className="grid gap-1 text-[12px] font-bold">سرپرستان این الگو (اجازهٔ ویرایش)
                <select className="ms-select" multiple size={4} value={draft.ownerIds} onChange={(e) => setDraft({ ...draft, ownerIds: [...e.target.selectedOptions].map((o) => o.value) })}>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.position ? ` — ${p.position}` : ''}</option>)}
                </select>
              </label>
            )}
            <Suggestions learning={learning} draft={draft} editable={edit} onChange={setDraft} />
            <ol className="flex flex-col gap-3">
              {draft.stations.map((s, i) => (
                <li key={i} className="ms-card-flat p-3">
                  <div className="ms-tpl-st">
                    <span className="ms-tpl-n">{faNum(i + 1)}</span>
                    <input className="ms-input font-bold" aria-label="ایستگاه" value={s.title} onChange={(e) => st(i, { title: e.target.value })} />
                    <label className="flex items-center gap-1 text-[12px]"><input className="ms-input" style={{ width: 70 }} type="number" min={5} max={600} value={s.minutes} onChange={(e) => st(i, { minutes: +e.target.value || 30 })} /> دقیقه</label>
                    <span className="flex">
                      <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="بالاتر" onClick={() => move(i, -1)}><ArrowUp size={14} aria-hidden /></button>
                      <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="پایین‌تر" onClick={() => move(i, 1)}><ArrowDown size={14} aria-hidden /></button>
                      <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="حذف ایستگاه" onClick={() => setDraft({ ...draft, stations: draft.stations.filter((_, j) => j !== i) })}><Trash2 size={14} aria-hidden /></button>
                    </span>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <label className="grid gap-1 text-[11.5px] font-bold">راهنما<textarea className="ms-textarea" rows={4} value={s.guidance} onChange={(e) => st(i, { guidance: e.target.value })} /></label>
                    <label className="grid gap-1 text-[11.5px] font-bold">چک‌لیست (هر خط یک مورد؛ حداکثر ۷)<textarea className="ms-textarea" rows={4} value={s.checklist.join('\n')} onChange={(e) => st(i, { checklist: e.target.value.split('\n') })} /></label>
                    <label className="grid gap-1 text-[11.5px] font-bold">مدرک یا عکس لازم (هر خط یک مورد)<textarea className="ms-textarea" rows={4} value={s.evidence.join('\n')} onChange={(e) => st(i, { evidence: e.target.value.split('\n') })} /></label>
                  </div>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex flex-wrap gap-2">
                <button type="button" className="ms-btn ms-btn-sm" onClick={() => setDraft({ ...draft, stations: [...draft.stations, { key: `s${Date.now().toString(36)}`, title: '', minutes: 45, guidance: '', checklist: [], evidence: [] }] })}><Plus size={14} aria-hidden /> ایستگاه جدید</button>
                <label className="ms-chip" style={{ cursor: 'pointer' }}><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /> الگو فعال است</label>
              </span>
              <button type="button" className="ms-btn ms-btn-primary" onClick={() => run(async () => {
                const clean = { ...draft, stations: draft.stations.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim(), checklist: lines(s.checklist.join('\n')).slice(0, 7), evidence: lines(s.evidence.join('\n')) })) }
                if (!clean.stations.length) throw new Error('الگو دست‌کم یک ایستگاه لازم دارد.')
                await saveTemplate(clean); await reload(); setDraft(structuredClone(clean)); return 'الگو ذخیره شد؛ برنامه‌های تازه از این نسخه چیده می‌شوند.'
              })}><Save size={14} aria-hidden /> ذخیرهٔ الگو</button>
            </div>
          </fieldset>
          {msg && <p role={msg.ok ? 'status' : 'alert'} className="mt-3 flex items-center gap-1.5 text-[12.5px]" style={{ color: msg.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{msg.ok && <Check size={14} aria-hidden />}{msg.text}</p>}
        </Card>
      )}
    </div>
  )
}

/**
 * «پیشنهادهای برگرفته از سفرها»: stations people write by hand on two or more trips of this field (add them to the
 * template), and template stations left undone on most trips (drop or rethink them). Applying one changes the draft;
 * nothing is saved until «ذخیرهٔ الگو».
 */
function Suggestions({ learning, draft, editable, onChange }: { learning: Learning; draft: PlanTemplate; editable: boolean; onChange: (t: PlanTemplate) => void }) {
  const norm = (t: string) => t.replace(/\s+/g, ' ').trim()
  const has = (title: string) => draft.stations.some((s) => norm(s.title) === norm(title))
  const add = learning.add.filter((a) => (a.template_key === draft.key || (!a.template_key && a.discipline === draft.discipline)) && !has(a.title))
  const drop = learning.drop.filter((d) => d.template_key === draft.key && draft.stations.some((s) => s.key === d.station_key))
  if (!add.length && !drop.length) return null
  return (
    <div className="ms-tpl-learn" role="region" aria-label="پیشنهادهای برگرفته از سفرها">
      <p className="ms-tpl-learn-head"><Lightbulb size={15} aria-hidden /> پیشنهادهای برگرفته از سفرهای انجام‌شده</p>
      <ul>
        {add.map((a) => (
          <li key={`a:${a.title}`}>
            <span className="min-w-0 flex-1"><b>افزودن «{a.title}»</b> — در {faNum(a.trips)} سفر دستی به برنامه اضافه شده است (میانگین {faNum(a.minutes)} دقیقه).</span>
            {editable && <button type="button" className="ms-btn ms-btn-sm" onClick={() => onChange({ ...draft, stations: [...draft.stations, { key: `s${Date.now().toString(36)}`, title: a.title, minutes: a.minutes || 45, guidance: a.guidance, checklist: [], evidence: [] }] })}><Plus size={13} aria-hidden /> به الگو</button>}
          </li>
        ))}
        {drop.map((d) => (
          <li key={`d:${d.station_key}`} className="is-drop">
            <span className="min-w-0 flex-1"><b>بازنگری «{d.title}»</b> — در {faNum(d.undone)} سفر از {faNum(d.uses)} سفر انجام نشده است. شاید لازم نیست یا جای دیگری از برنامه بهتر است.</span>
            {editable && <button type="button" className="ms-btn ms-btn-sm ms-btn-ghost" onClick={() => onChange({ ...draft, stations: draft.stations.filter((s) => s.key !== d.station_key) })}><Trash2 size={13} aria-hidden /> برداشتن</button>}
          </li>
        ))}
      </ul>
      {editable && <p className="ms-muted text-[11px]">تغییر تا «ذخیرهٔ الگو» ثبت نمی‌شود.</p>}
    </div>
  )
}
