import { usePaperParties } from '../../../../lib/paperParties'
import { useMemo, useState } from 'react'
import { ArrowRight, Check, ClipboardCheck, Download, Plus, Printer } from 'lucide-react'
import { useAuthStore } from '../../../../store/useAuthStore'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { LightCorner, lightHtml } from '../../../../components/common/DocMark'
import { useRemembered } from '../../../../lib/navMemory'
import { todayTehran } from '../../../../lib/today'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { useLookupOptions } from '../../lib/control/lookups'
import { stationsOf } from '../../lib/control/places'
import { NO_PLACE } from '../../lib/control/locations'
import { binKey, binMap, findScan } from '../../lib/control/storage'
import { COUNT_PARTY_FA, COUNT_SCOPE_FA, COUNT_STATUS_FA, LINE_STATE_FA, countTurn, diffOf, lastCounts, lineState, partiesOf, pickItems, readyToSubmit, type CountLine, type CountParty, type CountScope, type StoreCount } from '../../lib/control/counts'
import { countHtml, printPaper } from '../../lib/control/storePapers'
import { writeXlsx } from '../../lib/control/xlsx'
import { ScanBar } from '../../components/control/ScanBar'
import { DecInput } from '../../components/control/DecInput'
import { bn, fa, qtyText } from '../../components/control/common'
import { Chip, DataTable, KpiCard, Section, fmtD } from '../../../finance/components/fn'
import type { Material } from '../../types'
import { usePlaces } from './StoreStock'

const TONE = { counting: 'warn', signing: 'warn', closed: 'good', cancelled: 'neutral' } as const
const priceOf = (x: Material | undefined) => (x?.unitPrice ?? 0) * (x?.fxRate || 1)

/** Stocktaking by the contractor, the consultant or the employer; the book changes only with the signatures of both sides. */
export function CountPage({ projectId }: { projectId: string }) {
  const m = useMaterialModel(projectId)
  const cs = useMaterialControlStore()
  const uid = useAuthStore((s) => s.profile?.id) ?? null
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const [open, setOpen] = useRemembered<string | null>('count', null, (v) => v === null || typeof v === 'string', 'r')
  const [start, setStart] = useState<string | null>(null)
  const counts = cs.counts.filter((c) => c.masterProjectId === projectId), roles = cs.myRoles(projectId), parties = partiesOf(roles)
  const stock = usePlaces(m, projectId)
  const stores = [...new Set(stock.filter((s) => s.qty > 0).map((s) => s.location))].filter((s) => s !== NO_PLACE)
  const linesOf = (id: string) => cs.countLines.filter((l) => l.countId === id)
  const money = (c: StoreCount, sign: 1 | -1) => linesOf(c.id).reduce((s, l) => s + Math.max(0, sign * diffOf(l)) * priceOf(byId.get(l.materialId)), 0)
  const cur = counts.find((c) => c.id === open)
  if (cur) return <CountSheet key={cur.id} c={cur} lines={linesOf(cur.id)} m={m} byId={byId} projectId={projectId} onClose={() => setOpen(null)} />
  const closed = counts.filter((c) => c.status === 'closed'), done = closed.flatMap((c) => linesOf(c.id)), waiting = counts.filter((c) => c.status === 'counting' || c.status === 'signing')
  const last = lastCounts(stores, counts, todayTehran())
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="دقت موجودی" value={done.length ? `${fa((done.filter((l) => !diffOf(l)).length / done.length) * 100)}٪` : '—'} sub="قلم‌های مطابق دفتر در شمارش‌های بسته‌شده" />
        <KpiCard i={1} label="کسری پیداشده" value={bn(closed.reduce((s, c) => s + money(c, -1), 0), 2)} unit="میلیارد ریال" sub={`اضافه: ${bn(closed.reduce((s, c) => s + money(c, 1), 0), 2)}`} />
        <KpiCard i={2} label="انبارگردانی باز" value={fa(waiting.length)} tone={waiting.length ? 'warn' : 'neutral'} />
      </div>
      {last.length > 0 && <Section title="آخرین شمارش هر انبار" flush>
        <DataTable rows={last} rowKey={(r) => r.store} cols={[
          { key: 's', label: 'انبار', render: (r) => <span className="strong">{r.store}</span> }, { key: 'd', label: 'آخرین شمارش', render: (r) => (r.count ? `${fmtD(r.count.closedAt!.slice(0, 10))} (${fa(r.days!)} روز پیش)` : 'هرگز') }, { key: 'p', label: 'شمارنده', render: (r) => (r.count ? COUNT_PARTY_FA[r.count.party] : '—') },
          { key: 'x', label: '', render: (r) => { const o = waiting.find((c) => c.store === r.store); return o ? <button className="im-btn im-btn-sm" onClick={() => setOpen(o.id)}>ادامهٔ {o.number}</button> : parties.length ? <button className="im-btn im-btn-sm" onClick={() => setStart(r.store)}><Plus size={13} /> شمارش</button> : null } }]} />
      </Section>}
      <Section title="انبارگردانی‌ها" flush action={parties.length > 0 && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setStart('')}><ClipboardCheck size={14} /> انبارگردانی جدید</button>}>
        <DataTable rows={counts} rowKey={(c) => c.id} onRow={(c) => setOpen(c.id)} empty={parties.length ? 'هنوز انبارگردانی انجام نشده است.' : 'هنوز انبارگردانی انجام نشده است. نقش انباردار، پیمانکار، مشاور، بازرس یا کارفرما در این پروژه می‌تواند آن را شروع کند.'} cols={[
          { key: 'n', label: 'شماره', render: (c) => <span className="strong" dir="ltr">{c.number}</span> }, { key: 's', label: 'انبار', render: (c) => c.store }, { key: 'p', label: 'شمارنده', render: (c) => COUNT_PARTY_FA[c.party] }, { key: 'd', label: 'تاریخ', render: (c) => fmtD(c.createdAt.slice(0, 10)), sort: (c) => c.createdAt },
          { key: 'l', label: 'شمرده‌شده', render: (c) => { const l = linesOf(c.id); return `${fa(l.filter((x) => x.countedQty != null).length)} از ${fa(l.length)}` } },
          { key: 't', label: 'وضعیت', render: (c) => <><Chip tone={TONE[c.status]}>{COUNT_STATUS_FA[c.status]}</Chip>{countTurn(c, roles, uid) && <span className="sub">نوبت شماست</span>}</> }]} />
      </Section>
      {start != null && <StartCount projectId={projectId} parties={parties} first={start} stock={stock} byId={byId} onClose={(id) => { setStart(null); if (id) setOpen(id) }} />}
    </div>
  )
}

function StartCount({ projectId, parties, first, stock, byId, onClose }: { projectId: string; parties: CountParty[]; first: string; stock: ReturnType<typeof usePlaces>; byId: Map<string, Material>; onClose: (id?: string) => void }) {
  const opts = useLookupOptions(projectId, 'warehouse', first || null)
  const all = [...new Set([...opts.map((o) => o.value), ...stock.map((s) => s.location)])].filter((s) => s !== NO_PLACE)
  const [party, setParty] = useState<CountParty>(parties[0]), [store, setStore] = useState(first || all[0] || ''), [scope, setScope] = useState<CountScope>('all'), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const rows = stock.filter((s) => s.location === store && s.qty > 0 && byId.has(s.materialId)).map((s) => ({ materialId: s.materialId, value: s.qty * priceOf(byId.get(s.materialId)) }))
  const go = async () => { setBusy(true); const id = await useMaterialControlStore.getState().countOpen(projectId, { party, store, scope, note, materialIds: pickItems(rows, scope) }); setBusy(false); if (id) onClose(id) }
  return (
    <ModalPortal><div className="im-overlay"><div className="im-modal" style={{ maxWidth: 480 }} role="dialog" aria-modal="true" aria-label="انبارگردانی جدید">
      <div className="im-modal-head"><h3>انبارگردانی جدید</h3></div>
      <div className="im-modal-body">
        <div className="im-field"><label htmlFor="ct-s">انبار *</label><select id="ct-s" value={store} onChange={(e) => setStore(e.target.value)}>{all.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="im-field"><label htmlFor="ct-p">چه کسی می‌شمارد؟</label><select id="ct-p" value={party} onChange={(e) => setParty(e.target.value as CountParty)}>{parties.map((p) => <option key={p} value={p}>{COUNT_PARTY_FA[p]}</option>)}</select></div>
        <div className="im-field"><label htmlFor="ct-c">دامنه</label><select id="ct-c" value={scope} onChange={(e) => setScope(e.target.value as CountScope)}>{(Object.keys(COUNT_SCOPE_FA) as CountScope[]).map((s) => <option key={s} value={s}>{COUNT_SCOPE_FA[s]}</option>)}</select></div>
        <div className="im-field"><label htmlFor="ct-n">توضیح</label><input id="ct-n" value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختیاری" /></div>
        {!rows.length && <p className="im-helper">این انبار در دفتر خالی است؛ فقط کالاهایی که پیدا می‌کنید با اسکن اضافه می‌شوند.</p>}
      </div>
      <div className="im-modal-foot"><button className="im-btn" onClick={() => onClose()}>انصراف</button><button className="im-btn im-btn-primary" disabled={busy || !store} onClick={() => void go()}>شروع شمارش</button></div>
    </div></div></ModalPortal>
  )
}

function CountSheet({ c, lines, m, byId, projectId, onClose }: { c: StoreCount; lines: CountLine[]; m: MaterialModel; byId: Map<string, Material>; projectId: string; onClose: () => void }) {
  const cs = useMaterialControlStore(), profile = useAuthStore((s) => s.profile)
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId))?.officialName ?? ''
  const parties = usePaperParties(projectId)
  const turn = countTurn(c, cs.myRoles(projectId), profile?.id ?? null)
  const bins = useMemo(() => binMap(cs.bins.filter((b) => b.masterProjectId === projectId)), [cs.bins, projectId]), address = (id: string) => bins.get(binKey(c.store, id)) ?? ''
  const [qty, setQty] = useState<Record<string, number>>({}), [extra, setExtra] = useState<string | null>(null), [only, setOnly] = useState(false), [busy, setBusy] = useState(false), [ask, setAsk] = useState<'return' | 'cancel' | null>(null), [why, setWhy] = useState('')
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const say = (text: string, kind: 'error' | 'success') => setMsg({ text, bad: kind === 'error' })
  const put = async (id: string, q: number) => {
    setBusy(true); setMsg(null); const r = await cs.countPut(c.id, id, q); setBusy(false); if (!r) return
    setQty((s) => { const n = { ...s }; delete n[id]; return n }); if (id === extra) setExtra(null)
    if (r !== 'ok') say(`${byId.get(id)?.description}: ` + (r === 'again' ? 'با دفتر نمی‌خواند؛ یک بار دیگر بشمارید' : 'اختلاف ماند؛ علت آن را بنویسید'), 'error')
  }
  const step = async (s: Parameters<typeof cs.countStep>[1], done: string) => { setBusy(true); const ok = await cs.countStep(c.id, s); setBusy(false); if (ok) { say(done, 'success'); setAsk(null); setWhy('') } }
  const focus = (id: string) => setTimeout(() => { const el = document.getElementById(`cq-${id}`) as HTMLInputElement | null; el?.scrollIntoView({ block: 'center' }); el?.focus(); el?.select() }, 60)
  const scan = (t: string) => { setMsg(null); const hit = findScan(t, m.materials, m.data.warehouseLines); if (!hit) { say('این کد در کالاهای این پروژه نیست', 'error'); return } setOnly(false); if (!lines.some((l) => l.materialId === hit.material.id)) setExtra(hit.material.id); focus(hit.material.id) }
  const counting = c.status === 'counting', left = lines.filter((l) => l.countedQty == null || ['again', 'reason'].includes(lineState(l))).length
  const rows: CountLine[] = [...(extra && !lines.some((l) => l.materialId === extra) ? [{ id: 'new', countId: c.id, materialId: extra, bookQty: null, firstQty: null, countedQty: null, tries: 0, reason: '' }] : []), ...lines]
    .filter((l) => byId.has(l.materialId) && (!only || !['ok', 'explained'].includes(lineState(l)))).sort((a, b) => Number(b.id === 'new') - Number(a.id === 'new') || address(a.materialId).localeCompare(address(b.materialId), 'fa', { numeric: true }) || byId.get(a.materialId)!.description.localeCompare(byId.get(b.materialId)!.description))
  // counted goods that are missing: the places that were counting on them
  const lost = counting ? [] : lines.filter((l) => diffOf(l) < 0).map((l) => ({ x: byId.get(l.materialId)!, d: -diffOf(l) })).filter((r) => r.x && stationsOf(r.x).length)
  const print = (blank: boolean) => printPaper(countHtml({ c, lines, byId, address, project, parties, blank }), c.status === 'closed' ? lightHtml('mtl_counts', c.id) : undefined)
  const excel = () => writeXlsx(lines.map((l) => { const x = byId.get(l.materialId); return { 'کد یکتا': x?.itemUid ?? '', 'کالا': x?.description ?? '', 'نشانی': address(l.materialId), 'واحد': x?.unit ?? '', 'دفتر': l.bookQty ?? '', 'شمارش': l.countedQty ?? '', 'اختلاف': diffOf(l), 'علت': l.reason } }), `${c.number}.xlsx`, 'انبارگردانی')
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="mt-count-head">
        <button className="im-btn im-btn-sm no-print" onClick={onClose}><ArrowRight size={14} /> بازگشت</button>
        <div style={{ flex: '1 1 230px', minWidth: 0 }}><h3><bdi dir="ltr">{c.number}</bdi> — {c.store}</h3><small>شمارنده: {COUNT_PARTY_FA[c.party]} · {COUNT_SCOPE_FA[c.scope]} · {fmtD(c.createdAt.slice(0, 10))}</small></div>
        <Chip tone={TONE[c.status]}>{COUNT_STATUS_FA[c.status]}</Chip>{c.status === 'closed' && <LightCorner table="mtl_counts" id={c.id} />}
        {counting ? <button className="im-btn im-btn-sm" onClick={() => print(true)}><Printer size={13} /> برگهٔ شمارش</button> : <><button className="im-btn im-btn-sm" onClick={() => print(false)}><Printer size={13} /> صورت‌جلسه</button><button className="im-btn im-btn-sm" onClick={() => void excel()}><Download size={13} /> اکسل</button></>}
      </div>
      {c.returnNote && <p className="mt-warn-line">{c.status === 'cancelled' ? 'علت لغو' : 'برگشت برای اصلاح'}: {c.returnNote}</p>}
      {turn === 'count' && <ScanBar onCode={scan} placeholder="برچسب کالا را اسکن کنید تا همان ردیف باز شود" />}
      {msg && <p className={msg.bad ? 'mt-warn-line' : 'im-helper'} role="status" style={{ margin: 0 }}>{msg.text}</p>}
      {counting && <div className="mt-filters" style={{ margin: 0 }}><Chip tone={left ? 'warn' : 'good'}>{left ? `${fa(left)} قلم مانده` : 'همه شمرده شد'}</Chip><button className={`mt-pill${only ? ' on' : ''}`} aria-pressed={only} onClick={() => setOnly((x) => !x)}>فقط مانده‌ها</button><span className="im-helper" style={{ margin: 0 }}>موجودی دفتر تا پایان شمارش نشان داده نمی‌شود.</span></div>}
      <DataTable rows={rows} rowKey={(l) => l.materialId} empty={only ? 'همه شمرده شد.' : 'قلمی نیست؛ کالا را اسکن کنید.'} cols={[
        { key: 'm', label: 'کالا', render: (l) => <><span className="strong">{byId.get(l.materialId)!.description}</span><span className="sub fn-code">{byId.get(l.materialId)!.itemUid}{address(l.materialId) ? ` · ${address(l.materialId)}` : ''}</span></> },
        ...(counting ? [{ key: 'q', label: 'شمارش', render: (l: CountLine) => (turn === 'count' ? <span className="mt-count-in"><DecInput id={`cq-${l.materialId}`} className="fn-cell-input" value={qty[l.materialId] ?? l.countedQty ?? 0} onValue={(v) => setQty((s) => (v === (l.countedQty ?? 0) && s[l.materialId] == null ? s : { ...s, [l.materialId]: v }))} label={`شمارش ${byId.get(l.materialId)!.description}`} />{byId.get(l.materialId)!.unit}<button className="im-btn im-btn-sm" disabled={busy} aria-label="ثبت شمارش" onClick={() => void put(l.materialId, qty[l.materialId] ?? l.countedQty ?? 0)}><Check size={13} /> ثبت</button></span> : l.countedQty == null ? '—' : qtyText(l.countedQty, byId.get(l.materialId)!.unit)) }]
          : [{ key: 'b', label: 'دفتر', num: true, render: (l: CountLine) => fa(l.bookQty ?? 0, 3) }, { key: 'q', label: 'شمارش', num: true, render: (l: CountLine) => qtyText(l.countedQty ?? 0, byId.get(l.materialId)!.unit, 3) },
            { key: 'd', label: 'اختلاف', num: true, sort: (l: CountLine) => diffOf(l), render: (l: CountLine) => { const d = diffOf(l); return d ? <><b dir="ltr" style={{ color: 'var(--im-coral)' }}>{d > 0 ? '+' : '−'}{fa(Math.abs(d), 3)}</b><span className="sub" dir="rtl">{fa(Math.abs(d) * priceOf(byId.get(l.materialId)) / 1e6)} میلیون ریال</span></> : '—' } }]),
        { key: 's', label: counting ? 'نتیجه' : 'علت', render: (l) => { const s = lineState(l); return !counting ? l.reason || '—' : s === 'reason' || s === 'explained' ? (turn === 'count' ? <input key={l.reason} className="fn-cell-input" defaultValue={l.reason} placeholder="علت اختلاف" aria-label={`علت اختلاف ${byId.get(l.materialId)!.description}`} onBlur={(e) => { const v = e.target.value.trim(); if (v !== l.reason) void cs.countPut(c.id, l.materialId, null, v) }} /> : l.reason || LINE_STATE_FA[s]) : <Chip tone={s === 'ok' ? 'good' : s === 'again' ? 'bad' : 'neutral'}>{LINE_STATE_FA[s]}</Chip> } }]} />
      {lost.length > 0 && <Section title="محل‌هایی که کسری به آن‌ها می‌رسد"><ul style={{ margin: 0, lineHeight: 2, paddingInlineStart: 18 }}>{lost.map(({ x, d }) => <li key={x.id}><bdi><b>{x.description}</b></bdi>: <bdi>{qtyText(d, x.unit)}</bdi> کم است — {stationsOf(x).join('، ')}</li>)}</ul></Section>}
      {!counting && c.status !== 'cancelled' && <div className="mt-count-signs">{([['انباردار / پیمانکار', c.keeperName, c.keeperAt, c.keeperImage], [c.party === 'contractor' ? 'مشاور / کارفرما' : COUNT_PARTY_FA[c.party], c.reviewName, c.reviewAt, c.reviewImage]] as const).map(([t, n, at, img], i) => <div key={i}><small>{fa(i + 1)}. {t}</small>{img && <img src={img} alt="" />}<b>{n || 'منتظر امضا'}</b>{at && <small>{fmtD(at.slice(0, 10))}</small>}</div>)}</div>}
      {turn && <div className="mt-item-act no-print">
        {turn === 'count' ? <button className="im-btn im-btn-primary" disabled={busy || !readyToSubmit(lines)} onClick={() => void step({ do: 'submit' }, 'برای امضا فرستاده شد')}>پایان شمارش و ارسال برای امضا</button>
          : <><button className="im-btn im-btn-primary" disabled={busy} onClick={() => void step({ do: 'sign' }, turn === 'review' ? 'امضا شد و موجودی دفتر اصلاح شد' : 'امضا شد')}>{turn === 'review' ? 'امضا و اصلاح موجودی دفتر' : 'امضا'}</button><button className="im-btn" disabled={busy} onClick={() => setAsk('return')}>برگشت برای اصلاح</button></>}</div>}
      {(counting || c.status === 'signing') && c.createdBy === profile?.id && !ask && <button className="im-btn im-btn-sm no-print" style={{ justifySelf: 'start' }} onClick={() => setAsk('cancel')}>لغو انبارگردانی</button>}
      {ask && <div className="mt-item-act no-print"><input value={why} onChange={(e) => setWhy(e.target.value)} placeholder={ask === 'cancel' ? 'علت لغو' : 'چه چیزی اصلاح شود؟'} aria-label="علت" style={{ flex: 1, minWidth: 200 }} /><button className="im-btn im-btn-primary im-btn-sm" disabled={busy || !why.trim()} onClick={() => void step({ do: ask, reason: why.trim() }, ask === 'cancel' ? 'لغو شد' : 'برگشت داده شد')}>{ask === 'cancel' ? 'لغو انبارگردانی' : 'برگشت'}</button><button className="im-btn im-btn-sm" onClick={() => setAsk(null)}>انصراف</button></div>}
    </div>
  )
}
