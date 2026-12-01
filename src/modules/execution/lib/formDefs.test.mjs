import assert from 'node:assert/strict'
import { BASE_FORMS, DAILY_FORMS, FORMS, FORM_BY_KEY, addedFields, applyFormDefs, editedForm } from './formCatalog.ts'

const sand = BASE_FORMS.find((f) => f.key === 'sand')
// labels, help and choices edited; a field hidden; a column added — the shipped form itself is never changed
const e = editedForm(sand, { title: 'خاک سرندی (ویژه)', columns: { remark: { label: 'توضیح' }, kmTo: { hidden: true }, result: { options: [{ value: 'acc', label: 'قبول' }] } }, addColumns: [{ key: 'c_depth', label: 'عمق (cm)', kind: 'num' }] })
assert.equal(e.title, 'خاک سرندی (ویژه)')
assert.equal(e.columns.find((x) => x.key === 'remark').label, 'توضیح')
assert.equal(e.columns.some((x) => x.key === 'kmTo'), false)
assert.equal(e.columns.find((x) => x.key === 'result').options[0].label, 'قبول')
assert.equal(e.columns.at(-1).key, 'c_depth')
assert.equal(sand.columns.find((x) => x.key === 'remark').label, 'Remark')
// a field the program needs (the weld number) cannot be hidden nor made optional
const w = editedForm(BASE_FORMS.find((f) => f.key === 'welding'), { columns: { weldNo: { hidden: true, req: false } } })
assert.equal(w.columns.find((x) => x.key === 'weldNo').req, true)

// put in force: every list is rebuilt in place, the project's own form is added, and back to the shipped forms
const n0 = FORMS.length
applyFormDefs({ edits: { sand: { title: 'X' } }, custom: [{ key: 'hydro', title: 'تست هیدرو', en: 'Hydro test', group: 'ground', kind: 'daily', sheet: '', header: [], columns: [{ key: 'sec', label: 'سکشن', kind: 'text' }], metrics: [], signers: [] }] })
assert.equal(FORM_BY_KEY.sand.title, 'X'); assert.equal(FORMS.length, n0 + 1); assert.ok(DAILY_FORMS.some((f) => f.key === 'hydro'))
assert.deepEqual(FORM_BY_KEY.hydro.signers, ['contractor', 'supervision'])
assert.deepEqual(addedFields(editedForm(sand, { addHeader: [{ key: 'h1', label: 'H', kind: 'text' }] })).map((x) => x.key), ['h1'])
applyFormDefs(undefined)
assert.equal(FORM_BY_KEY.sand.title, sand.title); assert.equal(FORMS.length, n0); assert.equal(FORM_BY_KEY.hydro, undefined)
console.log('formDefs: ok')
