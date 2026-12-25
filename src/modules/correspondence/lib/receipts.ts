import type { CorReferral, Receipt } from '../types'

export const WAYS: [string, string][] = [['secretariat', 'مهر دبیرخانهٔ گیرنده'], ['courier', 'پیک'], ['hand', 'تحویل حضوری'], ['post', 'پست'], ['email', 'رایانامه'], ['fax', 'دورنگار'], ['other', 'روش دیگر']]
export const receiptText = (r: Receipt): string => ({
  issued: 'نامه را امضا و صادر کرد', registered: 'نامه را ثبت کرد', delivered: r.detail.formal ? 'نامه در کارتابل او قرار گرفت' : 'نامه به او ارجاع شد', opened: 'نامه را باز کرد', file: `فایل «${r.detail.name ?? ''}» را باز کرد`,
  ack: `وصول نامه را با رمز یک‌بارمصرف اعلام کرد${r.detail.note ? `: ${r.detail.note}` : ''}`, proof: `تحویل بیرونی را ثبت کرد: ${WAYS.find(([k]) => k === r.detail.way)?.[1] ?? ''}، ${r.detail.to ?? ''}${r.detail.no ? `، شمارهٔ ${r.detail.no}` : ''}`, answer: `به نامه پاسخ داد: ${r.detail.text ?? ''}`,
  out_sent: r.detail.way === 'link' ? 'لینک امن نامه برای او ساخته شد' : `لینک امن نامه با ${r.detail.way === 'sms' ? 'پیامک' : 'ایمیل'} برای او فرستاده شد${r.detail.at_address ? ` (${r.detail.at_address})` : ''}`,
  out_open: 'نامه را از لینک امن باز کرد', out_ack: `وصول نامه را از لینک امن اعلام کرد${r.detail.by_name ? `، به نام «${r.detail.by_name}»` : ''}`,
})[r.kind]
export interface Holder { id: string; name: string; title: string; formal: boolean; delivered: string | null; opened: string | null; times: number; ack: string | null; done: string | null }
/** where the letter stands with each person it was put before: the formal addressees first */
export function holders(receipts: Receipt[], referrals: CorReferral[], named: { id: string; name: string }[]): Holder[] {
  const by = new Map<string, Holder>()
  const get = (id: string, name: string, title = '') => { let h = by.get(id); if (!h) by.set(id, h = { id, name, title, formal: false, delivered: null, opened: null, times: 0, ack: null, done: null }); return h }
  for (const r of receipts) if (r.kind === 'delivered' && r.userId) { const h = get(r.userId, r.name, r.title); h.formal ||= !!r.detail.formal; h.delivered ??= r.at }
  // an addressee the letter could not be put before still shows
  for (const p of named) get(p.id, p.name).formal = true
  for (const r of receipts) { const h = r.userId ? by.get(r.userId) : undefined; if (!h) continue; if (r.kind === 'opened') { h.opened ??= r.at; h.times++ } if (r.kind === 'ack') h.ack = r.at }
  for (const r of referrals) { const h = by.get(r.toUser); if (h && r.doneAt && r.purpose !== 'info') h.done ??= r.doneAt }
  return [...by.values()].sort((a, b) => Number(b.formal) - Number(a.formal))
}
