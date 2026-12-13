// Pure helpers of the «office-gcal» function (no I/O), tested in src/modules/office/lib/officeGcal.test.mjs.
// Google Calendar ⇄ the executive's office: a Farin meeting becomes an event (marked with its Farin id), and events
// read back from Google become the payload of ofc_gcal_apply().

export const SCOPE = 'https://www.googleapis.com/auth/calendar.events'
export const TZ = 'Asia/Tehran'

export function redirectUri(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/functions/v1/office-gcal/callback`
}

export function authUrl(clientId: string, origin: string, state: string): string {
  const q = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri(origin), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

/** an address the browser may be sent back to: https anywhere, http only on this machine */
export function safeReturn(url: unknown): string | null {
  if (typeof url !== 'string' || url.length > 500) return null
  try {
    const u = new URL(url)
    if (u.protocol === 'https:' || (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return u.toString()
  } catch { /* not a URL */ }
  return null
}
export function withParam(url: string, k: string, v: string): string {
  const u = new URL(url); u.searchParams.set(k, v); return u.toString()
}

export interface MeetingRow {
  id: string; title: string; kind: string; location: string | null; online_link: string | null
  starts_at: string; ends_at: string; all_day: boolean; status: string; confidential: boolean
  participants: string | null; agenda: string | null; code: string
}

/** the Tehran calendar day (yyyy-mm-dd) of a moment */
export function tehranDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}
const nextDay = (day: string) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }

/** the Google event of a Farin meeting */
export function eventBody(m: MeetingRow): Record<string, unknown> {
  const description = [
    m.agenda ? `دستور جلسه: ${m.agenda}` : '',
    m.participants ? `شرکت‌کنندگان: ${m.participants}` : '',
    m.online_link ? `پیوند: ${m.online_link}` : '',
    `ثبت‌شده در فرین (${m.code})`,
  ].filter(Boolean).join('\n')
  const time = m.all_day
    ? { start: { date: tehranDay(m.starts_at) }, end: { date: nextDay(tehranDay(m.ends_at)) } }
    : { start: { dateTime: new Date(m.starts_at).toISOString(), timeZone: TZ }, end: { dateTime: new Date(m.ends_at).toISOString(), timeZone: TZ } }
  return {
    summary: m.title,
    location: m.location ?? (m.online_link ? m.online_link : undefined),
    description,
    ...time,
    status: m.status === 'pending' ? 'tentative' : 'confirmed',
    visibility: m.confidential ? 'private' : 'default',
    transparency: 'opaque',
    extendedProperties: { private: { farinId: m.id } },
  }
}

export interface GEvent {
  id: string; etag?: string; status?: string; summary?: string; location?: string
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }
  extendedProperties?: { private?: Record<string, string> }
}

/** what ofc_gcal_apply() takes from one Google event; an all-day event runs 00:00 to 23:59 Tehran of its days */
export function applyPayload(e: GEvent): Record<string, unknown> {
  const allDay = !!e.start?.date && !e.start?.dateTime
  const start = allDay ? `${e.start!.date}T00:00:00+03:30` : e.start?.dateTime ?? null
  let end: string | null = allDay ? `${e.end?.date ?? e.start!.date}T00:00:00+03:30` : e.end?.dateTime ?? null
  if (allDay && end) end = new Date(new Date(end).getTime() - 60_000).toISOString()
  return {
    id: e.id, etag: e.etag ?? null, status: e.status ?? 'confirmed', summary: e.summary ?? null, location: e.location ?? null,
    start: start ? new Date(start).toISOString() : null, end: end ? new Date(end).toISOString() : null,
    all_day: allDay, farin_id: e.extendedProperties?.private?.farinId ?? null,
  }
}

/** true when the stored access token cannot be used for another minute */
export const expired = (expiresAt: string | null | undefined, now = Date.now()) => !expiresAt || new Date(expiresAt).getTime() - now < 60_000
