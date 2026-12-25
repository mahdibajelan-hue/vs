import type { EmployerItem, LetterItem, LetterKind, Material, MtlChange, MtlDiscrepancy, MtlLetter, MtlQuote, RegisterType } from '../../types'

export const TYPE_LABEL_FA: Record<RegisterType, string> = { deduct: 'کسر کار', extra: 'اضافه کار', new: 'خرید جدید' }
export const LETTER_KIND_FA: Record<LetterKind, string> = { notice: 'ابلاغ به پیمانکار', price_request: 'درخواست قیمت', record: 'سابقه' }

/** how far one deduction, addition or new purchase has come */
export type RegisterStage = 'change_wait' | 'ready' | 'announced' | 'ask_price' | 'price_wait' | 'quote_wait'
export const STAGE_FA: Record<RegisterStage, { label: string; tone: 'bad' | 'warn' | 'good' | 'neutral' }> = {
  change_wait: { label: 'منتظر تأیید مقدار', tone: 'warn' }, ready: { label: 'آمادهٔ ابلاغ', tone: 'warn' }, announced: { label: 'ابلاغ شد', tone: 'good' },
  ask_price: { label: 'درخواست قیمت بفرستید', tone: 'bad' }, price_wait: { label: 'منتظر قیمت پیمانکار', tone: 'warn' }, quote_wait: { label: 'منتظر تأیید قیمت', tone: 'warn' },
}
export interface RegisterRow {
  /** c:<change> or d:<discrepancy>: the same reference the letters keep */
  ref: string
  type: RegisterType
  stage: RegisterStage
  /** in the contract now: counted in the totals */
  settled: boolean
  /** bought by the employer: no change of the contract */
  byEmployer: boolean
  material: Material
  from: number
  to: number
  /** always positive; the type says the direction */
  qty: number
  /** rial per unit; 0 = not known yet */
  price: number
  reason: string
  docRef: string
  quote: MtlQuote | null
  letters: MtlLetter[]
}
export interface RegisterInput { materials: Material[]; changes: MtlChange[]; discrepancies: MtlDiscrepancy[]; quotes: MtlQuote[]; letters: MtlLetter[]; employerItems?: EmployerItem[] }

/** the prices the employer still has to answer */
export const waitingQuotes = (quotes: MtlQuote[], discrepancies: MtlDiscrepancy[]) => { const asked = new Set(discrepancies.filter((d) => d.decision === 'quote' && d.status === 'in_review').map((d) => d.id)); return quotes.filter((q) => q.status === 'submitted' && asked.has(q.discrepancyId)) }

/** Everything that was added to, taken out of, or is being bought outside the contract MTO. Nothing is entered here: it is read from the decisions, the changes of the contract quantity, the prices and the letters. */
export function buildRegister(a: RegisterInput): RegisterRow[] {
  const mat = new Map(a.materials.map((m) => [m.id, m]))
  const lettersOf = (ref: string) => a.letters.filter((l) => l.items.some((i) => i.ref === ref))
  const announced = (ls: MtlLetter[], kind: LetterKind) => ls.some((l) => l.kind === kind && l.status === 'issued')
  const price = (m: Material) => m.unitPrice * (m.fxRate || 1)
  const out: RegisterRow[] = []
  for (const c of a.changes) {
    const m = mat.get(c.materialId)
    if (!m || c.field !== 'contract_qty' || c.status === 'rejected') continue
    const from = Number(c.oldValue) || 0, to = Number(c.newValue) || 0
    if (from === to) continue
    const ref = `c:${c.id}`, letters = lettersOf(ref)
    out.push({ ref, type: to < from ? 'deduct' : from > 0 ? 'extra' : 'new', stage: c.status === 'requested' ? 'change_wait' : announced(letters, 'notice') ? 'announced' : 'ready', settled: c.status === 'approved', byEmployer: false, material: m, from, to, qty: Math.abs(to - from), price: price(m), reason: c.reason.replace(/^(کسر کار|اضافه کار) — /, ''), docRef: c.docRef, quote: a.quotes.find((q) => q.materialId === m.id && q.status === 'approved') ?? null, letters })
  }
  const waiting = new Map(waitingQuotes(a.quotes, a.discrepancies).map((q) => [q.discrepancyId, q]))
  for (const d of a.discrepancies) {
    const m = d.materialId ? mat.get(d.materialId) : undefined
    const quote = d.decision === 'quote' && d.status === 'in_review', employer = d.decision === 'employer_supply' && d.status === 'accepted'
    if (!m || (!quote && !employer)) continue
    const all = (a.employerItems ?? []).filter((e) => e.materialId === m.id && e.discrepancyId !== d.id).reduce((s, e) => s + e.qty, 0)
    const ref = `d:${d.id}`, letters = lettersOf(ref), from = m.contractQty ?? 0, given = (a.employerItems ?? []).filter((e) => e.discrepancyId === d.id).reduce((s, e) => s + e.qty, 0), to = employer && given > 0 ? from + given : Math.round(((m.detailQty ?? 0) - all) * 1e6) / 1e6, q = waiting.get(d.id) ?? null
    if (to <= from) continue
    out.push({ ref, type: from > 0 ? 'extra' : 'new', stage: employer ? (announced(letters, 'notice') ? 'announced' : 'ready') : q ? 'quote_wait' : announced(letters, 'price_request') ? 'price_wait' : 'ask_price', settled: false, byEmployer: employer, material: m, from, to, qty: to - from, price: q?.unitPrice ?? (quote ? 0 : price(m)), reason: d.resolution, docRef: q?.letterNo ?? '', quote: q ?? a.quotes.find((x) => x.discrepancyId === d.id) ?? null, letters })
  }
  return out
}

export interface RegisterTotals { deduct: number; extra: number; new: number; net: number; original: number; /** settled rows without a price: their money is missing from the sums */ unpriced: number }
/** Money of what is already in the contract. Original = the contract MTO before any of it. */
export function registerTotals(rows: RegisterRow[], materials: Material[]): RegisterTotals {
  const t = { deduct: 0, extra: 0, new: 0 }
  let unpriced = 0
  for (const r of rows) if (r.settled) { t[r.type] += r.qty * r.price; if (!r.price) unpriced++ }
  const net = t.extra + t.new - t.deduct
  return { ...t, net, original: materials.reduce((s, m) => s + (m.contractQty ?? 0) * m.unitPrice * (m.fxRate || 1), 0) - net, unpriced }
}

/** which rows a letter of this kind may name */
export const fitsLetter = (r: RegisterRow, kind: LetterKind) => (kind === 'record' ? true : kind === 'notice' ? r.stage === 'ready' || r.stage === 'announced' : r.stage === 'ask_price' || r.stage === 'price_wait' || r.stage === 'quote_wait')
/** and which are waiting for exactly that letter */
export const waitsForLetter = (r: RegisterRow, kind: LetterKind) => r.stage === (kind === 'notice' ? 'ready' : 'ask_price') && kind !== 'record'

export const letterItem = (r: RegisterRow): LetterItem => ({
  ref: r.ref, type: r.type, byEmployer: r.byEmployer, itemUid: r.material.itemUid ?? '', code: r.material.materialCode, title: r.material.description || r.material.materialCode,
  specs: [r.material.size, r.material.rating, r.material.spec].filter(Boolean).join(' · '), unit: r.material.unit, from: r.from, to: r.to, qty: r.qty, price: r.price,
})
