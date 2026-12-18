import { useMemo, useState, type CSSProperties } from 'react'
import { ArrowDown, CircleHelp, Lightbulb, Plus, Target, X } from 'lucide-react'

/**
 * Guided root-cause tools of an issue: the «۵ چرا» chain and the «استخوان ماهی» (Ishikawa) diagram, drawn instead of
 * plain fields. Each step says what to ask and how to tell a good answer, and any answer can be taken as the root cause.
 * The data keeps its saved shape: `whys: string[]`, `fish: { [category]: "one cause per line" }`.
 */

const fa = (n: number) => n.toLocaleString('fa-IR')

/* ───────────────────────────── ۵ چرا ───────────────────────────── */

const WHY_HINT = [
  'مسئله را همان‌طور که دیده شده بنویسید و بپرسید چرا رخ داد؟ پاسخ باید یک واقعیت قابل‌مشاهده باشد، نه حدس.',
  'حالا دربارهٔ همین پاسخ بپرسید چرا. به‌دنبال «چه چیزی» باشید، نه «چه کسی».',
  'هنوز در سطح نشانه‌اید؟ بپرسید کدام روش، قاعده یا کمبود باعث این شد.',
  'معمولاً اینجا به یک فرایند، دستورالعمل یا تصمیم مدیریتی می‌رسید.',
  'اگر با رفع این علت مسئله دیگر تکرار نمی‌شود، به علت ریشه‌ای رسیده‌اید.',
  'اگر هنوز می‌شود پرسید «چرا؟»، یک لایهٔ دیگر بروید.',
  'آخرین لایه: علتی که در کنترل سازمان است و می‌شود برایش اقدام تعریف کرد.',
]

export function FiveWhys({ problem, whys, setWhys, root, setRoot, disabled }: { problem: string; whys: string[]; setWhys: (w: string[]) => void; root: string; setRoot: (r: string) => void; disabled: boolean }) {
  // the chain shows what is filled and the next empty step (at least three to start); up to seven
  const lastFilled = whys.reduce((n, w, i) => (w.trim() ? i : n), -1)
  const shown = Math.min(7, Math.max(3, lastFilled + 2))
  const list = [...whys, '', '', '', '', '', '', ''].slice(0, shown)
  const set = (i: number, v: string) => { const n = [...list]; n[i] = v; while (n.length > 1 && !n[n.length - 1].trim() && !n[n.length - 2].trim()) n.pop(); setWhys(n) }
  const depth = list.filter((w) => w.trim()).length
  return (
    <div className="rca-why">
      <div className="rca-guide"><Lightbulb size={15} aria-hidden /><div><b>چطور پر کنیم؟</b> از خود مسئله شروع کنید و پنج بار (یا تا جایی که لازم است) بپرسید «چرا؟». هر پاسخ، موضوع پرسش بعدی است. وقتی به علتی رسیدید که با رفع آن مسئله تکرار نمی‌شود، روی «علت ریشه‌ای همین است» بزنید.</div></div>
      <div className="rca-chain">
        <div className="rca-node is-problem"><span className="rca-badge"><Target size={14} aria-hidden /></span><div><small>مسئله</small><b>{problem}</b></div></div>
        {list.map((w, i) => {
          const prev = i === 0 ? problem : list[i - 1]
          const locked = i > 0 && !list[i - 1].trim()
          const isRoot = !!w.trim() && w.trim() === root.trim()
          return (
            <div key={i} className="rca-step" style={{ '--i': i } as CSSProperties}>
              <span className="rca-arrow" aria-hidden><ArrowDown size={16} /></span>
              <div className={`rca-node ${w.trim() ? 'is-done' : ''} ${locked ? 'is-locked' : ''} ${isRoot ? 'is-root' : ''}`}>
                <span className="rca-badge">{fa(i + 1)}</span>
                <div className="rca-node-body">
                  <label htmlFor={`why-${i}`}>چرا {prev.trim() ? <q>{prev.trim().slice(0, 90)}{prev.trim().length > 90 ? '…' : ''}</q> : 'این'} رخ داد؟</label>
                  <textarea id={`why-${i}`} rows={2} value={w} disabled={disabled || locked} placeholder={locked ? 'ابتدا پاسخ مرحلهٔ قبل را بنویسید' : 'چون …'} onChange={(e) => set(i, e.target.value)} />
                  {!locked && <p className="rca-hint"><CircleHelp size={12} aria-hidden /> {WHY_HINT[i]}</p>}
                  {w.trim() && !disabled && (
                    <button type="button" className={`rca-pick ${isRoot ? 'on' : ''}`} onClick={() => setRoot(w.trim())} aria-pressed={isRoot}>
                      <Target size={12} aria-hidden /> {isRoot ? 'علت ریشه‌ای انتخاب شد' : 'علت ریشه‌ای همین است'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="rca-depth" aria-live="polite">
        <span>عمق تحلیل</span>
        <span className="rca-dots">{Array.from({ length: 5 }, (_, i) => <i key={i} className={i < depth ? 'on' : ''} />)}</span>
        <b>{depth >= 5 ? 'تحلیل کامل است' : depth >= 3 ? 'خوب؛ اگر می‌شود باز هم بپرسید چرا' : depth ? 'هنوز در سطح نشانه‌ها' : 'شروع نشده'}</b>
      </div>
    </div>
  )
}

/* ───────────────────────────── استخوان ماهی ───────────────────────────── */

export const FISH_CATS = [
  { k: 'man', fa: 'نیروی انسانی', c: '#6366f1', q: ['مهارت یا آموزش کافی وجود داشت؟', 'تعداد نفرات و شیفت کافی بود؟', 'مسئولیت‌ها روشن بود؟'] },
  { k: 'method', fa: 'روش و فرآیند', c: '#0ea5e9', q: ['دستورالعمل یا روش اجرایی وجود داشت؟', 'ترتیب کارها و تأییدها درست بود؟', 'هماهنگی بین بخش‌ها برقرار بود؟'] },
  { k: 'machine', fa: 'تجهیزات', c: '#f59e0b', q: ['ماشین‌آلات و ابزار سالم و کافی بودند؟', 'نگهداری و کالیبراسیون به‌موقع انجام شد؟', 'تجهیزات مناسب این کار بود؟'] },
  { k: 'material', fa: 'مصالح و مواد', c: '#10b981', q: ['کالا به‌موقع رسید؟', 'مشخصات و کیفیت مطابق بود؟', 'انبارش و جابه‌جایی درست بود؟'] },
  { k: 'measurement', fa: 'اندازه‌گیری و اطلاعات', c: '#a855f7', q: ['داده‌ها و نقشه‌ها درست و به‌روز بودند؟', 'معیار پذیرش روشن بود؟', 'گزارش‌دهی به‌موقع انجام شد؟'] },
  { k: 'environment', fa: 'محیط و شرایط', c: '#ef4444', q: ['آب‌وهوا یا شرایط محل اثر داشت؟', 'مجوزها، اراضی یا ذینفعان مانع شدند؟', 'محدودیت‌های بیرونی (تحریم، تأمین) نقش داشت؟'] },
] as const

const lines = (s: string | undefined) => (s ?? '').split('\n').map((x) => x.trim()).filter(Boolean)

export function Fishbone({ problem, fish, setFish, root, setRoot, disabled }: { problem: string; fish: Record<string, string>; setFish: (f: Record<string, string>) => void; root: string; setRoot: (r: string) => void; disabled: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const cat = FISH_CATS.find((c) => c.k === open) ?? null
  const counts = useMemo(() => Object.fromEntries(FISH_CATS.map((c) => [c.k, lines(fish[c.k]).length])), [fish])
  const filled = FISH_CATS.filter((c) => counts[c.k] > 0).length
  const add = () => { if (!cat || !draft.trim()) return; setFish({ ...fish, [cat.k]: [...lines(fish[cat.k]), draft.trim()].join('\n') }); setDraft('') }
  const remove = (k: string, i: number) => setFish({ ...fish, [k]: lines(fish[k]).filter((_, j) => j !== i).join('\n') })

  // the diagram: the head (the problem) on the left, the spine running right; three bones above, three below
  const W = 760, H = 330, SY = H / 2, HEAD = 150
  const bx = (i: number) => HEAD + 70 + (i % 3) * 185
  return (
    <div className="rca-fish">
      <div className="rca-guide"><Lightbulb size={15} aria-hidden /><div><b>چطور پر کنیم؟</b> روی هر استخوان بزنید و علت‌های احتمالی همان دسته را یکی‌یکی اضافه کنید؛ پرسش‌های راهنما کمک می‌کنند هیچ دسته‌ای از قلم نیفتد. در پایان، علتی را که بیشترین اثر را دارد و شواهد پشتش است «علت ریشه‌ای» بگذارید.</div></div>
      <div className="rca-fish-svg">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="نمودار استخوان ماهی">
          {/* spine and tail */}
          <line x1={W - 40} y1={SY} x2={HEAD} y2={SY} stroke="currentColor" strokeOpacity=".55" strokeWidth="4" strokeLinecap="round" />
          <path d={`M ${W - 44} ${SY} L ${W - 8} ${SY - 26} L ${W - 18} ${SY} L ${W - 8} ${SY + 26} Z`} fill="currentColor" fillOpacity=".3" />
          {/* head: the problem */}
          <path d={`M ${HEAD} ${SY - 64} C 52 ${SY - 64} 6 ${SY - 34} 6 ${SY} C 6 ${SY + 34} 52 ${SY + 64} ${HEAD} ${SY + 64} Z`} className="rca-head" />
          <foreignObject x="14" y={SY - 56} width={HEAD - 20} height="112"><div className="rca-head-txt">{problem}</div></foreignObject>
          {FISH_CATS.map((c, i) => {
            const up = i < 3, x = bx(i), y2 = up ? 28 : H - 28
            const n = counts[c.k], on = open === c.k
            return (
              <g key={c.k} className={`rca-bone ${on ? 'is-on' : ''}`} style={{ '--c': c.c } as CSSProperties} onClick={() => { setOpen(on ? null : c.k); setDraft('') }} role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(on ? null : c.k) } }} aria-label={`${c.fa} — ${fa(n)} علت`}>
                {/* the whole bone is the click target, not only its thin line */}
                <polygon points={`${x - 82},${SY} ${x - 62},${up ? y2 - 18 : y2 + 18} ${x + 88},${up ? y2 - 18 : y2 + 18} ${x + 40},${SY}`} fill="transparent" />
                <line x1={x - 70} y1={SY} x2={x + 20} y2={y2 + (up ? 22 : -22)} stroke={c.c} strokeWidth={on ? 4 : 3} strokeLinecap="round" />
                <rect x={x - 62} y={up ? y2 - 18 : y2 - 12} width="150" height="30" rx="15" fill={c.c} fillOpacity={on ? 1 : 0.16} stroke={c.c} />
                <text x={x + 13} y={up ? y2 + 2 : y2 + 8} textAnchor="middle" fontSize="13" fontWeight="800" fill={on ? '#fff' : c.c}>{c.fa}</text>
                {lines(fish[c.k]).slice(0, 3).map((t, j) => {
                  const f = (j + 1) / 4, px = x - 70 + 90 * f, py = SY + ((y2 + (up ? 22 : -22)) - SY) * f
                  return <g key={j}><line x1={px} y1={py} x2={px + 44} y2={py} stroke={c.c} strokeOpacity=".55" strokeWidth="1.5" /><text x={px + 48} y={py + 4} fontSize="10.5" fill="currentColor" opacity=".85">{t.length > 18 ? `${t.slice(0, 18)}…` : t}</text></g>
                })}
                <g transform={`translate(${x - 62} ${up ? y2 - 3 : y2 + 3})`}><circle r="11" fill={n ? c.c : 'var(--im-panel)'} stroke={c.c} /><text textAnchor="middle" y="4" fontSize="11" fontWeight="800" fill={n ? '#fff' : c.c}>{fa(n)}</text></g>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="rca-depth"><span>پوشش دسته‌ها</span><span className="rca-dots">{FISH_CATS.map((c) => <i key={c.k} className={counts[c.k] ? 'on' : ''} style={{ '--c': c.c } as CSSProperties} />)}</span><b>{filled === 6 ? 'همهٔ دسته‌ها بررسی شده' : `${fa(filled)} از ۶ دسته`}</b></div>
      {cat && (
        <div className="rca-panel" style={{ '--c': cat.c } as CSSProperties}>
          <header><b>{cat.fa}</b><button type="button" className="rca-x" onClick={() => setOpen(null)} aria-label="بستن"><X size={15} /></button></header>
          <ul className="rca-q">{cat.q.map((q) => <li key={q}><CircleHelp size={12} aria-hidden /> {q}</li>)}</ul>
          <ul className="rca-causes">
            {lines(fish[cat.k]).map((t, i) => {
              const isRoot = t === root.trim()
              return (
                <li key={i} className={isRoot ? 'is-root' : ''}>
                  <span>{t}</span>
                  {!disabled && <button type="button" className={`rca-pick ${isRoot ? 'on' : ''}`} onClick={() => setRoot(t)} aria-pressed={isRoot}><Target size={12} aria-hidden /> {isRoot ? 'علت ریشه‌ای' : 'علت ریشه‌ای است'}</button>}
                  {!disabled && <button type="button" className="rca-x" onClick={() => remove(cat.k, i)} aria-label="حذف"><X size={13} /></button>}
                </li>
              )
            })}
            {!lines(fish[cat.k]).length && <li className="rca-empty">هنوز علتی در این دسته ثبت نشده است.</li>}
          </ul>
          {!disabled && <div className="rca-add"><input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} placeholder={`یک علت در دستهٔ «${cat.fa}»…`} /><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={add} disabled={!draft.trim()}><Plus size={13} /> افزودن</button></div>}
        </div>
      )}
      {!cat && <p className="rca-hint center">روی هر استخوان بزنید تا علت‌های آن دسته را ببینید و اضافه کنید.</p>}
    </div>
  )
}
