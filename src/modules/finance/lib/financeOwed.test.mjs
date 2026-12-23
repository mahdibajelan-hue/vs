import assert from 'node:assert/strict'
import { certificateOutstanding, certificateOwed } from './financeCalc.ts'
const c = (o = {}) => ({ grossAmount: 1000, retentionAmount: 100, certifiedAmount: 900, payableAmount: 750, paidAmount: 0, grossFx: { fcRialEquivalent: 0 }, paidFx: { fcRialEquivalent: 0 }, ...o })
assert.equal(certificateOwed(c()), 750) // the whole work accepted: advance recovery, tax and insurance come off
assert.equal(certificateOutstanding(c({ paidAmount: 750 })), 0)
assert.equal(certificateOutstanding(c({ paidAmount: 300 })), 450)
assert.equal(certificateOwed(c({ payableAmount: 990 })), 990) // VAT on top of the accepted work
assert.equal(certificateOwed(c({ certifiedAmount: 500 })), 500) // less was certified
assert.equal(certificateOwed(c({ certifiedAmount: 750 })), 750) // certified entered as the net amount
assert.equal(certificateOwed(c({ certifiedAmount: null })), 750)
assert.equal(certificateOwed(c({ certifiedAmount: 0 })), 0) // not certified yet
assert.equal(certificateOwed(c({ grossFx: { fcRialEquivalent: 5000 }, certifiedAmount: 5900 })), 5900) // currency part: payable is rial only
console.log('finance owed: ok')
