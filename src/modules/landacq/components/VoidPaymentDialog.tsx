import { useState } from 'react'
import { Ban } from 'lucide-react'
import { Modal } from '../platform'
import { useLandStore } from '../store/useLandStore'
import type { Payment } from '../types'
import { PAYMENT_LABEL } from '../lib/finance'
import { fmtDateShort, fmtMoney } from '../lib/fa'

/**
 * Payments are never deleted: a wrong or cancelled one is voided with a written reason, kept in the ledger history and dropped from every
 * sum in this module and in Finance. Only the project manager, the executive or an admin may void (the database checks the same).
 */
export function VoidPaymentDialog({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const voidPayment = useLandStore((s) => s.voidPayment)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const ok = reason.trim().length >= 5
  return (
    <Modal title="ابطال پرداخت" onClose={() => !busy && onClose()} width="max-w-md">
      <div className="la-root flex flex-col gap-3" dir="rtl">
        <p className="m-0 text-[13px] leading-7" style={{ color: 'var(--la-ink-2)' }}>
          {PAYMENT_LABEL[payment.category]} به <b style={{ color: 'var(--la-ink)' }}>{payment.payee || '—'}</b>، مبلغ <b className="la-num" style={{ color: 'var(--la-ink)' }}>{fmtMoney(payment.amount)}</b> در {fmtDateShort(payment.paidDate)}.
          <span className="block">پرداخت حذف نمی‌شود؛ با دلیل در سابقه می‌ماند و از جمع پرداخت‌ها و بودجه کنار می‌رود.</span>
        </p>
        <label className="block">
          <span className="la-label">دلیل ابطال</span>
          <textarea className="la-input la-textarea" autoFocus placeholder="مثلاً ثبت تکراری، مبلغ اشتباه، برگشت چک …" value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2">
          <button className="la-btn" disabled={busy} onClick={onClose}>انصراف</button>
          <button className="la-btn la-btn-danger" disabled={!ok || busy} onClick={async () => { setBusy(true); const done = await voidPayment(payment.id, reason); setBusy(false); if (done) onClose() }}>
            <Ban size={14} /> {busy ? 'در حال ابطال…' : 'ابطال پرداخت'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
