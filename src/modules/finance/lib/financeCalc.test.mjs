import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { certificateDue, certificateOutstanding, contractorOverpaymentTotal, paymentAgingDays } from './financeCalc.ts'
import { agingReport, certStages } from './financeReports.ts'
import { buildInsights } from './financeInsights.ts'
import { DEFAULT_THRESHOLDS } from './financeControl.ts'

const fx0 = { fcAmount: 0, fcCurrency: '', exchangeRate: 0, fcRialEquivalent: 0 }
// gross 10000 − retention 1000 − advance 1000 − tax 300 − insurance 500 = 7200 payable; posted by the statements module: certified 9000
const cert = (o = {}) => ({ id: 'k', contractId: 'C1', certificateNumber: '1', certificateType: 'work', status: 'certified', certificateDate: '2026-01-01', submittedDate: '2026-01-03', certifiedDate: '2026-01-10', approvedDate: '2026-01-10', paidDate: null,
  grossAmount: 10000, retentionAmount: 1000, advanceRecoveryAmount: 1000, payableAmount: 7200, certifiedAmount: 9000, paidAmount: 0, paidFx: fx0, ...o })
const settled = (c) => certStages(c, '2026-06-01', DEFAULT_THRESHOLDS).settled

// posted by the statements module: the money due is the payable amount
assert.equal(certificateDue(cert()), 7200)
assert.equal(certificateOutstanding(cert({ paidAmount: 7000 })), 200); assert.equal(settled(cert({ paidAmount: 7000 })), false)
const full = cert({ paidAmount: 7200, paidDate: '2026-02-01' })
assert.equal(certificateOutstanding(full), 0); assert.equal(paymentAgingDays(full, '2026-06-01'), null); assert.equal(settled(full), true)
assert.equal(agingReport([full], '2026-06-01').reduce((n, b) => n + b.count, 0), 0)
assert.equal(certificateOutstanding(cert({ paidAmount: 5200, paidFx: { ...fx0, fcRialEquivalent: 2000 } })), 0)

// basic design with VAT in the adjustments: payable is above the certified work, and the VAT is still owed
const vat = cert({ payableAmount: 10000, advanceRecoveryAmount: 0 })
assert.equal(certificateDue(vat), 10000); assert.equal(certificateOutstanding({ ...vat, paidAmount: 9000 }), 1000); assert.equal(settled({ ...vat, paidAmount: 9000 }), false)

// certified by hand: a net amount, possibly lowered below the payable amount; gross typed in means the payable amount
assert.equal(certificateDue(cert({ certifiedAmount: 6000 })), 6000); assert.equal(settled(cert({ certifiedAmount: 6000, paidAmount: 6000 })), true)
assert.equal(certificateDue(cert({ certifiedAmount: 7200 })), 7200); assert.equal(certificateDue(cert({ certifiedAmount: 10000 })), 7200)
assert.equal(certificateDue(cert({ certifiedAmount: 0 })), 0); assert.equal(certificateDue(cert({ certifiedAmount: null })), 7200)

// paying the certified work instead of the payable amount is an overpayment
assert.equal(contractorOverpaymentTotal([full]), 0); assert.equal(contractorOverpaymentTotal([cert({ paidAmount: 9000 })]), 1800)
const con = { id: 'C1', masterProjectId: 'P1', contractNumber: 'C-1', title: '', contractValue: 100000, fx: fx0, status: 'active', advancePaymentPercent: 0 }
const over = (c) => buildInsights({ contracts: [con], amendments: [], certificates: [c], clearances: [], today: '2026-06-01' }).some((x) => x.key.startsWith('overpaid:'))
assert.equal(over(full), false); assert.equal(over(cert({ paidAmount: 9000 })), true)

// the database sets «paid» with the same rule
const sql = readFileSync(new URL('../../../../supabase/finance/007_payment_due.sql', import.meta.url), 'utf8')
assert.ok(sql.includes('case when p_certified is null or abs(p_certified - (p_gross - p_retention)) < 1 then p_payable else least(p_certified, p_payable) end'), 'fin_certificate_due() changed: change certificateDue() with it')
console.log('financeCalc ok')
