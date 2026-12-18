import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, BadgeCheck, Lock, CircleCheckBig, ClipboardList, FileSearch, Flag, Hammer, Microscope, RotateCcw, ShieldCheck, Sparkles, Undo2, UserRound, type LucideIcon } from 'lucide-react'
import type { ImIssue, ImStage } from '../../types'
import { IM_STAGE_ORDER } from '../../lib/imModel'
import type { WfTransition } from '../../lib/imWorkflow'

/**
 * Where an issue stands in its life cycle, said plainly: a stepper with an icon per stage, then a card for the current
 * stage — what it means, who acts now, what to do (with a link to the tab where it is done) — and the moves the signed-in
 * person may make, each with what happens when it is pressed. A move forward animates the line to the new stage.
 */

type Role = 'owner' | 'follow_up' | 'pursuer' | 'approver'
export const ROLE_FA: Record<Role, string> = { owner: 'مالک مسئله', follow_up: 'پیگیری‌کننده', pursuer: 'مسئول انجام', approver: 'مسئول تأیید' }
export type GuideTab = 'analysis' | 'tasks' | 'overview'

interface StageInfo { icon: LucideIcon; c: string; short: string; means: string; who: Role[]; todo: string; tab?: GuideTab; tabLabel?: string }
export const STAGE_INFO: Record<string, StageInfo> = {
  registered: { icon: Flag, c: '#64748b', short: 'ثبت', means: 'مسئله ثبت شده و منتظر بررسی اولیه است.', who: ['follow_up', 'owner'], todo: 'شرح مسئله را بخوانید؛ اگر واقعی و کامل است، مسئول انجام و سررسید را تعیین و آن را «اعتبارسنجی» کنید. اگر تکراری یا نامعتبر است، تکراری یا ابطال اعلام کنید.' },
  validated: { icon: BadgeCheck, c: '#0ea5e9', short: 'تأیید اولیه', means: 'مسئله واقعی و پذیرفته شده است؛ حالا باید معلوم شود چرا رخ داده.', who: ['pursuer', 'follow_up'], todo: 'به «تحلیل علت» بروید و با روش ۵ چرا یا استخوان ماهی علت ریشه‌ای را پیدا کنید، سپس مسئله را به مرحلهٔ «تحلیل علت» ببرید.', tab: 'analysis', tabLabel: 'رفتن به تحلیل علت' },
  analysis: { icon: Microscope, c: '#6366f1', short: 'تحلیل علت', means: 'در حال یافتن علت ریشه‌ای مسئله.', who: ['pursuer'], todo: 'تحلیل را کامل کنید و علت ریشه‌ای را ثبت کنید. وقتی علت روشن شد، برای رفع آن «برنامهٔ اقدام» بچینید.', tab: 'analysis', tabLabel: 'ادامهٔ تحلیل علت' },
  action_plan: { icon: ClipboardList, c: '#8b5cf6', short: 'برنامه اقدام', means: 'علت معلوم است؛ کارهای لازم برای رفع آن تعریف می‌شود.', who: ['pursuer', 'follow_up'], todo: 'در «اقدامات» برای هر کار مجری و مهلت بگذارید. وقتی برنامه آماده شد، مسئله را به «در حال رفع» ببرید.', tab: 'tasks', tabLabel: 'تعریف اقدام‌ها' },
  in_progress: { icon: Hammer, c: '#f59e0b', short: 'در حال رفع', means: 'اقدام‌ها در حال اجرا هستند.', who: ['pursuer'], todo: 'اقدام‌ها را انجام و در «اقدامات» ثبت کنید. وقتی همه انجام شد، نتیجه را با شواهد برای بررسی بفرستید.', tab: 'tasks', tabLabel: 'اقدام‌های باز' },
  resolution_review: { icon: FileSearch, c: '#0d9488', short: 'بررسی نتیجه', means: 'رفع مسئله اعلام شده و نتیجه باید بررسی شود.', who: ['approver', 'follow_up'], todo: 'خلاصهٔ رفع، معیار پذیرش و شواهد را ببینید؛ اگر قانع‌کننده است تأیید کنید، وگرنه با ذکر دلیل برای اصلاح برگردانید.' },
  effectiveness_check: { icon: ShieldCheck, c: '#10b981', short: 'اثربخشی', means: 'مدتی بعد بررسی می‌شود که مسئله واقعاً تکرار نشده باشد.', who: ['approver', 'follow_up'], todo: 'اگر مسئله برنگشته و اقدام‌ها اثر داشته‌اند، مسئله را ببندید.' },
  closed: { icon: CircleCheckBig, c: '#059669', short: 'بسته', means: 'مسئله حل و بسته شده است.', who: [], todo: 'کاری باقی نمانده. اگر مسئله دوباره رخ داد، آن را بازگشایی کنید.' },
  returned: { icon: Undo2, c: '#ef4444', short: 'برگشتی', means: 'نتیجهٔ رفع پذیرفته نشد و برای اصلاح برگشته است.', who: ['pursuer'], todo: 'دلیل برگشت را در «تاریخچه» ببینید، کار را اصلاح کنید و دوباره برای بررسی بفرستید.', tab: 'tasks', tabLabel: 'اصلاح اقدام‌ها' },
  reopened: { icon: RotateCcw, c: '#f97316', short: 'بازگشایی', means: 'مسئلهٔ بسته‌شده دوباره رخ داده و باز شده است.', who: ['follow_up', 'pursuer'], todo: 'بررسی کنید چرا اقدام‌های قبلی کافی نبود و تحلیل یا برنامهٔ اقدام را به‌روز کنید.', tab: 'analysis', tabLabel: 'بازنگری تحلیل' },
  cancelled: { icon: Undo2, c: '#94a3b8', short: 'ابطال', means: 'مسئله ابطال شده است.', who: [], todo: 'کاری لازم نیست.' },
  duplicate: { icon: Undo2, c: '#94a3b8', short: 'تکراری', means: 'این مسئله تکراری اعلام شده و پیگیری در مسئلهٔ اصلی ادامه دارد.', who: [], todo: 'مسئلهٔ اصلی را دنبال کنید.' },
}

/** what pressing a move does, in one line */
const MOVE_FA: Record<string, string> = {
  validated: 'مسئله پذیرفته می‌شود و نوبت پیدا کردن علت می‌رسد.',
  analysis: 'تحلیل علت آغاز می‌شود.',
  action_plan: 'علت ثبت‌شده مبنا قرار می‌گیرد و نوبت تعریف اقدام‌ها می‌رسد.',
  in_progress: 'اجرای اقدام‌ها آغاز می‌شود و مهلت‌ها شمرده می‌شود.',
  resolution_review: 'رفع مسئله اعلام و برای بررسی مسئول تأیید فرستاده می‌شود.',
  effectiveness_check: 'نتیجه پذیرفته می‌شود و اثربخشی آن مدتی پایش می‌شود.',
  closed: 'مسئله بسته می‌شود (شرایط بستن باید برقرار باشد).',
  returned: 'نتیجه رد و برای اصلاح به مسئول انجام برگردانده می‌شود.',
  reopened: 'مسئله دوباره باز می‌شود.',
  cancelled: 'مسئله ابطال می‌شود (دلیل لازم است).',
  duplicate: 'مسئله تکراری اعلام می‌شود (شناسهٔ مسئلهٔ اصلی را بنویسید).',
}
const BACK = new Set(['returned', 'cancelled', 'duplicate', 'reopened'])

const personOf = (issue: ImIssue, r: Role) => r === 'owner' ? issue.ownerId : r === 'follow_up' ? issue.followUpId : r === 'pursuer' ? issue.pursuerId : issue.approverId

export function StageGuide({ issue, stage, label, next, transitions, roles, name, pending, onPick, onTab, need }: {
  issue: ImIssue; stage: ImStage; label: (s: string) => string; next: WfTransition[]; transitions: WfTransition[]; roles: string[]
  name: (id: string | null | undefined) => string; pending: string | null; onPick: (to: string) => void; onTab?: (t: GuideTab) => void
  /** what is still missing before a move can be made (null = ready) */
  need?: (to: string) => { text: string; tab?: GuideTab; label?: string } | null
}) {
  const info = STAGE_INFO[stage] ?? STAGE_INFO.registered
  const curIdx = IM_STAGE_ORDER.indexOf(stage)
  // a stage outside the main line (returned, reopened…) sits on the line where work resumes
  const at = curIdx >= 0 ? curIdx : stage === 'returned' ? IM_STAGE_ORDER.indexOf('in_progress') : stage === 'reopened' ? IM_STAGE_ORDER.indexOf('analysis') : 0
  const prev = useRef(stage)
  const [moved, setMoved] = useState<string | null>(null)
  useEffect(() => {
    if (prev.current !== stage) { setMoved(label(stage)); prev.current = stage; const t = setTimeout(() => setMoved(null), 2600); return () => clearTimeout(t) }
  }, [stage, label])

  const actors = info.who.map((r) => ({ r, id: personOf(issue, r) })).filter((x) => x.id)
  const mine = info.who.some((r) => roles.includes(r)) || next.some((t) => !BACK.has(t.to))
  // nobody here may move it: who can
  const movers = [...new Set(transitions.filter((t) => t.from === stage && !BACK.has(t.to)).flatMap((t) => t.allowedRoles))].filter((r): r is Role => r in ROLE_FA)
  const forward = next.filter((t) => !BACK.has(t.to)), backward = next.filter((t) => BACK.has(t.to))
  // the filled line runs from the first stage's dot to the current one's
  const pct = (at / (IM_STAGE_ORDER.length - 1)) * 100

  return (
    <div className="sg" style={{ '--sc': info.c } as CSSProperties}>
      <ol className="sg-line" aria-label="مراحل چرخهٔ عمر مسئله" style={{ '--pct': `${pct}%` } as CSSProperties}>
        {IM_STAGE_ORDER.map((s, i) => {
          const si = STAGE_INFO[s], Icon = si.icon
          const state = stage === 'closed' || i < at ? 'done' : i === at ? 'cur' : 'todo'
          return (
            <li key={s} className={`sg-step is-${state}`} style={{ '--c': si.c } as CSSProperties} aria-current={state === 'cur' ? 'step' : undefined} title={`${label(s)} — ${si.means}`}>
              <span className="sg-dot"><Icon size={15} aria-hidden /></span>
              <span className="sg-lbl">{si.short}</span>
            </li>
          )
        })}
      </ol>
      {moved && <div className="sg-moved" role="status"><Sparkles size={14} aria-hidden /> مسئله به مرحلهٔ «{moved}» رفت</div>}

      <div className="sg-now">
        <div className="sg-now-h">
          <span className="sg-now-ico"><info.icon size={18} aria-hidden /></span>
          <div><small>مرحلهٔ فعلی{curIdx >= 0 ? ` (گام ${(curIdx + 1).toLocaleString('fa-IR')} از ${IM_STAGE_ORDER.length.toLocaleString('fa-IR')})` : ''}</small><b>{label(stage)}</b></div>
        </div>
        <p className="sg-means">{info.means}</p>
        {info.who.length > 0 && (
          <p className="sg-who"><UserRound size={13} aria-hidden /> اقدام با {actors.length ? actors.map((a) => <b key={a.r}>{name(a.id)} <em>({ROLE_FA[a.r]})</em></b>) : <b>{info.who.map((r) => ROLE_FA[r]).join(' یا ')} (هنوز تعیین نشده)</b>}</p>
        )}
        <div className={`sg-todo ${mine ? 'is-mine' : ''}`}>
          <b>{mine ? 'کاری که شما باید انجام دهید' : 'کاری که باید انجام شود'}</b>
          <p>{info.todo}</p>
          {info.tab && onTab && <button type="button" className="sg-go" onClick={() => onTab(info.tab!)}>{info.tabLabel} <ArrowLeft size={13} aria-hidden /></button>}
        </div>
      </div>

      {next.length > 0 ? (
        <div className="sg-moves">
          <b className="sg-moves-h">قدم بعدی را انتخاب کنید</b>
          <div className="sg-move-list">
            {forward.map((t) => <Move key={t.to} t={t} on={pending === t.to} label={label} onPick={onPick} need={need?.(t.to) ?? null} onTab={onTab} />)}
          </div>
          {backward.length > 0 && <div className="sg-move-list is-back">{backward.map((t) => <Move key={t.to} t={t} on={pending === t.to} label={label} onPick={onPick} back />)}</div>}
        </div>
      ) : stage !== 'closed' && STAGE_INFO[stage]?.who.length ? (
        <p className="sg-wait">این مرحله را شما جلو نمی‌برید؛ {movers.length ? <>منتظر اقدام <b>{movers.map((r) => personOf(issue, r) ? `${name(personOf(issue, r))} (${ROLE_FA[r]})` : ROLE_FA[r]).join('، ')}</b> است.</> : 'منتظر اقدام مسئولان مسئله است.'}</p>
      ) : null}
    </div>
  )
}

function Move({ t, on, label, onPick, back, need, onTab }: { t: WfTransition; on: boolean; label: (s: string) => string; onPick: (to: string) => void; back?: boolean; need?: { text: string; tab?: GuideTab; label?: string } | null; onTab?: (t: GuideTab) => void }) {
  const si = STAGE_INFO[t.to] ?? STAGE_INFO.registered, Icon = si.icon
  if (need) {
    // not ready yet: say what is missing and go there, instead of a button that ends in an error
    return (
      <div className="sg-move is-locked" style={{ '--c': si.c } as CSSProperties}>
        <span className="sg-move-ico"><Lock size={15} aria-hidden /></span>
        <span className="sg-move-txt"><b>«{label(t.to)}»</b><small>{need.text}</small>
          {need.tab && onTab && <button type="button" className="sg-go is-sm" onClick={() => onTab(need.tab!)}>{need.label ?? 'انجام آن'} <ArrowLeft size={12} aria-hidden /></button>}</span>
      </div>
    )
  }
  return (
    <button type="button" className={`sg-move ${on ? 'on' : ''} ${back ? 'is-back' : ''}`} style={{ '--c': si.c } as CSSProperties} aria-pressed={on} onClick={() => onPick(t.to)}>
      <span className="sg-move-ico"><Icon size={16} aria-hidden /></span>
      <span className="sg-move-txt"><b>{back ? '' : 'برو به '}«{label(t.to)}»</b><small>{MOVE_FA[t.to] ?? ''}{t.requiresReason ? ' دلیل لازم است.' : ''}</small></span>
      {!back && <ArrowLeft size={15} aria-hidden className="sg-move-arrow" />}
    </button>
  )
}
