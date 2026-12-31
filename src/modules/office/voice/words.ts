import type { VItem, VSegment, VSpeaker } from './useVoice'

export const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
export const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), p = (x: number) => String(x).padStart(2, '0'); return fa(`${h ? `${h}:` : ''}${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`) }
export const KIND: Record<VItem['kind'], string> = { resolution: 'مصوبه', decision: 'تصمیم', commitment: 'تعهد', action: 'اقدام', followup: 'نیازمند پیگیری', disagreement: 'اختلاف‌نظر', open: 'موضوع باز' }
/** the order of the proposals, with what each kind means and where it goes */
export const GROUPS: { k: VItem['kind']; t: string; say: string; put: string; rtype?: string }[] = [
  { k: 'resolution', t: 'مصوبه‌ها', say: 'جلسه رسماً تصویب کرد', put: 'ثبت مصوبه', rtype: 'resolution' },
  { k: 'commitment', t: 'تعهدها', say: 'کسی خودش انجام کاری را پذیرفت', put: 'ثبت تعهد', rtype: 'commitment' },
  { k: 'action', t: 'اقدام‌ها', say: 'کاری که به دیگری سپرده شد', put: 'ثبت اقدام', rtype: 'executive_action' },
  { k: 'decision', t: 'تصمیم‌ها', say: 'تصمیمی که کار تازه‌ای برای کسی ندارد', put: 'ثبت تصمیم', rtype: 'decision' },
  { k: 'followup', t: 'نیازمند پیگیری', say: 'باید دنبال شود، ولی به کسی سپرده نشد', put: 'ثبت برای پیگیری', rtype: 'review_request' },
  { k: 'disagreement', t: 'اختلاف‌نظرها', say: 'نظرها یکی نشد', put: 'ثبت در توضیحات موضوع' },
  { k: 'open', t: 'موضوع‌های باز', say: 'مطرح شد و تصمیمی گرفته نشد', put: 'ثبت در توضیحات موضوع' },
]
export const TRUST = { sure: { t: 'صریح در مذاکرات', c: 'var(--ofc-green)' }, check: { t: 'نیازمند تأیید دبیر', c: 'var(--ofc-amber)' }, open: { t: 'نیازمند تعیین تکلیف', c: 'var(--ofc-rose)' } }
const TINT = ['var(--ofc-blue)', 'var(--ofc-teal)', 'var(--ofc-amber)', 'var(--ofc-violet)', 'var(--ofc-sky)', 'var(--ofc-rose)', 'var(--ofc-green)', 'var(--ofc-slate)']
export const tint = (s?: { n: number } | null) => (s ? TINT[(s.n - 1) % TINT.length] : 'var(--ofc-slate)')
/** the voices that say something, or were given a name by hand; a voice left over from a split has nothing to show */
export const heardOf = (v: { speakers: VSpeaker[]; segments: VSegment[] }) => v.speakers.filter((s) => s.person_id || s.name || v.segments.some((x) => x.speaker_id === s.id))
/** a disagreement and an open matter are written in the remarks of their topic, not among the resolutions */
export const noteOnly = (k: VItem['kind']) => k === 'disagreement' || k === 'open'
export const personOf = (dir: { user_id: string | null; name: string }[], id: string | null) => dir.find((p) => p.user_id === id)?.name ?? '—'
