import { useMemo, useState } from 'react'
import { Check, MapPin, Plus, Trash2, X } from 'lucide-react'
import { fa } from './common'
import { KmInput } from './KmInput'
import { chainText } from '../lib/chainage'
import { fmtD } from '../../finance/components/fn'
import { BED_METHOD_FA, LAYER_FA, ZONED, covered, laidExtent, dueSpans, gaps, isDone, jointsIn, metres, type GroundDone, type GroundInput, type BedMethod, type GroundLayer, type RockZone, type Span } from '../lib/groundWork'
import type { SectionView } from '../lib/sections'

/** the colour of each layer (the same on the cross-section, the bars and the stage bar) */
export const LAYER_C: Record<GroundLayer, string> = { sand: '#e0b04c', rock: '#8b8f98', geotex: '#6f8fc7', backfill: '#b7793a', bund: '#7fae45', geogrid: '#2f9e8f' }
/** what must be under a layer before it is laid */
const UNDER: Record<GroundLayer, GroundLayer[]> = { sand: [], rock: [], geotex: [], backfill: ['sand', 'rock'], bund: ['backfill'], geogrid: ['backfill'] }
/** the texts of a zoned step: its zones, the count of what is laid, and the material's own facts */
const ZONE_TXT: Partial<Record<GroundLayer, { zones: string; need: string; count: string; unit: string; extra: { k: string; label: string; unit?: string; text?: boolean }[] }>> = {
  rock: { zones: 'مناطق نیازمند راکشیلد', need: 'راکشیلد لازم دارند', count: 'تعداد شیت راکشیلد (Sheet NO)', unit: 'شیت', extra: [] },
  geotex: { zones: 'مناطق تحکیم بستر', need: 'ژئوتکستایل لازم دارند', count: 'تعداد رول (Roll NO)', unit: 'رول', extra: [{ k: 'gsm', label: 'گرماژ', unit: 'g/m²' }, { k: 'product', label: 'نوع / سازنده', text: true }] },
  geogrid: { zones: 'مناطق تحکیم بستر', need: 'ژئوگرید لازم دارند', count: 'تعداد رول (Roll NO)', unit: 'رول', extra: [{ k: 'tensileMd', label: 'استحکام کششی طولی (MD)', unit: 'kN/m' }, { k: 'tensileCd', label: 'استحکام کششی عرضی (CD)', unit: 'kN/m' }, { k: 'product', label: 'نوع / سازنده', text: true }] },
}

/**
 * The trench in cross-section: the pipe on its bed, the sand padding round it, the rock shield wrapped on it, the
 * backfill up to the ground and the bund over it. `on` is the layer being recorded; `done` the layers already laid.
 */
export function Trench({ on, done = [], size = 'sm' }: { on: GroundLayer | null; done?: GroundLayer[]; size?: 'sm' | 'lg' }) {
  const st = (l: GroundLayer) => (l === on ? 'on' : done.includes(l) ? 'done' : '')
  return (
    <svg className={`gw-trench gw-trench-${size}`} viewBox="0 0 240 150" role="img" aria-label={on ? `برش کانال — لایهٔ ${LAYER_FA[on]}` : 'برش کانال'}>
      <defs>
        <pattern id="gw-soil" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" className="gw-soil" /><circle cx="2" cy="3" r="0.9" className="gw-grain" /><circle cx="6" cy="6.5" r="0.7" className="gw-grain" /></pattern>
        <pattern id="gw-mesh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" className="gw-meshl" /></pattern>
      </defs>
      <rect x="0" y="50" width="240" height="100" fill="url(#gw-soil)" />
      <path d="M0 50 H62 L84 142 H156 L178 50 H240" className="gw-ground" />
      {/* bund over the trench */}
      <path d="M50 50 Q120 6 190 50 Z" className={`gw-l gw-bund ${st('bund')}`} style={{ ['--lc' as string]: LAYER_C.bund }} />
      {/* backfill: from the padding up to the ground */}
      <path d="M62 50 L76.4 110 H163.6 L178 50 Z" className={`gw-l ${st('backfill')}`} style={{ ['--lc' as string]: LAYER_C.backfill }} />
      {/* sand padding: under and round the pipe */}
      <path d="M76.4 110 L84 142 H156 L163.6 110 Z" className={`gw-l ${st('sand')}`} style={{ ['--lc' as string]: LAYER_C.sand }} />
      {/* geotextile: a liner along the trench's bed and walls; geogrid: the reinforcing grid laid over the backfill */}
      <path d="M64.6 52 L86 139.6 H154 L175.4 52" className={`gw-l gw-geo ${st('geotex')}`} style={{ ['--lc' as string]: LAYER_C.geotex }} />
      <path d="M60 49 H180" className={`gw-l gw-grid ${st('geogrid')}`} style={{ ['--lc' as string]: LAYER_C.geogrid }} />
      <circle cx="120" cy="124" r="15.5" className={`gw-l gw-rock ${st('rock')}`} style={{ ['--lc' as string]: LAYER_C.rock }} />
      <circle cx="120" cy="124" r="12" className="gw-pipe" />
      <circle cx="120" cy="124" r="12" className="gw-pipe-rim" />
      {on && <text x={on === 'geotex' ? 196 : 120} y={on === 'bund' ? 38 : on === 'geogrid' ? 44 : on === 'backfill' ? 84 : on === 'rock' ? 104 : on === 'geotex' ? 100 : 146} className="gw-tag" textAnchor="middle">{LAYER_FA[on]}</text>}
    </svg>
  )
}

/** a section's line from its start to its end: where the layer is due (pale) and where it is laid (its colour) */
function Bar({ v, due, done, c }: { v: SectionView; due: Span[]; done: GroundDone[]; c: string }) {
  const L = v.toKm - v.fromKm || 1, x = (k: number) => `${((k - v.fromKm) / L) * 100}%`, w = (s: Span) => `${((s.to - s.from) / L) * 100}%`
  const ok = covered(done.filter((d) => !d.rejected), v.fromKm, v.toKm), bad = covered(done.filter((d) => d.rejected), v.fromKm, v.toKm)
  return (
    <span className="gw-bar" aria-hidden style={{ ['--lc' as string]: c }}>
      {due.map((s, i) => <i key={`d${i}`} className="due" style={{ left: x(s.from), width: w(s) }} />)}
      {bad.map((s, i) => <i key={`b${i}`} className="bad" style={{ left: x(s.from), width: w(s) }} />)}
      {ok.map((s, i) => <i key={`o${i}`} className="ok" style={{ left: x(s.from), width: w(s) }} />)}
    </span>
  )
}

interface Props {
  /** the step: one layer, or backfill with its bund */
  layers: GroundLayer[]; sections: SectionView[]; lowered: Set<string>; done: GroundDone[]; zones: RockZone[]
  canZones: boolean; disabled: boolean
  /** adds a zone, or removes one by its id (applied to the zones on the server) */ onZones: (op: { add: RockZone } | { remove: string }) => Promise<boolean>; onOpen: (reportId: string) => void
  onSave: (layer: GroundLayer, v: SectionView, x: GroundInput) => Promise<boolean>
}

/**
 * A ground step on the workbench (sand padding, rock shield, backfill & bund): the lowered sections as cards, each with
 * the line of the section showing what is laid and what is left; a card opens the range to record. Rock shield first
 * asks where it is needed (zones on the chainage) and then works only there.
 */
export function GroundStage({ layers, sections, lowered, done, zones, canZones, disabled, onZones, onOpen, onSave }: Props) {
  const [show, setShow] = useState<'open' | 'done' | 'all'>('open')
  const [open, setOpen] = useState<{ v: SectionView; layer: GroundLayer } | null>(null)
  const zoned = ZONED.includes(layers[0]), zt = ZONE_TXT[layers[0]]
  const views = useMemo(() => sections.filter((s) => lowered.has(String(s.sec)) && laidExtent(s)).map((v) => {
    const ext = laidExtent(v)!
    const per = layers.map((layer) => {
      const due = dueSpans(layer, ext, zones), mine = done.filter((d) => d.layer === layer && d.to > v.fromKm && d.from < v.toKm)
      const ok = mine.filter((d) => !d.rejected), left = due.flatMap((s) => gaps(ok, s.from, s.to))
      return { layer, due, mine, left, dueM: metres(due), leftM: metres(left) }
    })
    return { v, per, due: per.some((p) => p.dueM > 0.5), complete: per.every((p) => isDone(p.left)) }
  }).filter((x) => x.due), [sections, lowered, done, zones, layers])
  const list = views.filter((x) => (show === 'all' ? true : show === 'done' ? x.complete : !x.complete))
  const tot = layers.map((layer) => { const ps = views.map((x) => x.per.find((p) => p.layer === layer)!); const due = ps.reduce((t, p) => t + p.dueM, 0), left = ps.reduce((t, p) => t + p.leftM, 0); return { layer, due, left } })
  const allDone = [...new Set(done.filter((d) => !d.rejected).map((d) => d.layer))]
  return (
    <div className="gw">
      <section className="gw-hero im-card">
        <Trench on={layers[0]} done={allDone.filter((l) => !layers.includes(l))} size="lg" />
        <div className="gw-sum">
          {tot.map((t) => { const pct = t.due ? Math.round(((t.due - t.left) / t.due) * 100) : 0; return (
            <div key={t.layer} className="gw-kpi" style={{ ['--lc' as string]: LAYER_C[t.layer] }}>
              <span className="gw-kpi-k"><i aria-hidden />{LAYER_FA[t.layer]}</span>
              <b>{fa(Math.round(t.due - t.left))} <small>از {fa(Math.round(t.due))} متر</small></b>
              <span className="gw-kpi-bar" aria-hidden><i style={{ width: `${pct}%` }} /></span>
              <small>{fa(pct)}٪ انجام · {fa(Math.round(t.left))} متر مانده</small>
            </div>
          ) })}
          <p className="gw-sum-note">{zoned ? `فقط بازه‌هایی از «${zt!.zones}» که ${LAYER_FA[layers[0]]} لازم دارند حساب می‌شوند${layers[0] === 'geogrid' ? ' — روی سکشن‌های بکفیل‌شده.' : '؛ روی هر سکشن ریسه‌شده، حتی پیش از جوشکاری.'}` : `سکشن‌های لوله‌گذاری‌شده: ${fa(views.length)} · کامل: ${fa(views.filter((x) => x.complete).length)}`}</p>
        </div>
      </section>
      {zoned && <Zones zones={zones} title={zt!.zones} bed={layers[0] !== 'rock'} canEdit={canZones} disabled={disabled} onSave={onZones} />}
      {views.length > 0 && (
        <div className="gw-tabs" role="tablist" aria-label="نمایش سکشن‌ها">
          {([['open', 'مانده', views.filter((x) => !x.complete).length], ['done', 'کامل', views.filter((x) => x.complete).length], ['all', 'همه', views.length]] as const).map(([k, l, n]) => (
            <button key={k} type="button" role="tab" aria-selected={show === k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l} <em>{fa(n)}</em></button>
          ))}
        </div>
      )}
      {!views.length
        ? <p className="gw-empty im-card">{zoned ? (zones.length ? `در «${zt!.zones}» هنوز سکشن آماده‌ای برای ${LAYER_FA[layers[0]]} نیست.` : `ابتدا مناطقی را که ${zt!.need} با کیلومتر شروع و پایان مشخص کنید.`) : 'هنوز سکشنی لوله‌گذاری نشده؛ پس از ثبت لوله‌گذاری، سکشن‌ها این‌جا می‌آیند.'}</p>
        : !list.length ? <p className="gw-empty im-card">{show === 'open' ? 'همهٔ سکشن‌ها کامل شده‌اند.' : 'هنوز سکشنی کامل نشده.'}</p>
        : <div className="gw-grid">
            {list.map(({ v, per, complete }) => (
              <article key={v.sec} className={`gw-card${complete ? ' complete' : ''}`}>
                <header><b>سکشن {fa(v.sec)}</b><small dir="ltr">{chainText(v.fromKm)} – {chainText(v.toKm)}</small>{complete && <span className="gw-ok"><Check size={13} strokeWidth={3} /> کامل</span>}</header>
                {per.map((p) => (
                  <div key={p.layer} className="gw-row">
                    <span className="gw-row-k" style={{ ['--lc' as string]: LAYER_C[p.layer] }}><i aria-hidden />{LAYER_FA[p.layer]}</span>
                    <Bar v={v} due={p.due} done={p.mine} c={LAYER_C[p.layer]} />
                    <small className="gw-row-n">{isDone(p.left) ? 'کامل' : `${fa(Math.round(p.leftM))} م مانده`}</small>
                    <button type="button" className="im-btn im-btn-sm gw-go" disabled={disabled || isDone(p.left)} onClick={() => setOpen({ v, layer: p.layer })} aria-label={`ثبت ${LAYER_FA[p.layer]} سکشن ${v.sec}`}><Plus size={13} /> ثبت</button>
                  </div>
                ))}
                {per.some((p) => p.mine.length) && (
                  <ul className="gw-recs">{per.flatMap((p) => p.mine).sort((a, b) => a.from - b.from).slice(0, 4).map((d, i) => (
                    <li key={i}><button type="button" className="im-link" onClick={() => onOpen(d.reportId)}><span style={{ color: LAYER_C[d.layer] }}>●</span> {LAYER_FA[d.layer]} <bdi dir="ltr">{chainText(d.from)} – {chainText(d.to)}</bdi> · <bdi dir="ltr">{d.reportNo}</bdi>{d.rejected ? ' · مردود' : ''}{d.approved ? '' : ' · منتظر امضا'}</button></li>
                  ))}</ul>
                )}
              </article>
            ))}
          </div>}
      {open && <GroundPanel v={open.v} layer={open.layer} done={done} zones={zones} disabled={disabled} onClose={() => setOpen(null)} onSave={async (x) => { if (await onSave(open.layer, open.v, x)) setOpen(null) }} />}
    </div>
  )
}

/**
 * The zones of a zoned layer, marked on the chainage: rocky ground for the rock shield, and for the bed the zones of
 * weak ground with what they need — geotextile, geogrid or both — and the kind of ground.
 */
function Zones({ zones, title, bed, canEdit, disabled, onSave }: { zones: RockZone[]; title: string; bed: boolean; canEdit: boolean; disabled: boolean; onSave: (op: { add: RockZone } | { remove: string }) => Promise<boolean> }) {
  const blank = { from: null as number | null, to: null as number | null, note: '', soil: '', method: 'geotex' as BedMethod }
  const [add, setAdd] = useState<typeof blank | null>(zones.length ? null : blank)
  const total = metres(covered(zones.map((z) => ({ from: Math.min(z.fromKm, z.toKm), to: Math.max(z.fromKm, z.toKm) })), -1e9, 1e9))
  const ok = add && add.from != null && add.to != null && add.from !== add.to
  return (
    <section className="gw-zones im-card" aria-label={title}>
      <header><MapPin size={16} aria-hidden /><b>{title}</b><small>{fa(zones.length)} منطقه · {fa(Math.round(total))} متر</small>
        {canEdit && !add && <button type="button" className="im-btn im-btn-sm" disabled={disabled} onClick={() => setAdd(blank)}><Plus size={13} /> افزودن منطقه</button>}</header>
      {zones.length > 0 && <ul className="gw-zlist">{[...zones].sort((a, b) => a.fromKm - b.fromKm).map((z) => (
        <li key={z.id}><b dir="ltr">{chainText(Math.min(z.fromKm, z.toKm))} – {chainText(Math.max(z.fromKm, z.toKm))}</b>
          <small>{fa(Math.round(Math.abs(z.toKm - z.fromKm) * 1000))} متر{bed && z.method ? ` · ${BED_METHOD_FA[z.method]}` : ''}{z.soil ? ` · ${z.soil}` : ''}{z.note ? ` · ${z.note}` : ''}</small>
          {canEdit && <button type="button" className="gw-zdel" disabled={disabled} onClick={() => void onSave({ remove: z.id })} aria-label="حذف منطقه"><Trash2 size={13} /></button>}</li>
      ))}</ul>}
      {!canEdit && !zones.length && <p className="lw-note">مشخص‌کردن مناطق با کسی است که تنظیمات پروژه را دارد (مثل سکشن‌بندی).</p>}
      {canEdit && add && (
        <div className="gw-zadd">
          <label className="lw-field"><span>از کیلومتر</span><KmInput value={add.from} onValue={(k) => setAdd({ ...add, from: k })} label="شروع منطقه" /></label>
          <label className="lw-field"><span>تا کیلومتر</span><KmInput value={add.to} onValue={(k) => setAdd({ ...add, to: k })} label="پایان منطقه" /></label>
          {bed && <div className="lw-field gw-zmethod"><span>روش تحکیم</span><span className="lw-res lw-res-wide" role="radiogroup" aria-label="روش تحکیم">{(Object.keys(BED_METHOD_FA) as BedMethod[]).map((m) => <button key={m} type="button" role="radio" aria-checked={add.method === m} className={add.method === m ? 'on' : ''} onClick={() => setAdd({ ...add, method: m })} title={BED_METHOD_FA[m]}>{m === 'both' ? 'هر دو' : BED_METHOD_FA[m]}</button>)}</span></div>}
          {bed && <label className="lw-field"><span>نوع زمین</span><input value={add.soil} onChange={(e) => setAdd({ ...add, soil: e.target.value })} placeholder="مثلاً رسی نرم، باتلاقی، ماسهٔ سست" /></label>}
          <label className="lw-field gw-znote"><span>توضیح (اختیاری)</span><input value={add.note} onChange={(e) => setAdd({ ...add, note: e.target.value })} placeholder={bed ? 'مثلاً سطح آب زیرزمینی بالا' : 'مثلاً زمین سنگی، گذر از تپه'} /></label>
          <div className="gw-zbtn">
            {zones.length > 0 && <button type="button" className="im-btn im-btn-sm" onClick={() => setAdd(null)}>انصراف</button>}
            <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!ok || disabled} onClick={async () => { const z: RockZone = { id: `z${Date.now().toString(36)}`, fromKm: add.from!, toKm: add.to!, note: add.note.trim() }; if (bed) { z.method = add.method; if (add.soil.trim()) z.soil = add.soil.trim() } if (await onSave({ add: z })) setAdd(null) }}><Check size={13} /> ثبت منطقه</button>
          </div>
        </div>
      )}
    </section>
  )
}

/** one range of a layer on a section: where from, where to, and the result (or the rock-shield sheets) */
function GroundPanel({ v, layer, done, zones, disabled, onClose, onSave }: { v: SectionView; layer: GroundLayer; done: GroundDone[]; zones: RockZone[]; disabled: boolean; onClose: () => void; onSave: (x: GroundInput) => Promise<void> }) {
  const mine = done.filter((d) => d.layer === layer && !d.rejected)
  const open = dueSpans(layer, laidExtent(v) ?? v, zones).flatMap((s) => gaps(mine, s.from, s.to)).filter((g) => metres([g]) >= 0.5)
  const zt = ZONE_TXT[layer]
  const [x, setX] = useState<{ from: number | null; to: number | null; result: 'acc' | 'rej'; remark: string; sheets: string; extra: Record<string, string> }>(() => ({ from: open[0]?.from ?? v.fromKm, to: open[0]?.to ?? v.toKm, result: 'acc', remark: '', sheets: '', extra: {} }))
  const toNum = (t: string) => { const n = Number(t.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫,]/g, '.')); return t.trim() && Number.isFinite(n) ? n : null }
  const a = x.from, b = x.to, valid = a != null && b != null && a !== b
  const lo = valid ? Math.min(a!, b!) : 0, hi = valid ? Math.max(a!, b!) : 0
  const outside = valid && (lo < v.fromKm - 1e-6 || hi > v.toKm + 1e-6)
  const again = valid ? metres(covered(mine, lo, hi)) : 0
  const js = valid ? jointsIn(v, lo, hi) : []
  // what should already be under it in this range
  const under = UNDER[layer].filter((u) => { const due = u === 'rock' ? dueSpans('rock', { fromKm: lo, toKm: hi }, zones) : valid ? [{ from: lo, to: hi }] : []; return due.length && !isDone(due.flatMap((s) => gaps(done.filter((d) => d.layer === u && !d.rejected), s.from, s.to))) })
  const laid = (['sand', 'rock', 'geotex', 'backfill', 'bund', 'geogrid'] as GroundLayer[]).filter((l) => l !== layer && valid && isDone(gaps(done.filter((d) => d.layer === l && !d.rejected), lo, hi)))
  return (
    <div className="im-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="im-modal lw-lowmodal gw-modal" role="dialog" aria-modal="true" aria-label={`${LAYER_FA[layer]} سکشن ${v.sec}`} style={{ ['--lc' as string]: LAYER_C[layer] }}>
        <header className="lw-low-head">
          <span className="gw-ico" aria-hidden><span /></span>
          <div><div className="im-modal-title">{LAYER_FA[layer]} — سکشن {fa(v.sec)}</div><small>کیلومتر <span dir="ltr">{chainText(v.fromKm)} – {chainText(v.toKm)}</span></small></div>
          <button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={16} /></button>
        </header>
        <div className="lw-low-body">
          <div className="gw-modal-top"><Trench on={layer} done={laid} /></div>
          {open.length > 0 && <div className="gw-chips" role="group" aria-label="بازه‌های مانده"><small>بازه‌های مانده:</small>{open.map((g, i) => {
            const on = valid && Math.abs(lo - g.from) < 1e-6 && Math.abs(hi - g.to) < 1e-6
            return <button key={i} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => setX({ ...x, from: g.from, to: g.to })}><bdi dir="ltr">{chainText(g.from)} – {chainText(g.to)}</bdi> · {fa(Math.round(metres([g])))} م</button>
          })}</div>}
          <div className="lw-check-row">
            <label className="lw-field"><span>از کیلومتر</span><KmInput value={x.from} onValue={(k) => setX({ ...x, from: k })} label="از کیلومتر" /></label>
            <label className="lw-field"><span>تا کیلومتر</span><KmInput value={x.to} onValue={(k) => setX({ ...x, to: k })} label="تا کیلومتر" /></label>
          </div>
          <div className="gw-facts">
            <span><small>طول</small><b>{valid ? fa(Math.round((hi - lo) * 100000) / 100) : '—'} <small>متر</small></b></span>
            <span><small>سرجوش از</small><b dir="ltr">{js[0] ?? '—'}</b></span>
            <span><small>تا سرجوش</small><b dir="ltr">{js[js.length - 1] ?? '—'}</b></span>
          </div>
          {outside && <p className="lw-note bad">بازه از محدودهٔ سکشن {fa(v.sec)} بیرون می‌زند.</p>}
          {again > 0.5 && <p className="lw-note bad">{fa(Math.round(again))} متر از این بازه قبلاً {LAYER_FA[layer]} ثبت شده است.</p>}
          {under.length > 0 && <p className="lw-note warn">در این بازه {under.map((u) => LAYER_FA[u]).join(' و ')} هنوز کامل ثبت نشده است.</p>}
          {zt
            ? <div className="lw-check-row">
                <label className="lw-field"><span>{zt.count}</span><span className="lw-unit"><input inputMode="numeric" dir="ltr" value={x.sheets} onChange={(e) => setX({ ...x, sheets: e.target.value })} /><em>{zt.unit}</em></span></label>
                {zt.extra.map((f) => <label key={f.k} className="lw-field"><span>{f.label}</span>{f.text ? <input value={x.extra[f.k] ?? ''} onChange={(e) => setX({ ...x, extra: { ...x.extra, [f.k]: e.target.value } })} /> : <span className="lw-unit"><input inputMode="decimal" dir="ltr" value={x.extra[f.k] ?? ''} onChange={(e) => setX({ ...x, extra: { ...x.extra, [f.k]: e.target.value } })} /><em>{f.unit}</em></span>}</label>)}
              </div>
            : <div className="lw-field"><span>نتیجه</span><span className="lw-res lw-res-wide" role="radiogroup" aria-label="نتیجه">{(['acc', 'rej'] as const).map((r) => <button key={r} type="button" role="radio" aria-checked={x.result === r} className={x.result === r ? `on ${r}` : ''} onClick={() => setX({ ...x, result: r })}>{r === 'acc' ? 'Acc — قبول' : 'Rej — رد'}</button>)}</span></div>}
          <label className="lw-field"><span>ملاحظات (Remark)</span><input value={x.remark} onChange={(e) => setX({ ...x, remark: e.target.value })} /></label>
          {mine.filter((d) => d.to > v.fromKm && d.from < v.toKm).length > 0 && <p className="lw-note">ثبت‌شده در این سکشن: {mine.filter((d) => d.to > v.fromKm && d.from < v.toKm).map((d) => `${chainText(d.from)}–${chainText(d.to)} (${fmtD(d.date)})`).join('، ')}</p>}
        </div>
        <footer className="py-foot">
          <button type="button" className="im-btn" onClick={onClose}>انصراف</button>
          <button type="button" className="im-btn im-btn-primary" disabled={disabled || !valid || outside} onClick={() => { const n = Number(x.sheets.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))); void onSave({ fromKm: lo, toKm: hi, result: x.result, remark: x.remark, sheetNo: x.sheets.trim() && Number.isFinite(n) ? n : null, extra: Object.fromEntries((zt?.extra ?? []).map((f) => [f.k, f.text ? (x.extra[f.k] ?? '') : toNum(x.extra[f.k] ?? '')])) }) }}><Check size={15} /> ثبت {LAYER_FA[layer]} {valid ? `${fa(Math.round((hi - lo) * 1000))} متر` : ''}</button>
        </footer>
      </div>
    </div>
  )
}
