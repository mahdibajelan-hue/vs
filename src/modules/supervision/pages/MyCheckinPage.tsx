import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Clock, Fingerprint, Link2, Loader2, LogIn, LogOut, MapPin, RefreshCw, ScanFace, ShieldCheck, Smartphone, TriangleAlert } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { formatJalali } from '../../../lib/jalali'
import { STATUS_FA } from '../lib/svCalc'
import { fixWithNetworkFallback, isApproximate } from '../lib/geo'
import { addDays, fa, faNum, monthDays, monthLabel, thisMonth, todayLocal, weekdayFa } from '../lib/svMonth'
import type { SvStatus } from '../types'
import { FACES, FACE_FA, MEAL_FA } from '../lib/svMenu'
import { myMenu, rateMeal, type MyMeal } from '../lib/menuApi'
import { mealNutrition } from '../lib/svNutrition'
import { installId, passkeyError, punchToken } from '../lib/passkey'
import { addFinger, connectPhone, fingerPossible, phoneError, phoneKeyId, phoneToken } from '../lib/deviceKey'
import { CONSENT, loadWatcher, type FaceResult } from '../lib/face'
import { FaceSheet, type FaceAnswer } from '../components/FaceSheet'
import { TimeField } from '../components/TimeField'
import { onPhoneNow } from '../../../lib/identityLevel'

export type DeviceStatus = 'none' | 'pending' | 'active' | 'revoked'
export interface MyLink { person_id: string; project_id: string; project_name: string; full_name: string; role_title: string; shift_start: string | null; shift_end: string | null; sites: number; require_device?: boolean; device_status?: DeviceStatus; /** the state of each phone connected with one tap, by its name */ phones?: Record<string, DeviceStatus> }
type Day = { day: string; status: SvStatus; check_in: string | null; check_out: string | null; hours: number; overtime: number; source: string }
type Punch = { kind: 'in' | 'out'; at: string; day: string; accepted: boolean; reason: string; distance_m: number | null; site: string | null }
type Result = { accepted: boolean; reason: string; quality: 'gps' | 'network'; verified?: boolean; bio?: boolean; face?: '' | FaceResult; hours?: number; distance_m: number; radius_m: number; site: string; day: string; accuracy_m: number; network_max_m: number; check_in: string | null; check_out: string | null }

/** the person's own state: the stay that is open now, the recorded face, and days whose «خروج» was never pressed */
export interface MyState {
  open: { day: string; since: string } | null
  break_free_min: number; max_open_hours: number; face_mode: 'off' | 'trial' | 'on'
  face: { status: 'pending' | 'active' | 'revoked'; at: string; note: string } | null; face_pending: boolean
  bio: string[]
  forgotten: { day: string; check_in: string; claim: string | null; shift_end: string | null }[]
}

export async function loadMyLinks(): Promise<MyLink[]> {
  const { data, error } = await supabase.rpc('sv_my_links')
  return error ? [] : ((data ?? []) as MyLink[])
}

const dist = (m: number) => (m >= 1000 ? `${faNum(Math.round(m / 100) / 10)} کیلومتر` : `${fa(Math.round(m))} متر`)
const clock = (iso: string) => fa(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)))
const REASON: Record<string, string> = { outside: 'خارج از محدوده', low_accuracy: 'دقت کم', no_check_in: 'بدون ورود', locked: 'ماه بسته', device_required: 'بدون تأیید گوشی', device_pending: 'گوشی در انتظار تأیید', no_device: 'گوشی ثبت نشده', already_in: 'ورود تکراری', already_out: 'خروج تکراری', out_too_late: 'خروج خیلی دیر', face_required: 'چهره نشان داده نشد', face_mismatch: 'چهره یکی نبود', face_not_live: 'حرکت سر دیده نشد', face_pending: 'چهره در انتظار تأیید', no_face: 'چهره ثبت نشده', bio_required: 'بدون اثر انگشت', '': '' }

const IOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)
function geoError(e: unknown): string {
  const code = (e as GeolocationPositionError)?.code
  if (code === 1) return IOS
    ? 'اجازهٔ موقعیت داده نشده است. در آیفون: Settings ← Privacy & Security ← Location Services را روشن کنید، سپس در همان صفحه مرورگرتان (Chrome یا Safari) را روی «While Using the App» بگذارید و «Precise Location» را روشن کنید. بعد صفحه را تازه کنید و دوباره بزنید؛ اگر مرورگر پرسید «Allow» را بزنید.'
    : 'اجازهٔ موقعیت داده نشده است. روی آیکون قفل کنار نشانی سایت بزنید، «Location / موقعیت» را روی «اجازه» بگذارید، صفحه را تازه کنید و دوباره بزنید. موقعیت (GPS) گوشی هم باید روشن باشد.'
  if (code === 2) return 'موقعیت در دسترس نیست. GPS (مکان‌یاب) گوشی را روشن کنید و ترجیحاً در فضای باز دوباره امتحان کنید.'
  if (code === 3) return 'گرفتن موقعیت طول کشید. GPS را روشن کنید و دوباره بزنید.'
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'مرورگر فقط روی نشانی امن (https) موقعیت می‌دهد؛ سامانه را با https باز کنید.'
  return 'این مرورگر موقعیت مکانی را پشتیبانی نمی‌کند.'
}
const APPROX_MSG = (acc: number) => IOS
  ? `گوشی فقط «موقعیت تقریبی» می‌دهد (±${fa(Math.round(acc))} متر)، چون «Precise Location» برای مرورگر خاموش است. در آیفون: Settings ← Privacy & Security ← Location Services ← Chrome (یا Safari Websites) ← «Precise Location» را روشن کنید و «While Using the App» را انتخاب کنید. سپس این صفحه را تازه کنید و دوباره بزنید.`
  : `گوشی فقط «موقعیت تقریبی» می‌دهد (±${fa(Math.round(acc))} متر). در تنظیمات گوشی ← Location ← دسترسی برنامه‌ها ← مرورگر، «Use precise location / موقعیت دقیق» را روشن کنید و GPS را روشن نگه دارید، سپس صفحه را تازه کنید و دوباره بزنید.`
function rpcError(m: string): string {
  if (/no_site/.test(m)) return 'هنوز محدودهٔ کارگاه برای این پروژه تعریف نشده است؛ به سرپرست دستگاه نظارت اطلاع دهید.'
  if (/not_linked/.test(m)) return 'حساب شما به نفری در این پروژه وصل نیست یا غیرفعال شده است.'
  if (/no_location/.test(m)) return 'موقعیت گوشی خوانده نشد.'
  if (/bad_token/.test(m)) return 'تأیید گوشی منقضی شد یا معتبر نبود. دوباره بزنید.'
  return 'ثبت انجام نشد. اتصال اینترنت را بررسی کنید و دوباره بزنید.'
}

/**
 * ورود و خروج من — the person checks in and out with their own phone. The location is read only when a button is pressed
 * and checked on the server against the project's sites; time is the server's. Every attempt, accepted or not, is kept.
 */
export function MyCheckinPage({ links, onGoMonth }: { links: MyLink[]; onGoMonth?: () => void }) {
  const [pid, setPid] = useState(links[0]?.person_id ?? '')
  const link = links.find((l) => l.person_id === pid) ?? links[0]
  const days = useMemo(() => monthDays(thisMonth()), [])
  const [att, setAtt] = useState<Day[]>([])
  const [punches, setPunches] = useState<Punch[]>([])
  const [busy, setBusy] = useState<'in' | 'out' | null>(null)
  const [acc, setAcc] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const today = todayLocal()
  // the phone's state, read again whenever the page opens (an approval by the head shows without leaving the module)
  const [devLocal, setDevLocal] = useState<Record<string, DeviceStatus>>({})
  /** this very browser: is it registered as the person's phone, and in what state? undefined = not looked yet */
  const [here, setHere] = useState<Record<string, DeviceStatus>>({})
  const devStatus: DeviceStatus = (link && (devLocal[link.person_id] ?? link.device_status)) || 'none'
  const readDevice = useCallback(async () => {
    if (!link) return
    // asked through the same door as the page itself: a supervisor may have no right to the module's tables
    const [all, mine] = await Promise.all([supabase.rpc('sv_my_links'), phoneKeyId(link.person_id)])
    if (all.error) return
    const now = ((all.data ?? []) as MyLink[]).find((l) => l.person_id === link.person_id)
    const v: DeviceStatus = now?.device_status ?? 'none'
    setHere((x) => ({ ...x, [link.person_id]: mine ? now?.phones?.[mine] ?? 'revoked' : 'none' }))
    setDevLocal((x) => ({ ...x, [link.person_id]: v }))
  }, [link])
  useEffect(() => { void readDevice() }, [readDevice])

  const [state, setState] = useState<{ person: string; v: MyState } | null>(null)
  const mine = state && state.person === link?.person_id ? state.v : null
  const refresh = useCallback(async () => {
    if (!link) return
    const [{ data }, st] = await Promise.all([
      supabase.rpc('sv_my_month', { p_person: link.person_id, p_from: days[0].iso, p_to: days[days.length - 1].iso }),
      supabase.rpc('sv_my_state', { p_person: link.person_id }),
    ])
    if (!st.error) setState({ person: link.person_id, v: st.data as MyState })
    const d = (data ?? { att: [], punches: [] }) as { att: Day[]; punches: Punch[] }
    setAtt(d.att); setPunches(d.punches)
  }, [link, days])
  useEffect(() => { void refresh() }, [refresh])

  // the face finder is fetched before it is needed, so the camera does not wait for it
  const faceAsked = !!mine && mine.face_mode !== 'off' && (mine.face?.status === 'active' || mine.face_pending)
  useEffect(() => { if (faceAsked && onPhoneNow()) void loadWatcher().catch(() => undefined) }, [faceAsked])
  const [sheet, setSheet] = useState<'check' | 'enroll' | null>(null)
  const answer = useRef<((a: FaceAnswer | null) => void) | null>(null)
  const askFace = () => new Promise<FaceAnswer | null>((r) => { answer.current = r; setSheet('check') })
  const closeSheet = (a: FaceAnswer | null) => { setSheet(null); answer.current?.(a); answer.current = null }

  const punch = async (kind: 'in' | 'out') => {
    if (!link) return
    setBusy(kind); setMsg(null)
    // what cannot be recorded is said before the camera opens (the server checks the same again)
    const now = (await supabase.rpc('sv_my_state', { p_person: link.person_id })).data as MyState | null
    if (now) {
      setState({ person: link.person_id, v: now })
      if (kind === 'in' && now.open?.day === today) { setBusy(null); setMsg({ ok: false, text: `ورود شما ساعت ${clock(now.open.since)} ثبت شده و هنوز باز است؛ هنگام رفتن «ثبت خروج» را بزنید.` }); return }
      const row = att.find((a) => a.day === today)
      if (kind === 'out' && !now.open && row?.check_out && row.source === 'gps') { setBusy(null); setMsg({ ok: false, text: `خروج شما ساعت ${fa(row.check_out)} ثبت شده است. اگر دوباره به کارگاه برگشته‌اید، اول «ثبت ورود» را بزنید.` }); return }
    }
    // the phone signs while its place is being read; a phone that is not connected yet is connected by this same tap
    const pass = async (): Promise<string | null> => {
      const mine = here[link.person_id]
      if (mine === 'pending') { await readDevice(); if (!link.require_device) return null }
      if (await phoneKeyId(link.person_id) && mine !== 'revoked') return phoneToken(link.person_id)
      if (devStatus === 'active') return punchToken(link.person_id) // registered with a passkey before
      if (mine === 'pending' || !onPhoneNow()) return null // an earlier attempt that never got approved is replaced by this one
      const st = await connectPhone(link.person_id)
      await readDevice()
      return st === 'active' ? phoneToken(link.person_id) : null
    }
    setAcc(null)
    const placing = fixWithNetworkFallback({ target: 50, maxMs: 15000, onProgress: setAcc }).then((pos) => ({ pos, err: null as unknown }), (err: unknown) => ({ pos: null, err }))
    const { token, err } = await pass().then((token) => ({ token, err: null as unknown }), (err: unknown) => ({ token: null, err }))
    // who holds the phone: asked after the phone's own lock, while the place is still being read
    let seen: FaceAnswer | null = null
    if (faceAsked && (!link.require_device || token)) {
      seen = await askFace()
      if (!seen) { setBusy(null); setMsg({ ok: false, text: 'ثبت انجام نشد؛ هر وقت آماده بودید دوباره بزنید.' }); return }
    }
    const { pos, err: noPlace } = await placing
    if (!pos) { setBusy(null); setMsg({ ok: false, text: geoError(noPlace) }); return }
    if (link.require_device && !token) {
      await readDevice()
      setBusy(null)
      const code = (err as Error | null)?.message ?? ''
      setMsg({ ok: false, text: err ? (devStatus === 'active' && here[link.person_id] === 'none' ? `${passkeyError(err)} اگر گوشی یا مرورگرتان عوض شده، از کارت «گوشی من» همین گوشی را وصل کنید.` : phoneError(err))
        : !onPhoneNow() ? 'در این پروژه ورود و خروج فقط با گوشی خود شما ممکن است؛ سامانه را با گوشی باز کنید.' : 'گوشی شما وصل شده و منتظر تأیید سرپرست نظارت است؛ پس از تأیید می‌توانید ورود و خروج را ثبت کنید.' })
      if (code === 'device_revoked') setDevLocal((x) => ({ ...x, [link.person_id]: 'revoked' }))
      return
    }
    // every reading goes to the server, which decides (GPS, or a cell/Wi-Fi position within the project's limit) and keeps the attempt
    const { data, error } = await supabase.rpc('sv_punch', { p_person: link.person_id, p_kind: kind, p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_accuracy: pos.coords.accuracy, p_device: navigator.userAgent, p_install: installId(), p_token: token, ...(seen?.checkId ? { p_face: seen.checkId } : {}) })
    setBusy(null)
    if (error) { setMsg({ ok: false, text: rpcError(error.message) }); return }
    const r = data as Result
    if (r.accepted) {
      const t = kind === 'in' ? clock(new Date().toISOString()) : r.check_out // the day's first «ورود» is another one when the person came back
      setMsg({ ok: true, text: `${kind === 'in' ? 'ورود' : 'خروج'} ثبت شد${t ? ` — ساعت ${fa(t)}` : ''}${r.verified ? `، با تأیید گوشی${r.bio ? ' و اثر انگشت' : ''}` : ''}${r.face === 'match' ? '، چهره تأیید شد' : r.face === 'unsure' ? '، چهره با اطمینان کم' : r.face === 'mismatch' || r.face === 'not_live' || (seen && !r.face) ? '، بدون تأیید چهره (برای سرپرست علامت خورد)' : ''}؛ «${r.site}»، ${dist(r.distance_m)} از مرکز${r.quality === 'network' ? `، با موقعیت آنتن/شبکهٔ گوشی (±${dist(r.accuracy_m)})؛ برای دقت بیشتر GPS را روشن نگه دارید` : ''}.${r.day !== today ? ` (برای روز ${fa(formatJalali(r.day))})` : ''}` })
    } else if (r.reason === 'outside') {
      setMsg({ ok: false, text: `خارج از محدودهٔ کارگاه هستید: ${dist(r.distance_m)} تا «${r.site}» (شعاع مجاز ${fa(r.radius_m)} متر). ثبت نشد؛ این تلاش در سابقه می‌ماند.` })
    } else if (r.reason === 'low_accuracy') {
      setMsg({ ok: false, text: isApproximate(r.accuracy_m)
        ? `${APPROX_MSG(r.accuracy_m)} (حتی موقعیت آنتن تا ±${dist(r.network_max_m)} پذیرفته می‌شود.)`
        : `دقت موقعیت گوشی کافی نیست (±${dist(r.accuracy_m)}؛ حداکثر مجاز ±${dist(r.network_max_m)}). GPS را روشن کنید، چند لحظه در فضای باز بمانید و دوباره بزنید.` })
    } else if (r.reason === 'no_check_in') {
      setMsg({ ok: false, text: 'امروز «ورود» ثبت نشده است؛ اول ورود را بزنید.' })
    } else if (r.reason === 'locked') {
      setMsg({ ok: false, text: 'گزارش این ماه امضا شده و بسته است؛ به سرپرست نظارت اطلاع دهید.' })
    } else if (r.reason === 'already_in') {
      setMsg({ ok: false, text: `ورود شما${r.check_in ? ` ساعت ${fa(r.check_in)}` : ''} ثبت شده و هنوز باز است؛ هنگام رفتن «ثبت خروج» را بزنید.` })
    } else if (r.reason === 'already_out') {
      setMsg({ ok: false, text: `خروج شما ساعت ${fa(r.check_out ?? '')} ثبت شده است. اگر دوباره به کارگاه برگشته‌اید، اول «ثبت ورود» را بزنید.` })
    } else if (r.reason === 'out_too_late') {
      setMsg({ ok: false, text: `از ورود شما بیش از ${fa(mine?.max_open_hours ?? 16)} ساعت گذشته است و این خروج برای آن روز پذیرفته نمی‌شود. ساعت خروج آن روز را در کارت «خروج ثبت نشده» بنویسید.` })
    } else if (r.reason === 'no_face' || r.reason === 'face_pending') {
      setMsg({ ok: false, text: r.reason === 'no_face' ? 'در این پروژه نشان دادن چهره لازم است؛ اول در کارت «چهرهٔ من» چهره‌تان را ثبت کنید.' : 'چهرهٔ شما ثبت شده و منتظر تأیید سرپرست نظارت است.' })
    } else if (r.reason === 'face_required' || r.reason === 'face_mismatch' || r.reason === 'face_not_live') {
      setMsg({ ok: false, text: `چهره تأیید نشد و ثبت انجام نشد${seen?.why ? ` (${seen.why})` : ''}. این تلاش برای سرپرست فرستاده شد؛ او می‌تواند حضور شما را دستی ثبت کند.` })
    } else if (r.reason === 'bio_required') {
      setMsg({ ok: false, text: 'اثر انگشت یا قفل گوشی تأیید نشد؛ دوباره بزنید و آن را تأیید کنید.' })
    } else if (r.reason === 'device_required' || r.reason === 'device_pending' || r.reason === 'no_device') {
      setMsg({ ok: false, text: r.reason === 'device_pending' ? 'گوشی شما هنوز تأیید نشده است؛ ثبت نشد.' : r.reason === 'no_device' ? 'گوشی شما وصل نیست؛ در کارت «گوشی من» آن را وصل کنید.' : 'ثبت فقط از گوشی وصل‌شدهٔ خودتان پذیرفته می‌شود.' })
    }
    await refresh()
  }

  if (!link) return <div className="im-card im-empty">حساب شما هنوز به نامتان در دستگاه نظارت هیچ پروژه‌ای وصل نیست؛ تا آن هنگام گوشی هم وصل نمی‌شود. از مدیر سامانه یا مدیر پروژه بخواهید در «داده‌های پایه ← پروژه ← ساختار و تیم»، در ردیف شما (ناظر کارگاهی)، حساب کاربری شما را انتخاب و ذخیره کند. سپس همین صفحه را تازه کنید.</div>
  const t = att.find((a) => a.day === today)
  // a night shift checked in yesterday evening is closed with «خروج» this morning
  const yesterdayOpen = att.find((a) => a.day === addDays(today, -1) && a.check_in && !a.check_out)
  const next: 'in' | 'out' = mine ? (mine.open ? 'out' : 'in') : t?.check_in && !t.check_out ? 'out' : yesterdayOpen && !t?.check_in ? 'out' : 'in'
  const worked = att.filter((a) => a.status === 'present' || a.status === 'mission').length
  // today's stays, oldest first
  const stays: { from: string; to: string | null }[] = []
  for (const p of [...punches].filter((x) => x.accepted && x.day === (mine?.open?.day ?? today)).sort((a, b) => a.at.localeCompare(b.at))) {
    const l = stays[stays.length - 1]
    if (p.kind === 'in') { if (!l || l.to) stays.push({ from: p.at, to: null }) } else if (l) l.to = p.at
  }
  const gps = att.filter((a) => a.source === 'gps').length

  return (
    <div className="sv-me">
      {links.length > 1 && (
        <div className="im-seg" role="tablist" aria-label="پروژه">
          {links.map((l) => <button key={l.person_id} role="tab" aria-selected={l.person_id === link.person_id} className={l.person_id === link.person_id ? 'on' : ''} onClick={() => { setPid(l.person_id); setMsg(null) }}>{l.project_name}</button>)}
        </div>
      )}
      {onGoMonth && (
        <p className="sv-note sv-me-scope">
          این صفحه فقط {links.length > 1 ? 'پروژه‌هایی' : 'پروژه‌ای'} را نشان می‌دهد که حساب شما در «ساختار و تیم» آن به‌عنوان ناظر کارگاهی ثبت شده است.
          حضور و غیاب همهٔ پروژه‌هایی که به آن‌ها دسترسی دارید در <button type="button" className="sv-link" onClick={onGoMonth}>«حضور و غیاب»</button> و با انتخاب پروژه از بالای صفحه دیده می‌شود.
        </p>
      )}
      <section className="sv-me-card">
        <div className="sv-me-who">
          <b>{link.full_name}</b>
          <span>{link.role_title}{link.shift_start && link.shift_end ? `، ساعت کاری از ${fa(link.shift_start)} تا ${fa(link.shift_end)}` : ''}</span>
          <span>{link.project_name}</span>
        </div>
        <div className="sv-me-today">
          <span>{weekdayFa(today)} {fa(formatJalali(today))}</span>
          <div className="sv-me-times">
            <div><small>ورود</small><b>{t?.check_in ? fa(t.check_in) : '—'}</b></div>
            <div><small>خروج</small><b>{t?.check_out ? fa(t.check_out) : '—'}</b></div>
            <div><small>کارکرد</small><b>{t?.check_in && t.check_out ? faNum(t.hours) : '—'}</b></div>
          </div>
          {t && t.status !== 'present' && <span className="sv-note">وضعیت امروز: {STATUS_FA[t.status]}</span>}
        </div>
        {mine?.open && <p className="sv-me-open"><Clock size={15} /> از ساعت {clock(mine.open.since)}{mine.open.day !== today ? ' دیروز' : ''} در کارگاه هستید؛ هنگام رفتن خروج بزنید.</p>}
        {stays.length > 1 && <ul className="sv-me-stays" aria-label="ورود و خروج‌های امروز">{stays.map((x) => <li key={x.from}>{clock(x.from)} تا {x.to ? clock(x.to) : 'اکنون'}</li>)}</ul>}
        {stays.length > 0 && !mine?.open && <p className="sv-note" style={{ margin: 0, textAlign: 'center' }}>اگر دوباره به کارگاه برگشتید، دوباره «ثبت ورود» را بزنید؛ {mine?.break_free_min ? `وقفهٔ تا ${fa(mine.break_free_min)} دقیقه از کارکرد کم نمی‌شود.` : 'فاصله از کارکرد کم می‌شود.'}</p>}
        {link.sites === 0 && <p className="sv-me-msg bad"><TriangleAlert size={16} /> هنوز محدودهٔ کارگاه تعریف نشده؛ ثبت با گوشی پس از تعریف آن در «تنظیمات» ممکن می‌شود.</p>}
        <div className="sv-me-btns">
          <button className={`sv-me-btn in ${next === 'in' ? 'next' : ''}`} onClick={() => punch('in')} disabled={!!busy}>
            {busy === 'in' ? <Loader2 className="animate-spin" size={26} /> : <LogIn size={26} />}<span>ثبت ورود</span>
          </button>
          <button className={`sv-me-btn out ${next === 'out' ? 'next' : ''}`} onClick={() => punch('out')} disabled={!!busy}>
            {busy === 'out' ? <Loader2 className="animate-spin" size={26} /> : <LogOut size={26} />}<span>ثبت خروج</span>
          </button>
        </div>
        {busy && <p className="sv-note" style={{ textAlign: 'center' }}>در حال گرفتن موقعیت گوشی (GPS، و اگر دقیق نشد آنتن و شبکه){acc != null ? ` — دقت فعلی ±${fa(Math.round(acc))} متر` : ''}…</p>}
        {msg && <p className={`sv-me-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.ok ? <ShieldCheck size={16} /> : <TriangleAlert size={16} />}{msg.text}</p>}
        <p className="sv-note sv-me-privacy"><MapPin size={12} /> موقعیت فقط هنگام زدن دکمه یک بار خوانده می‌شود و با محدودهٔ کارگاه مقایسه می‌شود؛ ساعت ثبت، ساعت سرور است نه ساعت گوشی.</p>
      </section>

      {mine && mine.forgotten.length > 0 && <Forgotten key={`f${link.person_id}`} personId={link.person_id} list={mine.forgotten} onDone={refresh} />}

      <PhoneCard key={link.person_id} link={link} status={devStatus} here={here[link.person_id] ?? null} onConnected={readDevice} bio={mine?.bio ?? null} onBio={refresh} />

      {mine && mine.face_mode !== 'off' && <FaceCard state={mine} onRecord={() => setSheet('enroll')} />}
      {sheet && <FaceSheet personId={link.person_id} mode={sheet} strict={mine?.face_mode === 'on'} onCancel={() => closeSheet(null)} onDone={(a) => { const was = sheet; closeSheet(a); if (was === 'enroll') void refresh() }} />}

      <MealRating personId={link.person_id} />

      <section className="sv-me-card">
        <div className="sv-me-head"><b>{fa(monthLabel(thisMonth()))}</b><span>{fa(worked)} روز کارکرد، {fa(gps)} روز با گوشی</span><button className="sv-iconbtn" onClick={() => void refresh()} aria-label="تازه کردن"><RefreshCw size={15} /></button></div>
        <div className="im-table-wrap"><table className="im-table sv-me-table">
          <thead><tr><th>روز</th><th>وضعیت</th><th>ورود</th><th>خروج</th><th>ساعت</th></tr></thead>
          <tbody>
            {[...att].reverse().map((a) => (
              <tr key={a.day}>
                <td>{fa(formatJalali(a.day).slice(5))} <small className="sv-note">{weekdayFa(a.day)}</small></td>
                <td>{STATUS_FA[a.status]}{a.source === 'gps' && <MapPin size={11} className="sv-gps-ico" aria-label="با گوشی" />}</td>
                <td>{a.check_in ? fa(a.check_in) : '—'}</td><td>{a.check_out ? fa(a.check_out) : '—'}</td><td>{a.check_in && a.check_out ? faNum(a.hours) : '—'}</td>
              </tr>
            ))}
            {!att.length && <tr><td colSpan={5} className="sv-note">در این ماه روزی ثبت نشده است.</td></tr>}
          </tbody>
        </table></div>
        {punches.length > 0 && (
          <details className="sv-sign-hist">
            <summary>همهٔ تلاش‌های ثبت ({fa(punches.length)})</summary>
            <ul>{punches.map((p, i) => <li key={i}>{fa(formatJalali(p.day).slice(5))}، {clock(p.at)}، {p.kind === 'in' ? 'ورود' : 'خروج'}، {p.accepted ? 'پذیرفته' : `رد: ${REASON[p.reason] ?? p.reason}`}{p.distance_m != null ? `، ${dist(p.distance_m)}${p.site ? ` تا ${p.site}` : ''}` : ''}</li>)}</ul>
          </details>
        )}
      </section>
    </div>
  )
}

/** a page opened inside another app (Bale, Telegram, Instagram …) keeps its own store: the phone would look like a new one in Chrome */
const inApp = () => /; wv\)|FBAN|FBAV|Instagram|Telegram/i.test(navigator.userAgent)

/** گوشی من — connecting this phone with one tap, and its state */
function PhoneCard({ link, status, here, onConnected, bio, onBio }: { link: MyLink; status: DeviceStatus; here: DeviceStatus | null; onConnected: () => Promise<void>; /** the phones whose fingerprint is asked for */ bio: string[] | null; onBio: () => Promise<void> }) {
  const [finger, setFinger] = useState<'off' | 'can' | 'on'>('off')
  useEffect(() => {
    let live = true
    if (here !== 'active' || !bio) return
    void Promise.all([phoneKeyId(link.person_id), fingerPossible()]).then(([id, can]) => { if (live) setFinger(id && bio.includes(id) ? 'on' : can ? 'can' : 'off') })
    return () => { live = false }
  }, [here, bio, link.person_id])
  const lock = async () => {
    setBusy(true); setMsg(null)
    try { await addFinger(link.person_id); await onBio(); setMsg({ ok: true, text: 'فعال شد. از این پس هنگام ورود و خروج، اثر انگشت یا چهرهٔ گوشی خواسته می‌شود.' }) } catch (e) { setMsg({ ok: false, text: phoneError(e) }) }
    setBusy(false)
  }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const phone = onPhoneNow()
  const connect = async () => {
    if (status === 'active' && !window.confirm('هم‌اکنون گوشی (یا مرورگر) دیگری برای شما وصل است. این گوشی پس از تأیید سرپرست نظارت جای آن را می‌گیرد. ادامه می‌دهید؟')) return
    setBusy(true); setMsg(null)
    try {
      const st = await connectPhone(link.person_id)
      await onConnected()
      setMsg({ ok: true, text: st === 'active' ? 'گوشی شما وصل شد. از این پس فقط «ثبت ورود» و «ثبت خروج» را بزنید.' : 'گوشی شما وصل شد و به سرپرست نظارت خبر داده شد؛ پس از تأیید او فعال می‌شود.' })
    } catch (e) { setMsg({ ok: false, text: phoneError(e) }) }
    setBusy(false)
  }
  const ready = here === 'active', waiting = here === 'pending' || (status === 'pending' && !phone)
  const [chip, tone, text]: [string, string, string] = ready ? ['وصل است', 'ok', 'این گوشی به نام شما وصل است و کار دیگری لازم نیست؛ هر ورود و خروج خودکار با کلید همین گوشی تأیید می‌شود.']
    : waiting ? ['منتظر تأیید', 'wait', status === 'active' ? 'این گوشی وصل شده و منتظر تأیید سرپرست نظارت است؛ تا آن هنگام گوشی قبلی شما فعال می‌ماند.' : 'گوشی شما وصل شده و منتظر تأیید سرپرست نظارت است.']
    : status === 'active' ? ['گوشی دیگری وصل است', 'wait', phone ? 'گوشی شما پیش‌تر وصل شده است. اگر گوشی یا مرورگرتان را عوض کرده‌اید، این گوشی را به‌جای آن وصل کنید.' : 'گوشی شما وصل است. برای ثبت ورود و خروج، سامانه را با همان گوشی باز کنید.']
    : [status === 'revoked' ? 'غیرفعال' : 'وصل نشده', link.require_device ? 'bad' : 'wait', phone ? 'با یک بار زدن دکمهٔ زیر، این گوشی به نام شما وصل می‌شود؛ نه رمز تازه می‌خواهد و نه حساب گوگل. اگر نزنید هم با نخستین «ثبت ورود» خودش وصل می‌شود.' : 'برای وصل کردن گوشی، سامانه را با گوشی خودتان باز کنید و وارد همین صفحه شوید.']
  const button = phone && here !== null && !ready && here !== 'pending'
  return (
    <section className="sv-me-card sv-phone">
      <div className="sv-me-head"><b><Smartphone size={16} style={{ display: 'inline', verticalAlign: -3 }} /> گوشی من</b><span className={`sv-phone-state is-${tone}`}>{chip}</span></div>
      <p className="sv-note" style={{ margin: 0, lineHeight: 1.9 }}>{text}</p>
      {phone && inApp() && !ready && <p className="sv-me-msg bad"><TriangleAlert size={16} /> این صفحه داخل برنامهٔ دیگری باز شده است. آن را در مرورگر گوشی (Chrome یا Safari) باز کنید تا اتصال گوشی ماندگار بماند.</p>}
      {button && <button className="im-btn im-btn-primary sv-phone-go" onClick={connect} disabled={busy}>{busy ? <Loader2 size={17} className="animate-spin" /> : <Link2 size={17} />} {status === 'active' ? 'این گوشی را وصل کن' : 'وصل کردن این گوشی'}</button>}
      {ready && finger === 'can' && <>
        <button className="im-btn im-btn-primary sv-phone-go" onClick={lock} disabled={busy}>{busy ? <Loader2 size={17} className="animate-spin" /> : <Fingerprint size={17} />} فعال کردن اثر انگشت این گوشی</button>
        <p className="sv-note" style={{ margin: 0 }}>همان اثر انگشت یا چهره‌ای که قفل گوشی را باز می‌کند، هنگام ورود و خروج هم پرسیده می‌شود. اثر انگشت از گوشی بیرون نمی‌رود. اگر گوشی اجازه نداد، ثبت حضور بدون آن هم کار می‌کند.</p>
      </>}
      {ready && finger === 'on' && <p className="sv-note" style={{ margin: 0 }}><Fingerprint size={13} style={{ display: 'inline', verticalAlign: -2 }} /> اثر انگشت یا قفل این گوشی هنگام ورود و خروج پرسیده می‌شود.</p>}
      {msg && <p className={`sv-me-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.ok ? <ShieldCheck size={16} /> : <TriangleAlert size={16} />}{msg.text}</p>}
    </section>
  )
}

/** چهرهٔ من — recording the face once, with the person's consent, and its state */
function FaceCard({ state, onRecord }: { state: MyState; onRecord: () => void }) {
  const [ok, setOk] = useState(false)
  const [open, setOpen] = useState(false)
  const st = state.face_pending ? 'pending' : state.face?.status ?? 'none', active = state.face?.status === 'active', phone = onPhoneNow()
  const [chip, tone, text]: [string, string, string] = active ? [state.face_pending ? 'ثبت تازه منتظر تأیید' : 'تأییدشده', state.face_pending ? 'wait' : 'ok', 'هنگام ورود و خروج، دوربین چند ثانیه باز می‌شود و دو حرکت کوچک می‌خواهد.']
    : st === 'pending' ? ['منتظر تأیید', 'wait', 'چهرهٔ شما ثبت شد؛ سرپرست نظارت با دیدن خودتان آن را تأیید می‌کند.']
    : [st === 'revoked' ? 'دوباره ثبت کنید' : 'ثبت نشده', state.face_mode === 'on' ? 'bad' : 'wait', st === 'revoked' && state.face?.note ? `ثبت قبلی پذیرفته نشد یا حذف شد (${state.face.note}).` : 'یک بار چهره‌تان را با چرخاندن سر ثبت کنید تا کسی نتواند به‌جای شما ورود و خروج بزند.']
  return (
    <section className="sv-me-card sv-phone">
      <div className="sv-me-head"><b><ScanFace size={16} style={{ display: 'inline', verticalAlign: -3 }} /> چهرهٔ من</b><span className={`sv-phone-state is-${tone}`}>{chip}</span></div>
      <p className="sv-note" style={{ margin: 0 }}>{text}</p>
      {!phone && <p className="sv-note" style={{ margin: 0 }}>ثبت چهره با گوشی خودتان انجام می‌شود.</p>}
      {phone && (active || st === 'pending') && !open && <button className="im-btn im-btn-ghost" onClick={() => setOpen(true)}>ثبت دوبارهٔ چهره</button>}
      {phone && (open || (!active && st !== 'pending')) && <>
        <label className="sv-consent"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>{CONSENT}</span></label>
        <button className="im-btn im-btn-primary sv-phone-go" disabled={!ok} onClick={() => { setOpen(false); onRecord() }}><ScanFace size={17} /> ثبت چهره با دوربین</button>
      </>}
    </section>
  )
}

/** خروج ثبت نشده — the person writes when they left; the head confirms */
function Forgotten({ personId, list, onDone }: { personId: string; list: MyState['forgotten']; onDone: () => Promise<void> }) {
  const [time, setTime] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const send = async (day: string, t: string) => {
    setBusy(day); setMsg(null)
    const { error } = await supabase.rpc('sv_claim_out', { p_person: personId, p_day: day, p_out: t, p_note: '' })
    setBusy('')
    setMsg(error ? { ok: false, text: /locked/.test(error.message) ? 'گزارش این ماه بسته شده است؛ به سرپرست نظارت بگویید.' : 'فرستاده نشد؛ دوباره امتحان کنید.' } : { ok: true, text: 'برای سرپرست نظارت فرستاده شد؛ پس از تأیید او در کارکرد شما حساب می‌شود.' })
    if (!error) await onDone()
  }
  return (
    <section className="sv-me-card sv-forgot">
      <div className="sv-me-head"><b><Clock size={16} style={{ display: 'inline', verticalAlign: -3 }} /> خروج ثبت نشده</b></div>
      <p className="sv-note" style={{ margin: 0 }}>در این روزها ورود زده‌اید ولی خروج نه. ساعت رفتن را بنویسید؛ تا تأیید سرپرست، همان ساعت موظفی و بدون اضافه‌کار حساب می‌شود.</p>
      {list.map((x) => {
        const t = time[x.day] ?? x.claim ?? x.shift_end ?? ''
        return (
          <div key={x.day} className="sv-forgot-row">
            <span><b>{weekdayFa(x.day)} {fa(formatJalali(x.day).slice(5))}</b><small>ورود {fa(x.check_in)}{x.claim ? ` · خروج ${fa(x.claim)}، منتظر تأیید` : ''}</small></span>
            <TimeField label={`ساعت خروج ${fa(formatJalali(x.day))}`} value={t} onChange={(v) => setTime({ ...time, [x.day]: v })} />
            <button className="im-btn im-btn-primary im-btn-sm" disabled={!t || t === x.claim || busy === x.day} onClick={() => void send(x.day, t)}>{busy === x.day ? <Loader2 size={14} className="animate-spin" /> : 'فرستادن'}</button>
          </div>
        )
      })}
      {msg && <p className={`sv-me-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.ok ? <ShieldCheck size={16} /> : <TriangleAlert size={16} />}{msg.text}</p>}
    </section>
  )
}

/** نظر دربارهٔ غذا — one face per meal, for today's and yesterday's menu (the server takes a meal up to two days back). */
function MealRating({ personId }: { personId: string }) {
  const [meals, setMeals] = useState<MyMeal[] | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // after a low score, one line on what was wrong (optional); it reaches the head of supervision with the score
  const [why, setWhy] = useState<{ id: string; score: number; text: string } | null>(null)
  const today = todayLocal()
  useEffect(() => { setMeals(null); void myMenu(personId, addDays(today, -1), today).then(setMeals) }, [personId, today])
  if (!meals?.length) return null
  const rate = async (m: MyMeal, score: number, comment = '') => {
    setMeals((x) => x?.map((o) => (o.id === m.id ? { ...o, mine: score } : o)) ?? x)
    const r = await rateMeal(m.id, score, comment)
    if (!r.ok) setMeals((x) => x?.map((o) => (o.id === m.id ? { ...o, mine: m.mine } : o)) ?? x)
    setMsg(r.ok ? { ok: true, text: comment ? 'نظر و توضیحتان ثبت شد؛ ممنون.' : 'نظرتان ثبت شد؛ ممنون.' } : { ok: false, text: r.error ?? 'ثبت نشد' })
    if (r.ok && score <= 2 && !comment) setWhy({ id: m.id, score, text: '' })
    else setWhy(null)
  }
  const shown = [...meals].filter((m) => m.main).reverse()
  return (
    <section className="sv-me-card sv-rate">
      <div className="sv-me-head"><b>غذا چطور بود؟</b><span>با یک شکلک؛ غذای کم‌رضایت به سرپرست نظارت و مدیر پروژه اعلام می‌شود</span></div>
      {shown.map((m) => (
        <div key={m.id} className="sv-rate-meal">
          <div><b>{MEAL_FA[m.meal]} {m.day === today ? 'امروز' : 'دیروز'}: {m.main}</b><small>{[m.dessert && `دسر: ${m.dessert}`, m.fruit && `میوه: ${m.fruit}`, `${fa(Math.round(mealNutrition(m).kcal).toLocaleString('en'))} کیلوکالری`].filter(Boolean).join('، ')}</small></div>
          <div className="sv-faces" role="group" aria-label={`نظر دربارهٔ ${m.main}`}>
            {FACES.map((f, i) => <button key={f} aria-pressed={m.mine === i + 1} aria-label={FACE_FA[i]} title={FACE_FA[i]} onClick={() => void rate(m, i + 1)}>{f}</button>)}
          </div>
          {why?.id === m.id && (
            <form className="sv-rate-why" onSubmit={(e) => { e.preventDefault(); if (why.text.trim()) void rate(m, why.score, why.text.trim()) }}>
              <input className="im-input" maxLength={200} autoFocus value={why.text} onChange={(e) => setWhy({ ...why, text: e.target.value })} placeholder="چه اشکالی داشت؟ مثلاً: سرد بود، کم‌نمک، مقدار کم (اختیاری)" aria-label={`توضیح دربارهٔ ${m.main}`} />
              <button className="im-btn im-btn-sm" type="submit" disabled={!why.text.trim()}>ثبت</button>
            </form>
          )}
        </div>
      ))}
      {msg && <p className={`sv-me-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.text}</p>}
    </section>
  )
}
