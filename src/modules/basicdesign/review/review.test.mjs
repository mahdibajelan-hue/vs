import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { cleanFa, dirOf, keepTags, langOf, visualRuns, wrapText } from './faText.ts'
import { boundsOf, calloutGeom, cloudPath, countOf, filterComments, labelsOf, linesFor, SHAPE, wordsBox, NO_FILTER, pinAt, thin, toPdf } from './reviewCore.ts'
import { sheetLines } from './sheet.ts'

// ── direction: by the first strong letter, or Persian when most letters are
assert.equal(dirOf('شیر PSV-101 اصلاح شود'), 'rtl')
assert.equal(dirOf('PSV-101A: ظرفیت شیر اطمینان کافی نیست'), 'rtl')
assert.equal(dirOf('Please check valve شیر on P&ID'), 'ltr')
assert.equal(dirOf('12.7'), 'rtl')
assert.equal(langOf('Check the drawing'), 'en'); assert.equal(langOf('اصلاح شود'), 'fa'); assert.equal(langOf('طبق Blocked Outlet case with full flow اصلاح شود'), 'mixed')
assert.equal(cleanFa('شير كنترل\u200f'), 'شیر کنترل')

// ── order on paper, left to right
const paper = (t, d) => visualRuns(t, d ?? dirOf(t)).map((r) => r.text).join('|')
assert.equal(paper('شیر PSV-101 باز'), ' باز|PSV-101|شیر ')
assert.equal(paper('فشار ۱۲٫۷ بار'), ' بار|۱|۲|٫|۷|فشار ', 'Persian digits one by one, so the font cannot turn them around')
assert.equal(paper('می‌شود'), 'شود|می', 'cut at the non-joiner')
assert.equal(visualRuns('(الف)', 'rtl').map((r) => r.text).join(''), ')الف(', 'brackets mirrored inside a right-to-left run')
assert.ok(visualRuns('خط 30"-GAS-1004 تا 36"', 'rtl').some((r) => r.text === '30"-GAS-1004'), 'a tag beginning with a size stays whole')
assert.equal(keepTags('بند 5.6'), 'بند 5.6')
assert.deepEqual(wrapText('aa bb cc', 5, (s) => s.length), ['aa bb', 'cc'])
assert.deepEqual(wrapText('abcdefg', 3, (s) => s.length), ['abc', 'def', 'g'])

// the embedded font draws Persian letters joined: the shaped word is narrower than its letters apart, and no glyph is missing
const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit)
const raw = readFileSync(new URL('../../../../node_modules/vazirmatn/fonts/ttf/Vazirmatn-Regular.ttf', import.meta.url)), font = await pdf.embedFont(raw)
const shaped = font.widthOfTextAtSize('محاسبه', 10), apart = [...'محاسبه'].reduce((s, c) => s + font.widthOfTextAtSize(c, 10), 0)
assert.ok(shaped < apart * 0.9)
const face = fontkit.create(raw); assert.ok([...'پچژگکیآئؤۀ۰۹،؛؟«»٪٫٬×°±²³≤≥'].every((c) => face.hasGlyphForCodePoint(c.codePointAt(0))), 'glyphs of engineering texts')

// ── places
assert.deepEqual(toPdf([0, 0], { x: 0, y: 0, w: 100, h: 200 }, 0), [0, 200])
assert.deepEqual(toPdf([0, 0], { x: 0, y: 0, w: 100, h: 200 }, 90), [0, 0])
assert.deepEqual(toPdf([1, 0], { x: 0, y: 0, w: 100, h: 200 }, 90), [0, 200])
assert.deepEqual(toPdf([0, 0], { x: 10, y: 5, w: 100, h: 200 }, 180), [110, 5])
assert.deepEqual(toPdf([0, 0], { x: 0, y: 0, w: 100, h: 200 }, 270), [100, 200])
assert.deepEqual(pinAt('box', [[0.4, 0.5], [0.2, 0.1]]), [0.4, 0.1])
assert.deepEqual(pinAt('arrow', [[0.4, 0.5], [0.2, 0.1]]), [0.4, 0.5])
assert.ok(cloudPath({ x: 0, y: 0, w: 60, h: 30 }).startsWith('M0.00 0.00A') && boundsOf([[0, 1], [2, 3]]).h === 2)
assert.ok(thin(Array.from({ length: 5000 }, (_, i) => [i / 5000, 0])).length <= 400)

// ── the list
const c = (o) => ({ id: 'x', cycleId: 'c1', docId: 'd', parentId: null, side: 'employer', body: '', filePath: null, fileName: null, author: 'u1', authorName: 'ک', createdAt: '2026-01-01', no: null, status: 'open', sentAt: '2026-01-02', page: 1, shape: 'point', geom: [[0, 0]], quote: '', topic: '', discipline: 'Process', kind: 'error', mandatory: true, priority: 'normal', lang: 'fa', stdRef: '', ownerName: '', dueOn: null, mergedInto: null, conflictsWith: null, answerAct: null, answeredAt: null, closedAt: null, closedByName: '', waiveReason: '', ...o })
const roots = [c({ id: 'a', no: 2, dueOn: '2026-01-05', body: 'كلاس فشار' }), c({ id: 'b', no: 1, status: 'closed', mandatory: false }), c({ id: 'd1', status: 'draft', sentAt: null, conflictsWith: 'd2', createdAt: '2026-02-01' }), c({ id: 'd2', status: 'draft', sentAt: null, createdAt: '2026-02-02' }), c({ id: 'm', status: 'merged', sentAt: null, createdAt: '2026-02-03' })]
assert.deepEqual([...labelsOf(roots).values()].sort(), ['1', '2', 'P1', 'P2', 'P3'])
const n = countOf(roots, '2026-02-01')
assert.deepEqual([n.total, n.live, n.done, n.draft, n.mandatoryOpen, n.late, n.conflicts], [4, 1, 1, 2, 3, 1, 1])
assert.equal(filterComments(roots, new Map(), NO_FILTER).length, 4, 'merged ones are aside')
assert.deepEqual(filterComments(roots, new Map(), { ...NO_FILTER, q: 'کلاس' }).map((x) => x.id), ['a'], 'Arabic and Persian letters are the same in search')
const reply = c({ id: 'r', parentId: 'a', side: 'designer', status: 'reply', body: 'Corrected in table 2', answerAct: 'fixed' }), hidden = c({ id: 'r2', parentId: 'a', side: 'employer', status: 'reply', body: 'internal', sentAt: null })
const L = sheetLines(roots.slice(0, 2), new Map([['a', [reply, hidden]]]), { docNo: 'D-1', title: 'T', discipline: 'Process', cycles: [{ id: 'c1', rev: 'A' }] }, 'both', (x) => x, (x) => x)
assert.deepEqual(L.map((x) => x.no), ['1', '2'])
assert.equal(L[1].answer, 'اصلاح انجام شد / Corrected — Corrected in table 2')
assert.equal(L[1].result, '', 'an internal remark never reaches the sheet')
assert.equal(L[0].result, 'پذیرفته شد / Accepted')

// ── the letter
import { docxPara, docxRuns, hideFont, letterXml, suggestBody, suggestSubject } from './letterCore.ts'
const F = { docNo: 'KS42-001', title: 'مشخصات فنی', rev: 'A', tr: 'TR-7', trDate: '۱۴۰۵/۰۸/۱۲', trDateEn: '2026-11-03', result: 'commented', total: 7, mandatory: 6, replyBy: '۱۴۰۵/۱۰/۲۰', replyByEn: '2027-01-10' }
const fa = suggestBody('fa', F), en = suggestBody('en', F)
assert.ok(fa.includes('۷ مورد (۶ مورد الزامی و ۱ مورد توصیه‌ای)') && fa.includes('حداکثر تا تاریخ ۱۴۰۵/۱۰/۲۰') && fa.includes('«کامنت‌دار»'))
assert.ok(en.includes('7 in total (6 mandatory and 1 advisory)') && en.includes('no later than 2027-01-10'))
assert.equal(suggestBody('both', F), `${fa}\n\n${en}`)
assert.ok(suggestBody('fa', { ...F, result: 'approved', total: 0 }).includes('AFD') && !suggestBody('fa', { ...F, total: 0 }).includes('۰ مورد'))
assert.ok(suggestSubject('fa', F).includes('KS42-001 ویرایش A'))
// Word: Persian runs are right-to-left, English ones are not; an English paragraph says so itself
const runs = docxRuns('مدرک KS42-BD-001 بررسی شد', true).split('</w:r>').filter(Boolean)
assert.equal(runs.length, 3); assert.ok(runs[0].includes('<w:rtl/>') && !runs[1].includes('<w:rtl/>') && runs[1].includes('>KS42-BD-001<'))
assert.ok(docxPara('Dear Sir', false).includes('<w:bidi w:val="0"/>'))
assert.ok(letterXml({ rtl: true, company: 'c', meta: [], recipient: 'الف & ب <x>', subject: 's', body: [], facts: [['a', 'b']], attachTitle: '', attachments: [], signer: '', signerTitle: '', foot: '' }).includes('&lt;'))
const g = '{6F1D2C3A-8B4E-4F57-9A60-1C2D3E4F5A6B}', secret = hideFont(raw, g)
assert.notDeepEqual([...secret.slice(0, 32)], [...raw.subarray(0, 32)]); assert.deepEqual([...hideFont(secret, g).slice(0, 64)], [...raw.subarray(0, 64)])

// ── the assistant's own rules
import { answerGaps, likeness, similarPairs, tagsOf, vagueWhy } from './assist.ts'
const p = (id, body, geom, o = {}) => c({ id, body, geom, shape: 'box', status: 'draft', ...o })
const s1 = p('1', 'بین PSV-101A و PSV-101B شیر قطع قفل‌دار نشان داده نشده است', [[0.4, 0.1], [0.6, 0.2]]), s2 = p('2', 'Interlocked isolation valves are missing between PSV-101A and PSV-101B.', [[0.45, 0.1], [0.55, 0.18]]), s3 = p('3', 'ضخامت لوله در صفحهٔ محاسبات بازبینی شود', [[0.1, 0.8], [0.2, 0.9]])
assert.deepEqual([...tagsOf('PSV-101A طبق API 520 روی 30"-GAS-1004')].sort(), ['API520', 'GAS-1004', 'PSV-101A'])
assert.ok(likeness(s1, s2) > 0.5 && likeness(s1, s3) < 0.3, 'the same thing in two languages is recognised by its tags and place')
assert.deepEqual(similarPairs([s1, s2, s3]).map((x) => x.a.id + x.b.id), ['12'])
assert.ok(vagueWhy('اصلاح شود', true) && vagueWhy('این بخش مناسب نیست', true)); assert.equal(vagueWhy('شیر PSV-101 با اوریفیس R جایگزین و محاسبه به‌روز شود', false), null)
const ans = (act, body, o = {}) => [c({ id: 'z', parentId: 'q', side: 'designer', status: 'reply', answerAct: act, body, ...o })]
assert.equal(answerGaps(c({ kind: 'calc' }), ans('fixed', 'انجام شد')).length, 1); assert.equal(answerGaps(c({}), ans('next_rev', 'در Rev C')).length, 1)
assert.equal(answerGaps(c({ body: 'تگ V-101 و V-102 اصلاح شود' }), ans('fixed', 'تگ V-101 اصلاح شد')).length, 1); assert.deepEqual(answerGaps(c({ body: 'تگ V-101 اصلاح شود' }), ans('fixed', 'تگ V-101 در صفحهٔ دو اصلاح شد')), [])

// ── pictures
import { diffInk, explained, wordDiff } from './diff.ts'
const W = 400, H = 300, blank = () => new Uint8Array(W * H), rect = (a, x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) a[j * W + i] = 1; return a }
const base = () => { const a = blank(); for (let k = 0; k < 9; k++) rect(a, 20 + k * 40, 20 + (k % 3) * 60, 25, 4); return a }
assert.equal(diffInk(base(), base(), W, H).areas.length, 0)
const nudge = blank(); for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) nudge[y * W + x] = base()[y * W + x - 1]
assert.equal(diffInk(base(), nudge, W, H).areas.length, 0, 'a line moved by a pixel is no change')
const changed = diffInk(base(), rect(base(), 300, 230, 30, 20), W, H)
assert.equal(changed.areas.length, 1); assert.ok(changed.areas[0].come > 400 && changed.areas[0].gone === 0 && changed.areas[0].box.x > 0.6 && changed.areas[0].box.y > 0.6)
const far = blank(); for (let y = 8; y < H; y++) for (let x = 8; x < W; x++) far[y * W + x] = base()[(y - 8) * W + x - 8]
assert.equal(diffInk(base(), far, W, H).areas.length, 0, 'a page plotted with another margin is brought back first')
assert.deepEqual(wordDiff('PSV-101 4" x 6" flow 412,000', 'PSV-101 6" x 8" flow 436,000'), { gone: ['4"', '412,000'], come: ['8"', '436,000'] })
assert.ok(explained({ x: 0.4, y: 0.1, w: 0.1, h: 0.1 }, [{ x: 0.5, y: 0.2, w: 0, h: 0 }]) && !explained({ x: 0.1, y: 0.1, w: 0.1, h: 0.1 }, [{ x: 0.5, y: 0.2, w: 0.1, h: 0.1 }]))

// ── library and figures
import { listOfType, rankBank, typeOf } from './library.ts'
import { reviewStats } from './reviewStats.ts'
assert.deepEqual([['KS42-BD-PR-PID-002', 'نمودار'], ['KS42-BD-EL-SLD-001', 'نمودار تک‌خطی برق'], ['X-CAL-1', 'محاسبات هیدرولیک خط'], ['X-CAL-1', 'محاسبات ضخامت'], ['X-DWG-4', 'پلان و پروفیل کیلومتر ۸۰'], ['X-1', 'گزارش']].map((x) => typeOf(...x)), ['PID', 'SLD', 'HYD', 'CALC', 'ALIGN', 'GEN'])
const bk = (id, o) => ({ id, projectId: null, discipline: '', docType: '', kind: 'other', topic: '', bodyFa: id, bodyEn: '', stdRef: '', mandatory: true, active: true, uses: 0, ...o })
assert.deepEqual(rankBank([bk('a', { uses: 9 }), bk('b', { docType: 'PID', discipline: 'Process' }), bk('x', { discipline: 'Civil' }), bk('off', { active: false })], '', { discipline: 'Process', docType: 'PID' }, (t) => t).map((x) => x.id), ['b', 'a'])
assert.equal(listOfType([{ projectId: null, docType: 'PID', items: [] }, { projectId: 'p', docType: 'PID', items: [1] }], 'PID').projectId, 'p')
const dd = { id: 'd', projectId: 'p', docNo: 'X-PID-1', title: '', discipline: 'Process', cycles: [{ id: 'c1', seq: 1, rev: 'A', result: 'commented' }] }
const sc = (o) => ({ ...c({}), projectId: 'p', sentAt: '2026-01-02T00:00:00Z', ...o }), N = { project: () => 'P', consultant: () => 'T', discipline: (_, k) => k.discipline }
const st = reviewStats([dd], [sc({ id: 'a', status: 'closed', answeredAt: '2026-01-06T00:00:00Z', closedAt: '2026-01-10T00:00:00Z', topic: 'تگ' }), sc({ id: 'b', status: 'open', dueOn: '2026-01-20', priority: 'critical', topic: 'تگ' }), sc({ id: 'n', status: 'draft', sentAt: null })], '2026-02-01', 'type', N)
assert.deepEqual([st.total.total, st.total.done, st.total.late, st.total.replyDays, st.total.closeDays, st.rows[0].key, st.docs[0].ready, st.repeated[0].n], [2, 1, 1, 4, 8, 'PID', 'blocked', 2])

// ── what the AI service may hand back
import { cleanCheck, cleanPolish, cleanSimilar, redact } from '../../../../supabase/functions/bd-ai/clean.ts'
assert.equal(cleanPolish({ fa: 'x', kind: 'nonsense', standard: 'API 521' }, 'طبق API 520', []).kind, null)
assert.equal(cleanPolish({ standard: 'API 521' }, 'طبق API 520', []).standard, '', 'a standard nobody named is dropped')
assert.equal(cleanPolish({ standard: 'API 520' }, 'طبق api 520 بخش ۵', []).standard, 'API 520')
assert.equal(cleanCheck({ verdict: 'maybe', reasons: 'x' }).verdict, 'needs_review')
assert.deepEqual(cleanSimilar({ groups: [{ ids: ['a', 'b', 'zz'], kind: 'same' }, { ids: ['a', 'zz'] }] }, ['a', 'b']).groups.map((g) => g.ids), [['a', 'b']])
assert.equal(redact('a@b.com 09121234567', 100), '[email] [phone]')

// ── the later markings: every kind draws something on screen and paper, one line per line of text, boxes inside the page
for (const k of ['underline', 'strike', 'squiggle', 'caret', 'check', 'cross', 'line', 'ellipse', 'text', 'callout']) {
  const g = k === 'callout' ? calloutGeom([0.1, 0.1], [0.98, 0.99]) : [[0.1, 0.1], [0.3, 0.12]]
  assert.ok(SHAPE[k].fa && SHAPE[k].en, k)
  assert.ok(linesFor(k, g.map(([x, y]) => [x * 600, y * 800]), 600).flat().length >= 2, k)
}
assert.equal(linesFor('underline', [[0, 0], [100, 10], [0, 20], [80, 30]], 600).length, 2)
{ const b = wordsBox('callout', calloutGeom([0.1, 0.1], [0.98, 0.99])); assert.ok(b.x + b.w <= 1 && b.y + b.h <= 1) }
