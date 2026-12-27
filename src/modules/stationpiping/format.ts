import { fa } from '../../lib/faNum'
import { formatJalali } from '../../lib/jalali'

export { fa }
export const pct = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? '—' : `${fa(v, d)}٪`)
export const jd = (iso: string | null | undefined) => (iso ? formatJalali(iso.slice(0, 10)) : '—')
