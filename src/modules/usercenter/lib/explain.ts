import { LEVEL, type Level } from './levels'
import { faNum } from './format'

interface Hand { has_access: boolean; reason: string | null; expires_at: string | null; at: string; by: string | null }
interface OwnAction { action: string; effect: 'allow' | 'deny'; reason: string | null; expires_at: string | null; at: string; by: string | null }
export type AccessSource = 'admin' | 'closed' | 'own' | 'everyone' | 'position' | 'role' | 'start' | 'rule_off' | 'none'
export interface ModuleAccess {
  key: string
  label: string
  open: boolean
  /** null: open with a mixture that is no level of the table */
  level: Level | null
  /** roles kept inside the module (مسئول دفتر، …) */
  inner: string[]
  actions: string[]
  position_level: Level
  positions: { position: string; place: string | null; scope: 'project' | 'program' | 'all'; level: Level }[]
  hand: Hand | null
  own: OwnAction[]
  roles: string[]
  source: AccessSource
}

// ---------------------------------------------------------------- the reason of one module, in words

export type Choice = 'position' | 'level' | 'closed'
/** which of the three choices of the row is on */
export const choiceOf = (m: ModuleAccess): Choice => (m.source === 'closed' ? 'closed' : m.source === 'own' ? 'level' : 'position')
export const isException = (m: ModuleAccess) => choiceOf(m) !== 'position'
export const levelFa = (l: Level | null) => (l ? LEVEL[l].label : 'ترکیب دستی')

const ACTION_FA: Record<string, string> = { view: 'مشاهده', create: 'ایجاد', edit: 'ویرایش', delete: 'حذف', approve: 'تأیید', export: 'خروجی', configure: 'مدیریت', review: 'بررسی', submit: 'ارسال', reject: 'رد' }
const faDay = (iso: string) => new Date(iso).toLocaleDateString('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' })
export const placeFa = (p: { place: string | null; scope: 'project' | 'program' | 'all' }) => p.place || (p.scope === 'all' ? 'کل سازمان' : 'پروژهٔ بی‌نام')

/** what the person has (bold) and where it comes from */
export function explain(m: ModuleAccess, rule: boolean): { has: string; why: string } {
  const first = m.positions[0]
  const inner = m.inner.length && m.key !== 'office' ? ` در این ماژول نقش «${m.inner.join('، ')}» را هم دارد.` : ''
  const gives = !rule ? '' : m.key === 'office' ? '' : first ? ` سمت او «${levelFa(first.level)}» می‌دهد.` : ' سمت او این ماژول را نمی‌دهد.'
  const own = m.hand ?? m.own[0]
  const who = own ? `به‌دست ${own.by ?? 'مدیر'}، ${faDay(own.at)}، ${own.expires_at ? `تا ${faDay(own.expires_at)}` : 'بدون پایان'}${own.reason?.trim() ? `، ${own.reason.trim()}` : ''}.` : ''
  switch (m.source) {
    case 'admin': return { has: 'همهٔ کارها', why: 'مدیر سیستم است.' }
    case 'closed': return { has: 'بسته', why: `${who}${gives}` }
    case 'own': {
      if (!m.open) return { has: 'بسته', why: `مجوز دستی دارد (${m.own.map((o) => ACTION_FA[o.action] ?? o.action).join('، ')}) ولی مشاهده ندارد، پس ماژول باز نمی‌شود. ${who}${gives}` }
      return { has: m.level ? levelFa(m.level) : `ترکیب دستی: ${m.actions.map((a) => ACTION_FA[a] ?? a).join('، ')}`, why: `${who}${gives}${inner}` }
    }
    case 'everyone': return m.inner.length ? { has: m.inner.join('، '), why: '«جلسات من» و دعوت‌ها هم مثل همه برایش باز است.' } : { has: 'جلسات من و دعوت‌ها', why: 'برای همه باز است؛ نقش ثابتی در دفتر ندارد.' }
    case 'position': return { has: levelFa(m.level), why: first ? `از سمت «${first.position}»، ${placeFa(first)}${m.positions.length > 1 ? ` و ${faNum(m.positions.length - 1)} سمت دیگر` : ''}.${inner}` : inner.trim() }
    case 'role': return { has: levelFa(m.level), why: `از نقش سامانهٔ «${m.roles.join('، ')}».${inner}` }
    case 'start': return { has: 'بسته', why: 'از ساخت حساب بسته بوده و کسی بازش نکرده است.' }
    case 'rule_off': return { has: m.actions.length ? levelFa(m.level) : 'باز', why: `قاعدهٔ سمت خاموش است و این ماژول بسته نشده است.${inner}` }
    default: return { has: 'بسته', why: 'سمت او این ماژول را نمی‌دهد.' }
  }
}
