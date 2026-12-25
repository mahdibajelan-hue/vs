import assert from 'node:assert/strict'
import { answered, contacts, inFolder, isShown, missing, recipientLines, isStepLetter, sampleNo, search, signersOf, sourceFa, thread, toLayout, waitsReply, unreadOf, foldersOf, dayHead, styleLook, isDrawn, dressed, slogansOn, toLook, DEFAULT_LAYOUT } from './model.ts'

const L = (o) => ({ id: 'a', projectId: 'p', dir: 'out', status: 'issued', no: '1405/خ/0001', toHonor: '', toName: '', toTitle: '', toOrg: '', fromName: '', fromTitle: '', fromOrg: '', subject: '', theirNo: '', coverNo: '', replyBy: null, replyTo: null, follows: null, sourceModule: null, createdAt: '2026-01-01', issuedAt: null, ...o })

// the recipient: with a name three lines, without one the courtesy reads on into the position
assert.deepEqual(recipientLines({ toHonor: 'جناب آقای مهندس', toName: 'الف', toTitle: 'مدیر', toOrg: 'شرکت' }), ['جناب آقای مهندس الف', 'مدیر', 'شرکت'])
assert.deepEqual(recipientLines({ toHonor: 'مدیریت محترم', toName: '', toTitle: 'تدارکات', toOrg: 'شرکت' }), ['مدیریت محترم تدارکات', 'شرکت'])
assert.deepEqual(recipientLines({ toHonor: 'شرکت محترم', toName: ' ', toTitle: '', toOrg: 'نمونه' }), ['شرکت محترم نمونه'])

// an answer closes the waiting only when it is registered
const out = L({ replyBy: '2026-01-05' })
assert.equal(waitsReply(out, answered([out, L({ id: 'b', dir: 'in', status: 'draft', replyTo: 'a' })])), true)
assert.equal(waitsReply(out, answered([out, L({ id: 'b', dir: 'in', status: 'registered', replyTo: 'a' })])), false)

const none = { mine: new Set(['z']), unread: new Set(['n']), done: new Set() }
assert.equal(inFolder(L({ status: 'to_sign' }), 'all', none), false); assert.equal(inFolder(L({ status: 'to_sign' }), 'draft', none), true)
assert.equal(inFolder(L({ status: 'void' }), 'out', none), true); assert.equal(inFolder(L({ id: 'z', status: 'to_sign' }), 'mine', none), true)
// a number another module holds for a letter it has not issued is not a letter yet
assert.equal(isShown(L({ sourceModule: 'mtl_letter', status: 'draft' })), false); assert.equal(isShown(L({ sourceModule: 'mtl_letter' })), true)

assert.equal(search([L({}), L({ id: 'b', no: '1405/خ/0022', subject: 'خريد  شیر' })], '۰۰۲۲ خرید').length, 1)

// the thread is found from any of its letters, and a circle does not hang it
const t = [L({ id: '1', issuedAt: '1' }), L({ id: '2', issuedAt: '2', replyTo: '1' }), L({ id: '3', issuedAt: '3', follows: '2' }), L({ id: '4', issuedAt: '4' })]
for (const id of ['1', '2', '3']) assert.deepEqual(thread(t, id).map((l) => l.id), ['1', '2', '3'])
assert.equal(thread([L({ id: '1', replyTo: '2' }), L({ id: '2', replyTo: '1' })], '1').length, 2)

assert.equal(contacts([L({ toOrg: 'x' }), L({ id: 'b', toOrg: 'x' }), L({ id: 'c', dir: 'in', toOrg: 'y' })]).length, 1)
assert.equal(signersOf([{ canSign: true, projectId: null }, { canSign: true, projectId: 'q' }, { canSign: false, projectId: 'p' }], 'p').length, 1)
assert.equal(sampleNo({ pattern: '{year}/{dir}/{seq}', digits: 4, outMark: 'خ', inMark: 'و' }, 'in'), '1405/و/0123')
assert.deepEqual(missing({ dir: 'out', toName: '', toTitle: '', toOrg: 'x', subject: 's', body: ' ', signerId: null }), ['متن', 'امضاکننده'])

// a damaged look falls back; nothing but a colour or an image gets into the paper's css and src
const d = toLayout({ accent: 'red;}</style>', logo: 'https://x/y.png', fontSize: 99, style: 'zzz' })
assert.equal(d.accent, '#262a60'); assert.equal(d.logo, ''); assert.deepEqual([d.fontSize, d.toSize], [18, 18]); assert.equal(d.style, 'modern'); assert.equal(toLayout(null).qr, true)
// where a letter came from, and which of them get their paper after the step
assert.equal(sourceFa(null), ''); assert.equal(sourceFa('mtl_letter'), 'کنترل متریال'); assert.match(sourceFa('dd_pack'), /^طراحی تفصیلی، نظرخواهی/); assert.match(sourceFa('bd_letter'), /^طراحی پایه، بررسی/)
assert.deepEqual(['bd_pack', 'dd_remind', 'bd_release', 'bd_letter', 'mtl_letter', null].map(isStepLetter), [true, true, true, false, false, false])
// the company's drawn letterheads: their own colour and text size, back again with the plain ones; a second drawn one keeps what was set
const iran = { ...DEFAULT_LAYOUT, ...styleLook('iran', DEFAULT_LAYOUT) }
assert.equal(toLayout(iran).style, 'iran'); assert.equal(toLayout({ style: 'toString' }).style, 'modern'); assert.deepEqual([iran.fontSize, iran.address, isDrawn('classic')], [12, '', false])
assert.equal({ ...iran, fontSize: 10, ...styleLook('industrial', { ...iran, fontSize: 10 }) }.fontSize, 10)
assert.deepEqual({ ...iran, ...styleLook('modern', iran) }, DEFAULT_LAYOUT); assert.deepEqual(styleLook('classic', DEFAULT_LAYOUT), { style: 'classic' })
// unread: issued or registered, by somebody else, not opened; a server that keeps no reads has none
const mail = [L({ id: '1', createdBy: 'x', issuedAt: '2026-01-02' }), L({ id: '2', createdBy: 'me' }), L({ id: '3', createdBy: 'x', signerId: 'me' }), L({ id: '4', createdBy: 'x', status: 'draft' }), L({ id: '5', createdBy: 'x', dir: 'in', status: 'registered', projectId: 'q', sourceModule: 'bd_transmittal', issuedAt: '2026-01-03' })]
assert.deepEqual([...unreadOf(mail, new Set(), 'me')], ['1', '5']); assert.deepEqual([...unreadOf(mail, new Set(['1']), 'me')], ['5']); assert.equal(unreadOf(mail, null, 'me').size, 0)
assert.equal(inFolder(mail[4], 'transmittal', none), true); assert.equal(inFolder(mail[4], 'in', none), false); assert.equal(inFolder(L({ id: 'n' }), 'unread', none), true)
// the folders: what is new comes first, the empty ones last, and a project that is not in the list still has its letters
const fs = foldersOf(mail, ['e', 'p'], { mine: new Set(['2']), unread: new Set(['5']), done: new Set() })
assert.deepEqual(fs.map((f) => [f.id, f.total, f.unread, f.mine]), [['q', 1, 1, 0], ['p', 4, 0, 1], ['e', 0, 0, 0]])
assert.deepEqual(['2026-01-10', '2026-01-09', '2026-01-04', '2025-12-15', '2025-01-01'].map((d) => dayHead(d, '2026-01-10')), ['امروز', 'دیروز', 'هفت روز گذشته', 'سی روز گذشته', 'قدیمی‌تر'])
console.log('correspondence model ok')

// one letter's own look over its template, and the slogan of the day: the shorter occasion first
assert.deepEqual(toLook({ fontSize: 12.5, lead: 9, top: '', x: 1 }), { fontSize: 12.5, lead: 2.8, top: '' }); assert.deepEqual(toLook(null), {})
assert.deepEqual((({ fontSize, lead, basmala }) => [fontSize, lead, basmala])(dressed(DEFAULT_LAYOUT, { fontSize: 9, top: '' })), [9, 2, '']); assert.equal(dressed(DEFAULT_LAYOUT, undefined).basmala, 'باسمه تعالی')
assert.deepEqual(slogansOn([{ id: 'y', text: 'سال', from: '2026-03-21', to: '2027-03-20' }, { id: 'w', text: 'هفته', from: '2026-12-20', to: '2026-12-26' }, { id: 'z', text: 'بعد', from: '2027-01-01', to: '2027-01-02' }], '2026-12-26').map((x) => x.id), ['w', 'y'])
// each part of a letter has a size of its own; an older template, which knows only the size of the text, gets titles one point larger
const sizes = (k) => [k.fontSize, k.toSize, k.subjectSize, k.projectSize]
assert.deepEqual(sizes(toLayout({ fontSize: 10 })), [10, 11, 11, 11]); assert.deepEqual(sizes(toLayout({ fontSize: 10, subjectSize: 14 })), [10, 11, 14, 11]); assert.deepEqual(sizes(dressed(DEFAULT_LAYOUT, toLook({ fontSize: 10, subjectSize: 15 }))), [10, 12, 15, 12])
// an older letter as the start of a new one: no date, code or figure of it stays, a list keeps its marks
import { blanks } from './phrases.ts'
assert.equal(blanks('۱. تا تاریخ 1405/10/7 تعداد ۱۲ اکیپ\n2) نامهٔ DEMO-42-BD-TR-0011 و ۱۴۰۵/خ/۰۰۲۲، 1,200 تومان'), '۱. تا تاریخ [تاریخ] تعداد [عدد] اکیپ\n2) نامهٔ [شماره] و [عدد]/خ/[عدد]، [عدد] تومان')
// copies: the rows make the printed words; a letter from before the rows, or one whose words were changed elsewhere, is read line by line
import { ccRows, ccText, toCcRows } from './model.ts'
const rows = toCcRows([{ user: 'u', honor: 'جناب آقای مهندس', name: 'الف', title: 'مدیر نظارت', note: 'جهت اطلاع' }, { name: 'دبیرخانه', user: 5 }, null])
assert.equal(ccText(rows), 'جناب آقای مهندس الف، مدیر نظارت، جهت اطلاع\nدبیرخانه'); assert.equal(rows[1].user, null)
assert.equal(ccRows({ cc: ccText(rows), ccList: rows }), rows); assert.deepEqual(ccRows({ cc: '- واحد مالی، جهت اطلاع\n\n', ccList: rows }).map((r) => r.name), ['واحد مالی، جهت اطلاع'])
// a copy without his name on the paper stays in the rows, and the rows still belong to the printed words; a name written by hand is always printed
const quiet = [{ ...rows[0], shown: false }, { ...rows[1], shown: false }]
assert.equal(ccText(quiet), 'دبیرخانه'); assert.equal(ccRows({ cc: 'دبیرخانه', ccList: quiet }), quiet); const only = [quiet[0]]; assert.equal(ccRows({ cc: '', ccList: only }), only)
// an earlier letter by the end of its number, by words, the newest first
import { offers } from './model.ts'
const many = Array.from({ length: 40 }, (_, i) => L({ id: `${i}`, no: `1405/خ/${String(i).padStart(4, '0')}`, subject: i % 2 ? 'ارسال نقشه' : 'صورت‌وضعیت', letterDate: `2026-01-${String(1 + (i % 28)).padStart(2, '0')}` }))
assert.equal(offers(many, '۱۲')[0].id, '12'); assert.equal(offers(many, '1405/خ/0003')[0].id, '3'); assert.equal(offers(many, '').length, 12); assert.equal(offers(many, '')[0].letterDate, '2026-01-28'); assert.ok(offers(many, 'نقشه').every((l) => l.subject === 'ارسال نقشه')); assert.equal(offers(many, 'کولر').length, 0)
