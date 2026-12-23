import assert from 'node:assert/strict'
import { T, W, WT, detailWords, setStream, streamDocs, streamPatch, streamSettings } from './words.ts'
import { MODULE_GUIDES } from '../../guides/moduleGuides.ts'

const t = 'پاسخ مشاور به کارفرما', table = WT({ a: 'نزد کارفرما', b: ['AFD', 1], c: { d: 'مشاور طراح' } })
assert.equal(W(t), t); assert.equal(T('ex_bd_lists'), 'ex_bd_lists'); assert.equal(table.a, 'نزد کارفرما')
setStream('detail')
assert.equal(W(t), 'پاسخ پیمانکار به مشاور نظارت')
assert.equal(table.a, 'نزد مشاور نظارت'); assert.deepEqual([...table.b], ['AFC', 1]); assert.equal(table.c.d, 'پیمانکار'); assert.equal(table.c, table.c)
assert.deepEqual(Object.values(table).slice(0, 1), ['نزد مشاور نظارت'])
// what people have written is never changed, only the text around it
assert.equal(W`نظر ${'کارفرما و مشاور'} برای کارفرما`, 'نظر کارفرما و مشاور برای مشاور نظارت')
assert.equal(detailWords('نزد کارفرماست'), 'نزد مشاور نظارت است')
assert.equal(detailWords('رئیس مهندسی'), 'مدیر مشاور نظارت')
assert.deepEqual([T('ex_bd_lists'), T('bd-basket'), T('ex_can_view')], ['ex_dd_lists', 'dd-basket', 'ex_can_view'])
// the settings of the two registers stay apart; earlier limits of detailed design are kept
const s = { bdMode: 'comments', bdReviewDays: 7, ddMode: 'status', engConsultantDays: 20, engCommentDays: 12, ddReplyDays: 9 }
assert.deepEqual([streamSettings(s).bdMode, streamSettings(s).bdReviewDays, streamSettings(s).bdReplyDays], ['status', 20, 9])
assert.deepEqual(streamPatch({ bdMode: 'comments', bdOpDays: 3 }), { ddMode: 'comments', ddOpDays: 3 })
assert.equal(streamDocs({ basicDocs: 1, engDocs: 2 }), 2)
setStream('basic')
assert.equal(streamSettings(s), s); assert.equal(table.a, 'نزد کارفرما'); assert.equal(streamDocs({ basicDocs: 1, engDocs: 2 }), 1)

// the guide of detailed design names its own parties; the statements are not promised there
const g = MODULE_GUIDES.engineering.sections, shared = g.filter((x) => !['نظر کارفرما', 'روش محاسبه', 'روش کار', 'بخش‌ها', 'نکته'].includes(x.title))
assert.ok(shared.length >= 6)
for (const x of shared) assert.doesNotMatch([x.title, x.text ?? '', ...(x.items ?? [])].join(' '), /کارفرما|مشاور طراح|طراحی پایه|AFD|صورت‌وضعیت/)
console.log('two registers, one circulation: ok')
