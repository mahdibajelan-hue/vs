import { useCallback, useEffect, useState } from 'react'
import { Check, FileText, Image as ImageIcon, Inbox, Loader2, MapPin, MessageCircle, Mic, Moon, RefreshCw, Sun, X } from 'lucide-react'
import { attachBaleInbox, baleBriefNow, balePoll, dismissBaleInbox, evidenceUrl, loadBaleInbox, type BaleInboxItem } from '../../repo/travelRepo'
import { loadPlan } from '../../repo/planRepo'
import type { PlanItem } from '../../lib/visitPlan'
import { faNum, shamsi } from '../../lib/fa'
import { BaleConnect } from '../travel/BaleConnect'

const KIND_ICON = { text: MessageCircle, voice: Mic, photo: ImageIcon, location: MapPin, document: FileText }
const KIND_LABEL = { text: 'متن', voice: 'صدا', photo: 'عکس', location: 'موقعیت', document: 'فایل' }
const hm = (iso: string) => { try { return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }).format(new Date(iso)) } catch { return '' } }

/**
 * The visit plan in Bale (trial): send the morning brief or the night summary to yourself now, read what the team sent
 * the bot, and attach the messages that were not given a station in Bale. Attached messages become a line in the
 * station's note (seen on the calendar) and, for photos / voice / files, mission evidence.
 */
export function BaleTripPanel({ missionId, editable, onChanged }: { missionId: string; editable: boolean; onChanged: () => void }) {
  const [inbox, setInbox] = useState<BaleInboxItem[] | null>(null)
  const [items, setItems] = useState<PlanItem[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pick, setPick] = useState<Record<number, string>>({})
  const [thumbs, setThumbs] = useState<Record<number, string>>({})

  const reload = useCallback(async () => {
    const [ib, it] = await Promise.all([loadBaleInbox(missionId).catch(() => [] as BaleInboxItem[]), loadPlan(missionId).catch(() => [] as PlanItem[])])
    setInbox(ib); setItems(it)
  }, [missionId])
  useEffect(() => { reload() }, [reload])
  // small previews of the photos waiting in the inbox
  useEffect(() => {
    for (const r of inbox ?? []) if (r.kind === 'photo' && r.filePath && r.status === 'new' && !thumbs[r.id]) evidenceUrl(r.filePath).then((u) => u && setThumbs((t) => ({ ...t, [r.id]: u })))
  }, [inbox, thumbs])

  async function run(key: string, f: () => Promise<string>) {
    setBusy(key); setMsg(null)
    try { const text = await f(); setMsg({ ok: true, text }); await reload(); onChanged() } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(null) }
  }
  const brief = (kind: 'morning' | 'night') => run(kind, async () => {
    const r = await baleBriefNow(missionId, kind)
    if (!r.sent) return r.reason === 'no_stations' ? 'برای این روز ایستگاهی در برنامه نیست.' : 'پیامی فرستاده نشد.'
    return `${kind === 'morning' ? 'برنامهٔ صبح' : 'گزارش شب'} (${shamsi(r.day ?? '')}) در بله برای شما فرستاده شد. با دکمه‌های زیر پیام نتیجهٔ ایستگاه‌ها را بزنید یا نکته، عکس و صدا بفرستید.`
  })
  const poll = () => run('poll', async () => { const r = await balePoll(); return r.read ? `${faNum(r.read)} پیام تازه از بله خوانده شد.` : 'پیام تازه‌ای در بله نبود.' })

  const fresh = (inbox ?? []).filter((r) => r.status === 'new')
  const doneCount = (inbox ?? []).filter((r) => r.status === 'assigned').length
  const titleOf = (id: string | null) => items.find((x) => x.id === id)?.title ?? ''

  return (
    <section className="ms-bale-trip" aria-label="بله در سفر">
      <div className="flex flex-wrap items-center gap-2">
        <b className="inline-flex items-center gap-1.5 text-[13px]"><MessageCircle size={15} aria-hidden /> بله در سفر <span className="ms-pill">آزمایشی</span></b>
        <span className="ms-muted text-[11.5px]">ساعت ۷:۳۰ برنامهٔ روز و ساعت ۲۰ گزارش شب برای متقاضی و همراهان فرستاده می‌شود.</span>
      </div>
      <div className="mt-2"><BaleConnect compact /></div>
      {editable && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="ms-btn ms-btn-sm" disabled={!!busy} onClick={() => brief('morning')}>{busy === 'morning' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Sun size={14} aria-hidden />} برنامهٔ صبح را همین حالا بفرست</button>
          <button className="ms-btn ms-btn-sm" disabled={!!busy} onClick={() => brief('night')}>{busy === 'night' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Moon size={14} aria-hidden />} گزارش شب را همین حالا بفرست</button>
          <button className="ms-btn ms-btn-ghost ms-btn-sm" disabled={!!busy} onClick={poll}>{busy === 'poll' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} خواندن پیام‌های تازهٔ بله</button>
        </div>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className="mt-2 text-[12px] leading-6" style={{ color: msg.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{msg.text}</p>}

      <div className="mt-3">
        <p className="mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-extrabold"><Inbox size={14} aria-hidden /> صندوق پیام‌های بله {fresh.length > 0 && <span className="ms-pill">{faNum(fresh.length)} بدون ایستگاه</span>}{doneCount > 0 && <span className="ms-muted text-[11px] font-normal">· {faNum(doneCount)} پیام به ایستگاه‌ها وصل شده</span>}</p>
        {inbox === null ? <Loader2 className="animate-spin" size={16} aria-label="در حال بارگذاری" />
          : !fresh.length ? <p className="ms-muted text-[12px]">پیامی بدون ایستگاه نمانده است. پیام‌هایی که در بله به ایستگاه وصل شوند، در یادداشت همان ایستگاه در تقویم دیده می‌شوند.</p>
          : (
            <ul className="flex flex-col gap-2">
              {fresh.map((r) => {
                const Icon = KIND_ICON[r.kind]
                return (
                  <li key={r.id} className="ms-bale-msg">
                    {thumbs[r.id] ? <img src={thumbs[r.id]} alt="" className="ms-bale-thumb" /> : <span className="ms-bale-ic"><Icon size={16} aria-hidden /></span>}
                    <div className="min-w-0 flex-1">
                      <p className="ms-muted text-[11px]">{KIND_LABEL[r.kind]} · {hm(r.createdAt)} · {shamsi(r.createdAt.slice(0, 10))}</p>
                      <p className="text-[12.5px] leading-6">{r.kind === 'location' ? `${r.lat?.toFixed(5)}، ${r.lng?.toFixed(5)}` : r.body || <span className="ms-muted">(بدون متن)</span>}</p>
                      {r.kind === 'location' && <a className="text-[11.5px] underline" href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=16/${r.lat}/${r.lng}`} target="_blank" rel="noreferrer">دیدن روی نقشه</a>}
                    </div>
                    {editable && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select className="ms-select ms-bale-pick" value={pick[r.id] ?? ''} onChange={(e) => setPick((p) => ({ ...p, [r.id]: e.target.value }))} aria-label="ایستگاه">
                          <option value="">ایستگاه…</option>
                          {items.filter((x) => x.id && x.status !== 'skipped').map((x) => <option key={x.id} value={x.id}>{shamsi(x.day)} {faNum(x.startTime)} — {x.title}</option>)}
                        </select>
                        <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={!pick[r.id] || !!busy} onClick={() => run(`a${r.id}`, async () => { await attachBaleInbox(r.id, pick[r.id]); return `به «${titleOf(pick[r.id])}» وصل شد.` })}><Check size={13} aria-hidden /> وصل کن</button>
                        <button className="ms-btn ms-btn-ghost ms-btn-sm" disabled={!!busy} aria-label="کنار گذاشتن" title="کنار گذاشتن" onClick={() => run(`d${r.id}`, async () => { await dismissBaleInbox(r.id); return 'کنار گذاشته شد.' })}><X size={13} aria-hidden /></button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
      </div>
    </section>
  )
}
