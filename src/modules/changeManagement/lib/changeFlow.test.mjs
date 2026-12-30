import assert from 'node:assert/strict'
import { canDecideException, canEvaluate, canSubmit, holds } from './changeFlow.ts'
// its own roles, as before
const own = (roles, isAdmin = false) => ({ isAdmin, roles, userId: 'u' })
assert.deepEqual([canSubmit(own(['پیمانکار'])), canEvaluate(own(['پیمانکار'])), holds(own(['مدیر امور پیمان']), 'مدیر امور پیمان'), canDecideException(own(['مدیرعامل'])), canSubmit(own([]))], [true, false, true, true, false])
// by the table (usermgmt/023)
const by = (level, isAdmin = false) => ({ isAdmin, roles: level?.roles ?? [], userId: 'u', level })
const L = (roles, x) => ({ roles, e: x.includes('e'), v: x.includes('v'), r: x.includes('r'), g: x.includes('g') })
assert.equal(canSubmit(by(null)), false, 'nothing in this project'); assert.equal(canSubmit(by(null, true)), true, 'the administrator')
assert.deepEqual([canSubmit(by(L(['مشاور'], 'er'))), canEvaluate(by(L(['مشاور'], 'er'))), holds(by(L(['مشاور'], 'er')), 'مشاور'), holds(by(L(['مشاور'], 'er')), 'مدیر امور پیمان')], [true, false, true, false])
assert.equal(holds(by(L(['مدیر امور پیمان'], 'e')), 'مدیر امور پیمان'), false, 'the role without the level'); assert.equal(canDecideException(by(L(['مجری'], 'evrg'))), true, 'manage stands in')
