import assert from 'node:assert/strict'
import { linkCoverage } from './linkCoverage.ts'
import { maxWall, plain, suggestLinks } from './linkSuggest.ts'
assert.equal(plain('پرکردن کانال و گرده ماھی ۵۶'), 'پرکردن کانال و گرده ماهی 56')
assert.equal(maxWall('جوشکاری لوله به قطر 56 اینچ تا ضخامت جدار 0.750 اینچ'), .75); assert.equal(maxWall('عبور با ضخامت تا 0/500 اینچ'), .5); assert.equal(maxWall('ریسه لوله 56 اینچ'), null)
const A = (id, title, unit, baseQty) => ({ id, itemNo: id, title, unit, baseQty, active: true, approval: 'approved' })
const acts = [
  A('s56', 'ریسه لوله 56 اینچ در کنار کانال', 'متر', 50000), A('s4', 'ریسه لوله 4 اینچ در کنار کانال', 'متر', 80), A('s+', 'اضافه بها به ردیف ریسه لوله های عایق شده', 'متر', 50000),
  A('w625', 'خم زدن و جوشکاری لوله به قطر 56 اینچ تا ضخامت جدار 0.625 اینچ', 'سرجوش', 4167), A('w750', 'خم زدن و جوشکاری لوله به قطر 56 اینچ تا ضخامت جدار 0.750 اینچ', 'سرجوش', 80), A('w20', 'خم زدن و جوشکاری لوله به قطر 20 اینچ تا ضخامت جدار 0.750 اینچ', 'سرجوش', 90),
  A('low', 'تکمیل عایق کاری لوله های از پیش عایق شده باپلی اتیلن و قراردادن آن در کانال برای لوله به قطر 56 اینچ', 'متر', 50000), A('rock', 'پیچیدن نوار محافظ عایق یا بستن صفحات محافظ عایق (ROCKSHIELD)', 'متر', 30000),
  A('sand', 'سرند کردن خاک های حاصل از حفاری و ریختن آن به داخل کانال و اطراف لوله', 'متر مکعب', 120000), A('sift', 'سرند کردن خاک، شن یا ماسه، بر حسب حجم', 'متر مکعب', 900000), A('fill', 'پرکردن کانال ( خاکریز خاک سرندی ) و به شکل گرده ماھی درآوردن روی آن.', 'متر مکعب', 204000),
  A('soil', 'حفاری کانال در زمین غیر سنگی تا عمق 2 متر با هر وسیله ی مکانیکی', 'متر مکعب', 206500), A('stone', 'حفاری کانال در زمین سنگی با عمق 2 متر ، با بیل مکانیکی و چکش هیدرولیکی', 'متر مکعب', 125375), A('hand', 'حفاری کانال در زمین سنگی، در صورتی که با کمپرسور انجام شود', 'متر مکعب', 1e9),
]
const forms = { tie_in: [{ thkIn: .562 }], fj_coating: [{ result: 'acc' }, { result: 'acc' }], lowering: [{ loweredM: 100 }], rock_shield: [{ lengthM: 50 }], sand: [{ lengthM: 200 }], backfill: [{ kind: 'backfill', lengthM: 200 }, { kind: 'bund', lengthM: 80 }], welding: [{ thkIn: .562 }, { thkIn: .688 }, { thkIn: .75 }], trench: [{ soilM3: 10, rockM3: 5 }] }
const reports = Object.keys(forms).map((k) => ({ id: k, formKey: k, status: 'approved', reportDate: '2026-05-01', front: '' })), lines = Object.entries(forms).flatMap(([k, xs]) => xs.map((detail) => ({ reportId: k, status: 'approved', detail })))
const run = (maps) => { const cov = linkCoverage({ reports, lines, maps, activities: acts }); return { cov, list: suggestLinks(cov, acts, maps) } }
const M = (formKey, metricKey, activityId, groupValue = '', factor = 1) => ({ id: formKey + metricKey + groupValue, formKey, metricKey, groupValue, activityId, factor })
const first = [M('welding', 'joints', 'w625')], { cov, list } = run(first), of = (id, l = list) => l.filter((s) => `${s.formKey}|${s.metricKey}` === id).map((s) => [s.activity.id, s.groupValue, s.factor])
assert.deepEqual(cov.unlinked.map((u) => u.form.key).sort(), ['backfill', 'fj_coating', 'lowering', 'rock_shield', 'sand', 'tie_in', 'trench'])
assert.deepEqual(of('lowering|lowM'), [['low', '', 1]]); assert.deepEqual(of('rock_shield|length'), [['rock', '', 1]]); assert.deepEqual(of('tie_in|welds'), [['w625', '', 1]])
assert.deepEqual(of('sand|length'), [['sand', '', 2.4]], 'metres of line into the volume of the contract'); assert.deepEqual(of('backfill|backfill'), [['fill', '', 4.08]])
assert.deepEqual(of('trench|soil'), [['soil', '', 1]]); assert.deepEqual(of('trench|rock'), [['stone', '', 1]])
assert.equal(list.some((s) => s.formKey === 'fj_coating' || s.metricKey === 'bund'), false, 'paid inside another row: never proposed on its own')
// welds thicker than the row they are linked to are shown apart
assert.deepEqual(list.filter((s) => s.moves).map((s) => [s.groupValue, s.activity.id, s.moves.id]), [['0.688', 'w750', 'w625'], ['0.75', 'w750', 'w625']])
// everything accepted: nothing is left, and the coating is known to be paid in the lowering row
const all = [...first, ...list.map((s) => M(s.formKey, s.metricKey, s.activity.id, s.groupValue, s.factor))], done = run(all)
assert.deepEqual(done.cov.unlinked, []); assert.deepEqual(done.list, [])
assert.equal(done.cov.rows.find((r) => r.form.key === 'fj_coating' && r.metric.key === 'accepted').within, 'low')
// without the welding link: one link per thickness, each to the first row that reaches it
assert.deepEqual(run([]).list.filter((s) => s.formKey === 'welding').map((s) => [s.groupValue, s.activity.id]), [['0.562', 'w625'], ['0.688', 'w750'], ['0.75', 'w750']])
// a lowering row that does not speak of the coating pays only the lowering
const bare = acts.map((a) => (a.id === 'low' ? { ...a, title: 'قراردادن آن در کانال' } : a)), c2 = linkCoverage({ reports, lines, maps: [M('lowering', 'lowM', 'low')], activities: bare })
assert.ok(c2.unlinked.some((u) => u.form.key === 'fj_coating'))
// no length of line known: no factor is made up
assert.equal(suggestLinks(cov, acts.filter((a) => !['low', 's56', 's4', 's+'].includes(a.id)), first).some((s) => s.formKey === 'sand'), false)
// radiography linked by its films already: the accepted joints are the same work and are not offered for the same row
{ const acts2 = [...acts, A('rt', 'پرتونگاری از جوش لوله، شیر و اتصالات فولادی به قطر 56 اینچ', 'سرجوش', 4355)], rt = { reports: [{ id: 'rt', formKey: 'rt_report', status: 'approved', reportDate: '2026-05-01', front: '' }], lines: [{ reportId: 'rt', status: 'approved', detail: { result: 'acc' } }], activities: acts2 }
  const offer = (maps) => suggestLinks(linkCoverage({ ...rt, maps }), acts2, maps).filter((s) => s.formKey === 'rt_report').length
  assert.equal(offer([]), 1); assert.equal(offer([M('rt_report', 'films', 'rt')]), 0) }
console.log('suggested links: ok')
