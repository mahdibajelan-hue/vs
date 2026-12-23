import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { cleanFa, dirOf, keepTags, langOf, visualRuns, wrapText } from './faText.ts'
import { boundsOf, cloudPath, countOf, filterComments, labelsOf, NO_FILTER, pinAt, thin, toPdf } from './reviewCore.ts'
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
