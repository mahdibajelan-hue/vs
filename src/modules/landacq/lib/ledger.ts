import { isReleased } from './workflow'
import type { Owner, Parcel, Payment, PaymentStatus } from '../types'

/** Names typed in two places rarely match letter for letter: ignore spaces, ZWNJ, Arabic ی/ک and diacritics. */
export const normName = (s: string): string =>
  s
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[\s‌‏‎]+/g, '')
    .trim()

/**
 * Regular land whose every owner is paid, while the payment step is still open: the money has gone, yet the land counts as closed
 * because nobody recorded the last steps. (Article 9 land is free before the payment, so it is not in question.)
 */
export const paidButClosed = (p: Parcel): boolean => p.acquisitionRoute !== 'art9' && !isReleased(p) && p.owners.length > 0 && p.owners.every((o) => o.payment === 'paid')

/**
 * One payment ledger: an owner's payment status follows the owner payments recorded for the parcel (matched by name), instead of a separate
 * hand-set flag that can disagree with the money actually paid. Owners with no matching payment keep their hand-set status (older data).
 * `ledgerSettled` is the date the last owner was paid in full — the Article 9 payment clock closes on it.
 */
export function withLedger(parcels: Parcel[], payments: Pick<Payment, 'parcelId' | 'category' | 'payee' | 'amount' | 'paidDate'>[]): Parcel[] {
  const byParcel = new Map<string, typeof payments>()
  for (const x of payments) if (x.category === 'owner' && x.parcelId) byParcel.set(x.parcelId, [...(byParcel.get(x.parcelId) ?? []), x])
  if (byParcel.size === 0) return parcels
  return parcels.map((p) => {
    const list = byParcel.get(p.id)
    if (!list) return p
    let lastDate = ''
    let allPaid = p.owners.length > 0
    const owners = p.owners.map((o): Owner => {
      const mine = list.filter((x) => normName(x.payee) === normName(o.name))
      if (mine.length === 0) {
        if (o.payment !== 'paid') allPaid = false
        return o
      }
      const paid = mine.reduce((n, x) => n + x.amount, 0)
      const target = o.finalAmount ?? o.estAmount
      const status: PaymentStatus = target != null && target > 0 ? (paid >= target ? 'paid' : 'partial') : 'paid'
      if (status !== 'paid') allPaid = false
      for (const x of mine) if (x.paidDate > lastDate) lastDate = x.paidDate
      return { ...o, payment: status, ledgerPaid: paid }
    })
    return { ...p, owners, ledgerSettled: allPaid && lastDate ? lastDate : null }
  })
}
