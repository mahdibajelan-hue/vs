import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleAlert, Lightbulb, Loader2, Plus, Save, Send, Trash2, UsersRound } from 'lucide-react'
import { DISCIPLINE_HINT, DISCIPLINE_LABEL, guessDiscipline } from '../lib/discipline'
import { useAuthStore } from '../platform'
import { useMissionStore } from '../store/useMissionStore'
import { useTravelStore } from '../store/useTravelStore'
import { useNav } from '../nav'
import { TOPIC_KEYS_FOR_OBJECTIVES } from '../lib/questionSets'
import { checkObjective, MEASURE_SUGGESTIONS } from '../lib/objectives'
import { faNum, todayIso, addDaysIso } from '../lib/fa'
import { checkLegs, isDate, isTicketed, isTime, toMinutes, type Direction, type Leg, type Participant } from '../lib/travel'
import { loadMyHr, saveLeg } from '../repo/travelRepo'
import { Card, Field, Pill, SectionHead } from '../components/ui'
import { EvidencePanel } from '../components/EvidencePanel'
import { CompanionsEditor, IdentityCard } from '../components/travel/People'
import { emptyLeg, LegLine, TripEditor, type LegDraft } from '../components/travel/Legs'
import { PRIORITY_LABEL, VISIT_TYPE_LABEL, type MissionDiscipline, type Priority, type Visitee, type VisitType } from '../types'
import type { MissionDraft, ObjectiveDraft } from '../repo/types'
import { PlanEditor } from '../components/plan/PlanEditor'
import { checkPlan, type PlanItem } from '../lib/visitPlan'

const EMPTY_OBJECTIVE = (): ObjectiveDraft => ({ title: '', measure: '', topicKey: '', priority: 'medium' })
/** the applicant's five steps; tickets, the car and the claim come later, from Administrative Affairs and support */
const STEPS = [
  { title: 'متقاضی، همراهان و پروژه', sub: 'هویت، همراهان، محل و ملاقات‌ها' },
  { title: 'اهداف و موضوعات', sub: 'اهداف، مسائل و خروجی' },
  { title: 'مسیر، زمان و وسیلهٔ نقلیه', sub: 'رفت و برگشت' },
  { title: 'برنامهٔ بازدید', sub: 'ایستگاه‌ها، روز و ساعت' },
  { title: 'بازبینی و ارسال', sub: 'برای تأیید مجری طرح' },
]
const REVIEW = STEPS.length - 1
type StepState = 'done' | 'warn' | 'todo'

export function MissionFormPage({ missionId }: { missionId?: string }) {
  const { go } = useNav()
  const user = useMissionStore((s) => s.user)
  const people = useMissionStore((s) => s.people)
  const projects = useMissionStore((s) => s.projects)
  const bundle = useMissionStore((s) => s.bundle)
  const openMission = useMissionStore((s) => s.openMission)
  const saveRequest = useMissionStore((s) => s.saveRequest)
  const roles = useMissionStore((s) => s.roles)
  const loadRoles = useMissionStore((s) => s.loadRoles)
  const profile = useAuthStore((s) => s.profile)
  const travel = useTravelStore((s) => s.data)
  const travelFor = useTravelStore((s) => s.missionId)
  const loadTravel = useTravelStore((s) => s.load)
  const runTravel = useTravelStore((s) => s.run)
  const travelError = useTravelStore((s) => s.error)
  const clearTravelError = useTravelStore((s) => s.clearError)

  const [id, setId] = useState(missionId)
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<MissionDraft>({
    masterProjectId: '', discipline: guessDiscipline(user?.position), requesterPosition: user?.position ?? '', needsTicket: true,
    originCity: '', destinationCity: '', companions: [], ticketNote: '', destination: '', locationDetail: '',
    startDate: addDaysIso(todayIso(), 3), endDate: addDaysIso(todayIso(), 4), visitType: 'progress_review', visitees: [],
    topicsOfInterest: '', expectedOutput: '', approverId: null,
  })
  const [objectives, setObjectives] = useState<ObjectiveDraft[]>([EMPTY_OBJECTIVE()])
  const [legs, setLegs] = useState<LegDraft[]>([emptyLeg('out'), emptyLeg('back')])
  const [legsFrom, setLegsFrom] = useState<string | null>(null)
  const [hr, setHr] = useState<{ personnelCode: string; nationalId: string; birthDate: string | null; orgUnit: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  // the visit plan (saved by its own editor); null until the plan step has been opened once
  const [plan, setPlan] = useState<PlanItem[] | null>(null)

  useEffect(() => { loadRoles() }, [loadRoles])
  useEffect(() => { if (user?.id) loadMyHr(user.id).then(setHr).catch(() => setHr(null)) }, [user?.id])
  useEffect(() => {
    if (!missionId) return
    loadTravel(missionId)
    openMission(missionId).then((b) => {
      if (!b) return
      const m = b.mission
      setDraft({ masterProjectId: m.masterProjectId, discipline: m.discipline, requesterPosition: m.requesterPosition, needsTicket: m.needsTicket, originCity: m.originCity, destinationCity: m.destinationCity, companions: m.companions, ticketNote: m.ticketNote, destination: m.destination, locationDetail: m.locationDetail, startDate: m.startDate, endDate: m.endDate, visitType: m.visitType, visitees: m.visitees, topicsOfInterest: m.topicsOfInterest, expectedOutput: m.expectedOutput, approverId: m.approverId })
      setObjectives(b.objectives.length ? b.objectives.map((o) => ({ id: o.id, title: o.title, measure: o.measure, topicKey: o.topicKey, priority: o.priority })) : [EMPTY_OBJECTIVE()])
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId])
  // the saved legs are copied into the editable drafts once per mission
  const tData = travel && travelFor === id ? travel : null
  useEffect(() => {
    if (!tData || !id || legsFrom === id) return
    setLegsFrom(id)
    if (tData.legs.length) setLegs((['out', 'back'] as Direction[]).map((d) => { const l = tData.legs.find((x) => x.direction === d); return l ? { ...l } : emptyLeg(d) }))
  }, [tData, id, legsFrom])

  const status = bundle && id && bundle.mission.id === id ? bundle.mission.status : 'draft'
  const draftLike = ['draft', 'returned'].includes(status)
  // after submission the system admin / Administrative Affairs may still correct the travel part (times, transport,
  // vehicle, companions, tickets); the applicant's identity, project and objectives stay as approved
  const correcting = !draftLike && !!id && (!!user?.isAdmin || !!user?.isAdminAffairs) && !['claimed', 'cancelled', 'rejected'].includes(status)
  const editable = draftLike || correcting
  const set = <K extends keyof MissionDraft>(k: K, v: MissionDraft[K]) => { setDraft((d) => ({ ...d, [k]: v })); setSaved(false) }
  const patchObjective = (i: number, p: Partial<ObjectiveDraft>) => { setObjectives((os) => os.map((o, j) => (j === i ? { ...o, ...p } : o))); setSaved(false) }
  const patchVisitee = (i: number, p: Partial<Visitee>) => set('visitees', draft.visitees.map((v, j) => (j === i ? { ...v, ...p } : v)))
  const patchLeg = (dir: Direction, p: Partial<LegDraft>) => {
    setSaved(false)
    setLegs((ls) => {
      const old = ls.find((l) => l.direction === dir)!
      return ls.map((l) => {
        if (l.direction === dir) return { ...l, ...p }
        // the return trip mirrors the outbound route while nobody has typed a different one
        if (dir === 'out' && l.direction === 'back' && (p.origin !== undefined || p.destination !== undefined) && l.origin === old.destination && l.destination === old.origin) {
          return { ...l, origin: p.destination ?? old.destination, destination: p.origin ?? old.origin }
        }
        if (dir === 'out' && l.direction === 'back' && p.transport !== undefined && (l.transport === old.transport || !l.transport)) return { ...l, transport: p.transport, vehicle: { ...(p.vehicle ?? old.vehicle) } }
        return l
      })
    })
  }

  const filled = objectives.filter((o) => o.title.trim())
  const checks = useMemo(() => objectives.map(checkObjective), [objectives])
  const executives = people.filter((p) => roles.some((r) => r.userId === p.id && r.role === 'executive'))
  const approvers = executives.filter((p) => p.id !== user?.id || user?.isAdmin)
  useEffect(() => {
    if (!draft.approverId && approvers.length === 1) setDraft((d) => (d.approverId ? d : { ...d, approverId: approvers[0].id }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvers.length])
  const project = projects.find((p) => p.id === draft.masterProjectId)

  // ---------------------------------------------------------------------------------------------- derived travel state
  const asLegs: Leg[] = legs.map((l) => ({ id: l.id ?? `draft-${l.direction}`, missionId: id ?? '', ...l }))
  const participants: Participant[] = tData?.participants ?? []
  const requester: Participant = participants.find((p) => p.role === 'requester') ?? {
    id: 'me', missionId: id ?? '', role: 'requester', userId: user?.id ?? null, fullName: user?.name ?? '', personnelCode: hr?.personnelCode ?? '', nationalId: hr?.nationalId ?? '',
    birthDate: hr?.birthDate ?? null, phone: profile?.phone ?? '', position: user?.position ?? '', orgUnit: hr?.orgUnit ?? '', sort: 0,
  }
  const travellers = participants.length ? participants : [requester]
  const legProblems = checkLegs(asLegs)
  const anyTicketed = legs.some((l) => !(l.direction === 'back' && l.deferred) && isTicketed(l.transport))

  const basicsErrors = (): string[] => [
    ...(!draft.masterProjectId ? ['پروژه را انتخاب کنید.'] : []),
    ...(!draft.destination.trim() ? ['محل بازدید را بنویسید.'] : []),
  ]
  const goalErrors = (): string[] => [
    ...(!filled.length ? ['حداقل یک هدف برای مأموریت لازم است.'] : []),
    ...(filled.some((o) => !o.measure.trim()) ? ['برای هر هدف معیار تحقق بنویسید تا بتوان نتیجه را سنجید.'] : []),
  ]
  const planErrors = (): string[] => (plan ? checkPlan(plan, draft.startDate, draft.endDate).errors : id ? [] : ['برنامهٔ بازدید را در مرحلهٔ ۴ بچینید.'])
  const stepState: StepState[] = [
    basicsErrors().length ? (id ? 'warn' : 'todo') : 'done',
    goalErrors().length ? (objectives.some((o) => o.title.trim()) ? 'warn' : 'todo') : 'done',
    legProblems.length ? (legs.some((l) => l.origin || l.proposedDate || l.transport) ? 'warn' : 'todo') : 'done',
    !plan ? 'todo' : planErrors().length ? 'warn' : 'done',
    draftLike ? 'todo' : 'done',
  ]

  // ---------------------------------------------------------------------------------------------- saving
  /** the mission row, with the cities, dates and ticket flag taken from the legs (they are the source now) */
  async function saveMission(): Promise<string | null> {
    const out = legs.find((l) => l.direction === 'out')!, back = legs.find((l) => l.direction === 'back')!
    // an open return still gives the estimated end date
    const next: MissionDraft = {
      ...draft,
      requesterPosition: draft.requesterPosition || user?.position || '',
      originCity: out.origin.trim() || draft.originCity,
      destinationCity: out.destination.trim() || draft.destinationCity,
      startDate: isDate(out.proposedDate) ? out.proposedDate : draft.startDate,
      endDate: isDate(back.proposedDate) ? back.proposedDate : isDate(out.proposedDate) && out.proposedDate > draft.endDate ? out.proposedDate : draft.endDate,
      needsTicket: legs.some((l) => l.transport) ? anyTicketed : draft.needsTicket,
      companions: participants.filter((p) => p.role === 'companion').map((p) => p.fullName).filter(Boolean),
    }
    if (next.endDate < next.startDate) next.endDate = next.startDate
    try {
      if (correcting && id) {
        // only the fields that follow the travel plan; objectives and the request itself are not touched
        await useMissionStore.getState().repo.updateMission(id, { originCity: next.originCity, destinationCity: next.destinationCity, startDate: next.startDate, endDate: next.endDate, needsTicket: next.needsTicket, companions: next.companions, ticketNote: next.ticketNote })
        setDraft(next)
        return id
      }
      const newId = await saveRequest(next, filled, id)
      setDraft(next)
      if (!id) { setId(newId); setLegsFrom(newId); loadTravel(newId) }
      return newId
    } catch { return null }
  }
  async function saveLegs(missionId: string): Promise<boolean> {
    const touched = legs.filter((l) => l.origin || l.destination || l.transport || l.proposedDate || l.proposedTime || l.note || l.deferred)
    if (!touched.length) return true
    return runTravel(async () => { for (const l of touched) await saveLeg(missionId, l) })
  }
  /** save what the current step changed */
  async function saveStep(): Promise<string | null> {
    if (!editable) return id ?? null
    // a draft needs only its project to be saved; the rest is checked when it is sent
    // (in correction mode the project is locked and not saved, so it is not checked)
    const e = draft.masterProjectId || correcting ? [] : ['پروژه را انتخاب کنید.']
    setErrors(e)
    if (e.length) { setStep(0); return null }
    setSaving(true)
    const mid = await saveMission()
    const ok = mid ? await saveLegs(mid) : false
    setSaving(false)
    if (ok) setSaved(true)
    return ok ? mid : null
  }
  async function goStep(n: number) {
    if (n === step) return
    if (editable && (step < REVIEW || !id)) { if (!(await saveStep())) return }
    setErrors([])
    setStep(n)
    document.getElementById('ms-main')?.scrollTo({ top: 0, behavior: 'smooth' })
  }
  async function submit() {
    const e = [...basicsErrors(), ...goalErrors(), ...legProblems.map((p) => p.text), ...planErrors()]
    setErrors(e)
    if (e.length) return
    const mid = await saveStep()
    if (!mid) return
    // the request is sent by signing it: show the whole draft as a paper, with «امضا و ارسال» under it
    go({ kind: 'mission', id: mid, open: 0 })
  }

  const legsSummary = (
    <ul className="flex flex-col gap-1 text-[12.5px]">{asLegs.map((l) => <li key={l.direction}><LegLine l={l} /></li>)}</ul>
  )

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div>
        <button className="ms-btn ms-btn-ghost ms-btn-sm mb-2" onClick={() => (id ? go({ kind: 'mission', id }) : go({ kind: 'list' }))}><ArrowRight size={14} aria-hidden /> بازگشت</button>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="ms-eyebrow mb-1">{id ? `${bundle?.mission.code ?? ''} · ${editable ? 'ویرایش درخواست' : 'مشاهدهٔ درخواست'}` : 'درخواست جدید'}</p>
            <h1 className="text-[22px] font-black leading-9">درخواست مأموریت</h1>
          </div>
        </div>
        {status === 'returned' && bundle?.mission.managerComment && (
          <p className="mt-2 rounded-xl px-4 py-3 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--ms-warn) 14%, transparent)', border: '1px solid color-mix(in srgb, var(--ms-warn) 35%, transparent)' }}><b>نظر مجری طرح:</b> {bundle.mission.managerComment}</p>
        )}
      </div>

      <nav className="ms-wiz" aria-label="مراحل درخواست">
        {STEPS.map((s, i) => (
          <button key={s.title} className={`${i === step ? 'is-on' : ''} ${stepState[i] === 'done' ? 'is-done' : stepState[i] === 'warn' ? 'is-warn' : ''}`} aria-current={i === step ? 'step' : undefined} disabled={saving || (i > 0 && !id && step !== i)} onClick={() => goStep(i)}>
            <span className="ms-wiz-n">{stepState[i] === 'done' ? <Check size={12} aria-hidden /> : stepState[i] === 'warn' ? <CircleAlert size={12} aria-hidden /> : null}مرحلهٔ {faNum(i + 1)}</span>
            <b>{s.title}</b>
            <span className="ms-muted hidden sm:block">{s.sub}</span>
          </button>
        ))}
      </nav>

      {correcting && <p className="rounded-xl px-4 py-3 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--ms-warn) 14%, transparent)', border: '1px solid color-mix(in srgb, var(--ms-warn) 35%, transparent)' }}><b>حالت اصلاح ({user?.isAdmin ? 'مدیر سامانه' : 'امور اداری'}):</b> زمان‌ها، وسیلهٔ نقلیه و همراهان قابل اصلاح است (بلیت و خودرو در صفحهٔ مأموریت)؛ مشخصات متقاضی، پروژه و اهداف قفل است. هر اصلاح در تاریخچه ثبت می‌شود و امضاهای فرم‌ها باطل می‌شود تا دوباره امضا شوند.</p>}
      {!editable && <p className="ms-card-flat p-4 text-[12.5px] leading-7">این درخواست ارسال شده و دیگر ویرایش‌پذیر نیست. فرم بلیت، بلیت‌ها و کلیم در صفحهٔ مأموریت پیگیری می‌شوند.</p>}
      {travelError && <p role="alert" className="flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-[12.5px]" style={{ background: 'color-mix(in srgb, var(--ms-bad) 12%, transparent)' }}>{travelError}<button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={clearTravelError}>بستن</button></p>}

      <fieldset disabled={!editable} className="contents">
        {step === 0 && (
          <>
            <fieldset disabled={correcting} className="contents">
            <IdentityCard p={requester} />
            <Card className="p-5">
              <SectionHead eyebrow="مأموریت" title="پروژه و محل بازدید" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="پروژه مرتبط *" hint={project?.projectType ? `نوع قرارداد: ${project.projectType}` : undefined}>
                  <select className="ms-select" value={draft.masterProjectId ?? ''} onChange={(e) => set('masterProjectId', e.target.value)}>
                    <option value="">انتخاب پروژه…</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </Field>
                <Field label="حوزه کاری شما در این بازدید" hint={DISCIPLINE_HINT[draft.discipline]}>
                  <select className="ms-select" value={draft.discipline} onChange={(e) => set('discipline', e.target.value as MissionDiscipline)}>
                    {Object.entries(DISCIPLINE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
                <Field label="نوع بازدید">
                  <select className="ms-select" value={draft.visitType} onChange={(e) => set('visitType', e.target.value as VisitType)}>
                    {Object.entries(VISIT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
                <Field label="محل بازدید *"><input className="ms-input" value={draft.destination} onChange={(e) => set('destination', e.target.value)} placeholder="مثلاً کارخانهٔ سازنده" /></Field>
                <Field label="محل دقیق / آدرس" className="sm:col-span-2"><input className="ms-input" value={draft.locationDetail} onChange={(e) => set('locationDetail', e.target.value)} placeholder="اختیاری" /></Field>
                <Field label="مجری طرح (تأییدکننده درخواست و گزارش)" className="sm:col-span-2" hint="فقط افرادی که در «نقش‌ها» به‌عنوان مجری طرح تعریف شده‌اند.">
                  <select className="ms-select" value={draft.approverId ?? ''} onChange={(e) => set('approverId', e.target.value || null)}>
                    <option value="">{approvers.length ? 'انتخاب مجری طرح…' : executives.length ? 'مجری دیگری جز خودتان تعریف نشده است' : 'هنوز مجری طرحی در «نقش‌ها» تعریف نشده'}</option>
                    {approvers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.position ? ` — ${p.position}` : ''}</option>)}
                  </select>
                </Field>
              </div>
            </Card>

            </fieldset>
            <Card className="p-5">
              <SectionHead eyebrow="همراهان" title="همراهان در مأموریت" sub="برای همکاران دارای حساب، مشخصات از مدیریت کاربران خوانده می‌شود؛ برای بقیه، مشخصات کامل و معتبر لازم است." />
              {id ? <CompanionsEditor missionId={id} participants={participants} canEdit={editable} /> : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="ms-muted text-[12.5px]">همراهان پس از ذخیرهٔ پیش‌نویس اضافه می‌شوند (پروژه را انتخاب کرده باشید).</p>
                  <button className="ms-btn ms-btn-sm" disabled={saving} onClick={() => saveStep()}><UsersRound size={14} aria-hidden /> ذخیره و افزودن همراه</button>
                </div>
              )}
            </Card>
            <fieldset disabled={correcting} className="contents">
            <Card className="p-5">
              <SectionHead eyebrow="ملاقات" title="افراد و شرکت‌های مورد ملاقات" action={<button className="ms-btn ms-btn-sm" onClick={() => set('visitees', [...draft.visitees, { name: '', org: '', role: '' }])}><Plus size={13} aria-hidden /> افزودن</button>} />
              {draft.visitees.length === 0 ? <p className="ms-muted text-[12.5px]">هنوز کسی اضافه نشده است. نام طرف‌های ملاقات در سؤال‌های گزارش‌گیری استفاده می‌شود.</p> : (
                <ul className="flex flex-col gap-3">
                  {draft.visitees.map((v, i) => (
                    <li key={i} className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                      <input className="ms-input" aria-label="نام" placeholder="نام" value={v.name} onChange={(e) => patchVisitee(i, { name: e.target.value })} />
                      <input className="ms-input" aria-label="شرکت" placeholder="شرکت / سازمان" value={v.org} onChange={(e) => patchVisitee(i, { org: e.target.value })} />
                      <input className="ms-input" aria-label="سمت" placeholder="سمت" value={v.role} onChange={(e) => patchVisitee(i, { role: e.target.value })} />
                      <button className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="حذف" onClick={() => set('visitees', draft.visitees.filter((_, j) => j !== i))}><Trash2 size={15} aria-hidden /></button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            </fieldset>
          </>
        )}

        {step === 1 && (
          <fieldset disabled={correcting} className="contents">
            <Card className="p-5">
              <SectionHead eyebrow="اهداف" title="اهداف مأموریت" sub="هر هدف = یک اقدام مشخص + معیاری که نشان دهد محقق شده است" action={<button className="ms-btn ms-btn-sm" onClick={() => { setObjectives((o) => [...o, EMPTY_OBJECTIVE()]); setSaved(false) }}><Plus size={13} aria-hidden /> هدف جدید</button>} />
              <ul className="flex flex-col gap-4">
                {objectives.map((o, i) => {
                  const c = checks[i]
                  return (
                    <li key={o.id ?? i} className="ms-card-flat p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-[12px] font-extrabold">هدف {faNum(i + 1)}</span>
                        <span className="flex items-center gap-2">
                          {o.title.trim() && <Pill tone={c.score >= 80 ? 'good' : c.score >= 50 ? 'warn' : 'bad'}>{c.score >= 80 ? 'هدف خوب' : c.score >= 50 ? 'قابل بهبود' : 'مبهم'}</Pill>}
                          {objectives.length > 1 && <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label="حذف هدف" onClick={() => setObjectives((os) => os.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden /></button>}
                        </span>
                      </div>
                      <div className="grid gap-3">
                        <Field label="هدف"><input className="ms-input" value={o.title} onChange={(e) => patchObjective(i, { title: e.target.value })} placeholder="مثلاً: دریافت برنامه زمانی تحویل شیرهای ۳۶ اینچ از سازنده" /></Field>
                        <Field label="معیار تحقق">
                          <input className="ms-input" value={o.measure} onChange={(e) => patchObjective(i, { measure: e.target.value })} placeholder="چه چیزی نشان می‌دهد هدف محقق شد؟" />
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {(MEASURE_SUGGESTIONS[o.topicKey] ?? MEASURE_SUGGESTIONS['']).map((s) => <button key={s} type="button" className="ms-chip" style={{ fontSize: 11 }} onClick={() => patchObjective(i, { measure: s })}>{s}</button>)}
                          </div>
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="موضوع مرتبط (برای گزارش‌گیری)">
                            <select className="ms-select" value={o.topicKey} onChange={(e) => patchObjective(i, { topicKey: e.target.value })}>{TOPIC_KEYS_FOR_OBJECTIVES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
                          </Field>
                          <Field label="اولویت">
                            <select className="ms-select" value={o.priority} onChange={(e) => patchObjective(i, { priority: e.target.value as Priority })}>{Object.entries(PRIORITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                          </Field>
                        </div>
                      </div>
                      {o.title.trim() && c.tips.length > 0 && (
                        <ul className="mt-3 flex flex-col gap-1">{c.tips.map((t) => <li key={t} className="flex items-start gap-2 text-[11.5px] leading-6" style={{ color: 'var(--ms-warn)' }}><Lightbulb size={13} className="mt-1.5 shrink-0" aria-hidden /> {t}</li>)}</ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Card>

            <Card className="p-5">
              <SectionHead eyebrow="موضوعات" title="موضوعات، مسائل و خروجی مورد انتظار" sub="این‌ها پایهٔ سؤال‌های گزارش‌گیری پس از بازدید است." />
              <div className="grid gap-4">
                <Field label="موضوعات، مشکلات و مسائل مورد بررسی"><textarea className="ms-textarea" value={draft.topicsOfInterest} onChange={(e) => set('topicsOfInterest', e.target.value)} placeholder="مثلاً: تأخیر شیرآلات ۳۶ اینچ، وضعیت بازرسی کارخانه" /></Field>
                <Field label="خروجی مورد انتظار از مأموریت"><textarea className="ms-textarea" value={draft.expectedOutput} onChange={(e) => set('expectedOutput', e.target.value)} placeholder="مثلاً: برنامه تحویل مکتوب و صورتجلسه با سازنده" /></Field>
              </div>
            </Card>
          </fieldset>
        )}

        {step === 2 && (
          <Card className="p-5">
            <SectionHead eyebrow="سفر" title="مسیر، زمان و وسیلهٔ نقلیه" sub="برای هر مسیر، زمان پیشنهادی حرکت و وسیلهٔ نقلیه را انتخاب کنید؛ این زمان کنار زمان قطعی بلیت نگه داشته می‌شود. ساعت‌ها ۲۴ ساعته‌اند (مثلاً ۱۹:۳۰)." />
            <TripEditor legs={legs} onChange={patchLeg} disabled={!editable} />
            {anyTicketed && <Field label="توضیح برای تهیهٔ بلیت (سقف قیمت، شرکت ترجیحی…)" className="mt-4"><input className="ms-input" value={draft.ticketNote} onChange={(e) => set('ticketNote', e.target.value)} placeholder="اختیاری" /></Field>}
            {legProblems.length > 0 && legs.some((l) => l.origin || l.proposedDate || l.transport) && <ul className="mt-3 text-[12px] leading-7" style={{ color: 'var(--ms-warn)' }}>{legProblems.map((p) => <li key={p.text}>• {p.text}</li>)}</ul>}
            {legProblems.length === 0 && (() => {
              const o = legs[0], b = legs[1]
              if (!isDate(o.proposedDate) || !isDate(b.proposedDate)) return null
              const days = Math.round((Date.parse(b.proposedDate) - Date.parse(o.proposedDate)) / 86400000) + 1
              const h = !b.deferred && isTime(o.proposedTime) && isTime(b.proposedTime) ? (toMinutes(b.proposedDate, b.proposedTime) - toMinutes(o.proposedDate, o.proposedTime)) / 60 : null
              return <p className="ms-ink2 mt-3 text-[12px]">مدت {b.deferred ? 'تقریبی ' : ''}مأموریت: {faNum(days)} روز تقویمی{h != null ? ` (${faNum(Math.round(h * 10) / 10)} ساعت)` : ''}</p>
            })()}
          </Card>
        )}

        {step === 3 && (
          <Card className="p-5">
            <SectionHead eyebrow="برنامه" title="برنامهٔ بازدید" sub="چه ایستگاه‌هایی، کدام روز و چه ساعتی. هر ایستگاه یک راهنما و چک‌لیست «چه چیزهایی را ببین» دارد؛ همین برنامه صبح هر روز یادآوری می‌شود و گزارش شب و گزارش نهایی بر پایهٔ آن پرسیده می‌شود. همراهان همین برنامهٔ مشترک را دنبال می‌کنند." />
            {id
              ? <PlanEditor missionId={id} discipline={draft.discipline} visitType={draft.visitType} start={draft.startDate} end={draft.endDate} editable={draftLike || !!user?.isAdmin} onItems={setPlan} />
              : <p className="ms-muted text-[12.5px]">برنامه پس از ذخیرهٔ پیش‌نویس چیده می‌شود.</p>}
          </Card>
        )}

        {step === REVIEW && (
          <>
            <Card className="p-5">
              <SectionHead eyebrow="بازبینی" title="خلاصهٔ درخواست" />
              <dl className="grid gap-x-8 gap-y-2 text-[12.5px] sm:grid-cols-2">
                <div><dt className="ms-muted text-[11px] font-bold">پروژه</dt><dd className="font-bold">{project?.name ?? '—'}</dd></div>
                <div><dt className="ms-muted text-[11px] font-bold">محل بازدید</dt><dd className="font-bold">{draft.destination || '—'}</dd></div>
                <div><dt className="ms-muted text-[11px] font-bold">مسافران</dt><dd className="font-bold">{travellers.map((p) => p.fullName).join('، ')}</dd></div>
                <div><dt className="ms-muted text-[11px] font-bold">مجری طرح</dt><dd className="font-bold">{people.find((p) => p.id === draft.approverId)?.name ?? '—'}</dd></div>
                <div><dt className="ms-muted text-[11px] font-bold">اهداف</dt><dd className="font-bold">{faNum(filled.length)} هدف</dd></div>
                <div><dt className="ms-muted text-[11px] font-bold">برنامهٔ بازدید</dt><dd className="font-bold">{plan ? `${faNum(plan.length)} ایستگاه` : '—'}</dd></div>
                <div><dt className="ms-muted text-[11px] font-bold">افراد مورد ملاقات</dt><dd className="font-bold">{draft.visitees.filter((v) => v.name.trim()).map((v) => v.name).join('، ') || '—'}</dd></div>
                <div className="sm:col-span-2"><dt className="ms-muted text-[11px] font-bold">مسیرها</dt><dd>{legsSummary}</dd></div>
              </dl>
              {errors.length === 0 && (basicsErrors().length > 0 || goalErrors().length > 0 || legProblems.length > 0 || planErrors().length > 0) && (
                <ul className="mt-4 text-[12px] leading-7" style={{ color: 'var(--ms-warn)' }}>{[...basicsErrors(), ...goalErrors(), ...legProblems.map((p) => p.text), ...planErrors()].map((t) => <li key={t}>• {t}</li>)}</ul>
              )}
            </Card>
            <Card className="p-5">
              <SectionHead eyebrow="پس از ارسال" title="مسیر درخواست" />
              <ol className="ms-ink2 flex flex-col gap-1 text-[12.5px] leading-7">
                <li>۱. مجری طرح درخواست را بررسی و تأیید می‌کند.</li>
                {legs.some((l) => l.transport && l.transport !== 'personal_car' && !(l.direction === 'back' && l.deferred)) ? <>
                  <li>۲. امور اداری فرم درخواست تهیهٔ بلیت را صادر می‌کند؛ این فرم را شما، سپس مجری طرح و امور اداری امضا می‌کنید.</li>
                  <li>۳. پشتیبانی بلیت یا خودرو را تهیه و ثبت می‌کند و در کارتابل به شما اطلاع داده می‌شود.</li>
                </> : <li>۲. چون وسیله‌ای برای تهیه نیست، مأموریت بلافاصله برای اجرا آماده می‌شود.</li>}
                <li>پس از بازدید و تأیید گزارش، کلیم هزینه‌های مأموریت اداری محاسبه و توسط امور اداری تأیید می‌شود.</li>
              </ol>
            </Card>
            <Card className="p-5">
              <SectionHead eyebrow="پیوست" title="مستندات مرتبط" />
              {id ? <EvidencePanel missionId={id} kinds={['file', 'letter', 'technical', 'minutes']} topicKey="" compact /> : <p className="ms-muted text-[12.5px]">پس از ذخیره می‌توانید مدارک را پیوست کنید.</p>}
            </Card>
          </>
        )}
      </fieldset>

      {errors.length > 0 && (
        <ul role="alert" className="rounded-xl px-5 py-3 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--ms-bad) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--ms-bad) 35%, transparent)' }}>
          {errors.map((e) => <li key={e}>• {e}</li>)}
        </ul>
      )}

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3" style={{ background: 'color-mix(in srgb, var(--ms-panel) 94%, transparent)', backdropFilter: 'blur(12px)', border: '1px solid var(--ms-line-2)', boxShadow: 'var(--ms-shadow)' }}>
        <p className="ms-ink2 flex items-center gap-2 text-[12px]">
          {saving ? <><Loader2 size={14} className="animate-spin" aria-hidden /> در حال ذخیره…</> : saved ? <><Check size={14} style={{ color: 'var(--ms-good)' }} aria-hidden /> ذخیره شد</> : `مرحلهٔ ${faNum(step + 1)} از ${faNum(STEPS.length)}`}
        </p>
        <div className="flex flex-wrap gap-2">
          {step > 0 && <button className="ms-btn" disabled={saving} onClick={() => goStep(step - 1)}><ArrowRight size={14} aria-hidden /> قبلی</button>}
          {editable && <button className="ms-btn" disabled={saving} onClick={() => saveStep()}><Save size={14} aria-hidden /> {correcting ? 'ذخیرهٔ اصلاحات' : 'ذخیرهٔ پیش‌نویس'}</button>}
          {step < STEPS.length - 1 ? (
            <button className="ms-btn ms-btn-primary" disabled={saving} onClick={() => goStep(step + 1)}>بعدی <ArrowLeft size={14} aria-hidden /></button>
          ) : correcting ? (
            <button className="ms-btn ms-btn-primary" disabled={saving} onClick={async () => { if (await saveStep()) go({ kind: 'mission', id: id! }) }}><Check size={14} aria-hidden /> ذخیره و بازگشت به مأموریت</button>
          ) : editable ? (
            <button className="ms-btn ms-btn-primary" disabled={saving} onClick={submit}><Send size={14} aria-hidden /> دیدن پیش‌نویس و امضا</button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
