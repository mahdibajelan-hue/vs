import { readFileSync, statSync } from 'node:fs'
import { flow } from '../../../../../supabase/functions/office-voice/flow.ts'
import assert from 'node:assert/strict'
import { belongs, introduced, twins } from './voices.ts'
import { fbank } from './fbank.ts'
import { group, speechOf } from './diarize.ts'
import { piecesOf, name } from './keep.ts'
import { cutMp3, open } from '../../../../../supabase/functions/office-voice/cut.ts'
import { approverOf, ask, byName, byRules, whenOf, dayOf, jalali, join, kindOf, missed, named, pieces, settle } from '../../../../../supabase/functions/office-voice/mind.ts'

// ── voices
const v = (...x) => { const a = new Array(16).fill(0.01); x.forEach((n, i) => { a[i] = n }); return a }, A = v(1), B = v(0, 1), C = v(0, 0, 1), V = (part, voice, vector, seconds, speaker = null) => ({ part, voice, vector, seconds, speaker })
const known = [{ id: 'a', voices: [V('p', 0, A, 20)] }, { id: 'b', voices: [V('p', 1, B, 20)] }]
assert.deepEqual(belongs(known, [{ vector: B, seconds: 9 }, { vector: C, seconds: 9 }, { vector: v(0.9, 0.2), seconds: 1 }]), ['b', null, 'a'])
assert.deepEqual(belongs([], [{ vector: A, seconds: 1 }]), [null])
assert.deepEqual(belongs(known, [{ vector: A, seconds: 9 }, { vector: v(0.55, 0, 0, 0.8), seconds: 9 }]), ['a', null], 'two voices of one piece are not lightly one person')
assert.equal(twins([{ id: 'x', voices: [V('1', 0, A, 9)] }, { id: 'y', voices: [V('2', 0, v(0.9, 0.3), 9)] }])[0][0], 'x')
assert.deepEqual(group([A, B, A, C, B], 0.5), [0, 1, 0, 2, 1])
const chance = new Float32Array(100); chance.fill(0.9, 10, 40); chance.fill(0.9, 45, 60); chance.fill(0.9, 80, 84); assert.equal(speechOf(chance, 51200).length, 1)
// a tone of 1 kHz lies in the band of 1 kHz
const tone = Float32Array.from({ length: 1600 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 1000 * i) / 16000)), f = fbank(tone); assert.equal(f.length, 8 * 80); const row = [...f.slice(160, 240)], top = row.indexOf(Math.max(...row)); assert.ok(top > 24 && top < 31, String(top))

// ── slices back to pieces, and the MP3 cut by time
const sl = (r, p, n) => ({ key: name(r, p, n), minutes: 'm', record: r, piece: p, from: p * 1000, n, mime: 'audio/webm', blob: new Blob([String(n)]), at: 5 })
assert.deepEqual(await Promise.all(piecesOf([sl('r', 1, 0), sl('r', 0, 1), sl('r', 0, 0)]).map(async (x) => [x.piece, await x.blob.text()])), [[0, '01'], [1, '0']])
{ const { Mp3Encoder } = await import('@breezystack/lamejs'), e = new Mp3Encoder(1, 16000, 32), out = []; for (let i = 0; i < 16000 * 10; i += 1152) out.push(...e.encodeBuffer(Int16Array.from({ length: 1152 }, (_, j) => 8000 * Math.sin((i + j) / 9)))); out.push(...e.flush())
  const all = Uint8Array.from(out), c = cutMp3(all, 4000, 6000); assert.equal(c[0], 0xff); const ms = (c.length / 144) * 36; assert.ok(ms > 2000 && ms < 2400, String(ms)); assert.ok(cutMp3(all, 9500, 99000).length > 1000); assert.throws(() => cutMp3(new Uint8Array(50), 0, 10))
  const { seal, unseal } = await import('./sound.ts').catch(() => ({})); if (seal) { const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))), s = await seal(all, key); assert.deepEqual(await unseal(s, key), all); assert.deepEqual(await open(s, key), all); s[40] ^= 1; await assert.rejects(open(s, key)) } }

// ── the talk
const D = '2026-12-30', J = (s) => { const d = dayOf(s, D); return d && jalali(d).join('/') }
assert.deepEqual(['تا پایان هفته', 'پایان هفتهٔ آینده', 'تا ۱۵ دی', 'پانزدهم دی', 'ظرف سه روز', 'یک ماه', 'فردا', 'پایان دی', '۱۴۰۵/۱۱/۰۳', 'پنجم فروردین', 'به‌زودی', 'سه روز پیش'].map(J), ['1405/10/10', '1405/10/17', '1405/10/15', '1405/10/15', '1405/10/12', '1405/11/9', '1405/10/10', '1405/10/30', '1405/11/3', '1406/1/5', null, null])
const people = [{ id: '1', user: 'u1', name: 'مهندس علی رضایی', position: 'مجری طرح', org: 'شرکت گاز', role: 'chair' }, { id: '2', user: null, name: 'حسن کریمی', position: 'مدیر پروژه پیمانکار', org: 'پارس‌جنوب', role: 'member' }, { id: '3', user: 'u3', name: 'سارا احمدی', position: 'نماینده مشاور', org: 'مشاور', role: 'member' }]
assert.ok(named(people[1], 'آقای کریمی برنامه را بدهند', people) && named(people[2], 'نماینده مشاور بررسی کند', people) && !named(people[1], 'برنامه را بدهند', people))
const L = (person, text, i) => ({ id: `s${i}`, at: i * 10, who: person < 0 ? 'نامشخص' : people[person].name, person, text })
const lines = [L(0, 'با توجه به تأخیر لازم است پیمانکار برنامه جبرانی خود را تا پایان هفته ارائه کند.', 0), L(1, 'تا پایان هفته برنامه اصلاحی را با دو اکیپ ارسال خواهیم کرد.', 1), L(2, 'پیشنهاد می‌کنم جلسه بعدی در کارگاه باشد.', 2), L(1, 'احتمالاً تا ۲۰ بهمن خط آماده می‌شود.', 3), L(0, 'مقرر شد آقای کریمی گزارش جوش را ارسال کند.', 4)]
const m = { title: 'هماهنگی', day: D, topics: [{ id: 't1', title: 'تأخیر جوشکاری' }], people, terms: [] }
const { items } = settle({ items: [
  { kind: 'commitment', title: 'ارسال برنامهٔ اصلاحی', body: 'پیمانکار برنامهٔ اصلاحی را تا پایان هفته ارسال می‌کند.', lines: [1, 2], quote: 'برنامه اصلاحی را با دو اکیپ ارسال خواهیم کرد', topic: 1, owner: 2, due_text: 'تا پایان هفته', certain: true },
  { kind: 'resolution', title: 'برگزاری جلسهٔ بعدی در کارگاه', lines: [3], quote: 'جلسه بعدی در کارگاه', topic: 0, new_topic: 'جلسهٔ بعد', owner: 0, certain: true },
  { kind: 'commitment', title: 'آماده شدن خط تا ۲۰ بهمن', lines: [4], quote: 'احتمالاً تا ۲۰ بهمن', topic: 1, owner: 2, due_text: '۲۰ بهمن', certain: true },
  { kind: 'action', title: 'ارسال گزارش جوش ظرف ۷ روز', lines: [5], quote: 'گزارش جوش را ارسال کند', topic: 1, owner: 3, due_text: 'ظرف ۷ روز', certain: true },
  { kind: 'resolution', title: 'چیزی بی‌پشتوانه', lines: [99], certain: true }, { kind: 'resolution', title: 'نقل ساختگی', lines: [5], quote: 'جریمه می‌شود', owner: 2, certain: true }], talk: [] }, m, lines)
assert.equal(items.length, 5, 'a proposal that names no line is dropped')
assert.deepEqual([items[0].trust, items[0].person, items[0].due && jalali(items[0].due).join('/')], ['sure', 1, '1405/10/10'])
assert.deepEqual([items[1].kind, items[1].trust], ['open', 'open'], 'a suggestion is not a resolution'); assert.deepEqual([items[2].kind, items[2].trust], ['open', 'open'], 'a forecast is not a promise')
assert.deepEqual([items[3].person, items[3].due, items[3].trust], [-1, null, 'check'], 'a person and a deadline nobody said are taken out'); assert.match(items[3].why.join(), /مهلت در متن مذاکرات پیدا نشد.*عدد 7/)
assert.equal(items[4].trust, 'check'); assert.equal(items[4].person, 1)
assert.equal(join([{ items: [items[0]], talk: [] }, { items: [{ ...items[0], lines: [1, 3] }], talk: [] }]).items.length, 1)
const own = byRules(m, lines).items; assert.ok(own.length >= 2 && own.every((x) => x.trust === 'check') && !own.some((x) => /پیشنهاد|احتمال/.test(x.title)))
assert.ok(ask(m, lines, [0, 5]).includes('5 | 00:00:40')); assert.deepEqual(pieces(Array.from({ length: 100 }, (_, i) => L(0, 'x'.repeat(400), i))).at(-1)[1], 100)
const met = introduced([{ speaker: 'a', at: 0, text: 'سلام، بنده رضایی هستم مجری طرح' }, { speaker: 'b', at: 9000, text: 'کریمی هستم' }, { speaker: 'c', at: 12000, text: 'آقای کریمی بفرمایند' }], people, 0); assert.deepEqual([met.get('a')?.person, met.get('b')?.person, met.has('c')], [0, 1, false])

// ── the kinds told apart: a made-up meeting of four, once as said and once as a speech model misheard it
{ const P = [['رضا کاظمی', 'مدیر طرح', 'کارفرما', 'chair'], ['مریم احمدی', 'نمایندهٔ مشاور', 'مشاور', 'member'], ['حسن کریمی', 'مدیر پروژهٔ پیمانکار', 'پیمانکار', 'member'], ['علی مرادی', 'مسئول تدارکات', '', 'member']].map(([name, position, org, role], i) => ({ id: `p${i}`, user: null, name, position, org, role }))
  const mt = { title: 'جبران تأخیر', day: D, topics: [{ id: 't', title: 'تأخیر در تأمین لوله' }], people: P, terms: [] }, say = (list) => list.map(([p, text], i) => ({ id: `k${i}`, at: i * 9, who: P[p].name, person: p, text }))
  const said = say([[0, 'آقای مرادی، وضعیت تأمین لوله را توضیح دهید.'], [3, 'پنج کیلومتر باقی مانده در گمرک است. لوله‌های باقی مانده را تا پایان هفتهٔ آینده به کارگاه تحویل می‌دهم.'], [2, 'ما برنامهٔ جبرانی را با دو اکیپ جدید، تا سه روز دیگر ارسال می‌کنیم.'],
    [1, 'سه سر جوش مردود شد. پیمانکار باید گزارش تعمیر این سه سر جوش را تا فردا ارسال کند.'], [2, 'قبول دارم. گزارش تعمیر را فردا ارسال می‌کنم.'], [3, 'پیشنهاد می‌کنم الکترود هم از انبار مرکزی تأمین شود.'], [1, 'من با این پیشنهاد مخالف هستم. الکترود انبار مرکزی گواهی کیفیت ندارد.'],
    [0, 'موضوع الکترود در جلسهٔ بعد بررسی شود. مصوب شد پیمانکار از شنبه دو اکیپ جوشکاری اضافه کند. خانم احمدی هم هر هفته گزارش کیفیت جوش را برای کارفرما ارسال کند. جلسهٔ بعد، روز دوشنبه، ساعت ده صبح در کارگاه برگزار می‌شود.']])
  const want = [['commitment', 3], ['commitment', 2], ['action', 2], ['disagreement', -1], ['open', -1], ['resolution', 2], ['resolution', 1], ['decision', -1]], short = (x) => x.map((i) => [i.kind, i.person])
  const all = byRules(mt, said).items; assert.deepEqual(short(all), want)
  assert.deepEqual(all.map((i) => i.due && jalali(i.due).join('/')), ['1405/10/17', '1405/10/12', '1405/10/10', null, null, null, null, null])
  assert.equal(jalali(all[5].start).join('/'), '1405/10/12', '«از شنبه» is when it begins, not when it is due'); assert.equal(all[6].dueText, 'هر هفته')
  assert.equal(kindOf('مصبب شد پیمانکار از شنبه دو ایکیب جوشگاری اضافه کند'), 'resolution', '«مصوب شد» as it is misheard')
  // who confirms it, until when
  const ap = (s) => approverOf(s, P).person, due = (s) => { const w = whenOf(s).due, d = w && dayOf(w, D); return d && jalali(d).join('/') }
  assert.deepEqual(['پیمانکار گزارش را بفرستد و خانم احمدی تأیید کند', 'نقشه‌ها به تأیید مشاور برسد', 'پس از تأیید آقای کاظمی ابلاغ شود', 'برای تأیید به خانم احمدی بدهد', 'من این را تأیید می‌کنم', 'گزارش را ارسال کند'].map(ap), [1, 1, 0, 1, -1, -1])
  assert.deepEqual(['ظرف ۴۸ ساعت ارسال می‌کنم', 'تا پایان ماه آینده تحویل می‌دهم', 'تا هفتهٔ آینده ارسال شود', 'تا آخر هفته‌ی بعد', 'تا پانزدهم ماه ارسال کند', 'از شنبه تا پایان دی اجرا کند', 'حداکثر تا روز سه‌شنبه تحویل دهد', 'از انبار مرکزی تأمین شود', 'سه روز عقب است'].map(due), ['1405/10/11', '1405/11/30', '1405/10/17', '1405/10/17', '1405/10/15', '1405/10/30', '1405/10/15', '', ''])
  const till = say([[0, 'مصوب شد آقای مرادی الکترود را تا جلسهٔ بعد تأمین کند. خانم احمدی هم کیفیت آن را تأیید کند.'], [0, 'جلسهٔ بعد، روز دوشنبه، ساعت ده در کارگاه برگزار می‌شود.']]), one = byRules(mt, till).items
  assert.deepEqual(one.map((x) => [x.kind, x.person, x.approver, x.due && jalali(x.due).join('/')]), [['resolution', 3, 1, '1405/10/14'], ['decision', -1, -1, null]], 'the approval belongs to the task, and the next meeting has a day')
  const ai = (o) => settle({ items: [{ kind: 'resolution', title: 'تأمین الکترود', lines: [1], quote: 'مصوب شد آقای مرادی الکترود را تا جلسهٔ بعد تأمین کند', topic: 1, owner: 4, certain: true, ...o }] }, mt, till).items[0]
  assert.deepEqual([ai({}).approver, ai({}).due && jalali(ai({}).due).join('/')], [1, '1405/10/14'], 'what the model left out is read from the words'); assert.equal(ai({ approver: 3, approver_text: 'کریمی' }).approver, 1, 'an approver nobody named is not taken'); assert.equal(ai({ approver: 4 }).approver, 1, 'nobody confirms his own work')
  const dir = [{ name: 'مهندس سعید رضوی' }, { name: 'نادر کمالی' }, { name: 'مینا کمالی' }]; assert.deepEqual(['آقای رضوی', 'کمالی', 'مینا کمالی', 'پیمانکار', ''].map((s) => byName(s, dir)), [0, -1, 2, -1, -1])
  // a model that calls everything a resolution, names the owner only in words, and leaves two out
  const raw = { items: [
    { kind: 'resolution', title: 'تحویل لوله‌های باقی‌مانده', lines: [2], quote: 'لوله‌های باقی مانده را تا پایان هفتهٔ آینده به کارگاه تحویل می‌دهم', topic: 1, owner: 0, due_text: 'تا پایان هفتهٔ آینده', certain: true },
    { kind: 'resolution', title: 'ارسال گزارش تعمیر سه سر جوش', lines: [4, 5], quote: 'گزارش تعمیر را فردا ارسال می‌کنم', topic: 1, owner: 3, due_text: 'فردا', certain: true },
    { kind: 'resolution', title: 'تأمین الکترود از انبار مرکزی', lines: [6, 7], quote: 'من با این پیشنهاد مخالف هستم', topic: 1, owner: 0, certain: true },
    { kind: 'action', title: 'افزودن دو اکیپ جوشکاری', lines: [8], quote: 'مصوب شد پیمانکار از شنبه دو اکیپ جوشکاری اضافه کند', topic: 1, owner: 0, owner_text: 'پیمانکار', due_text: 'از شنبه', certain: true },
    { kind: 'action', title: 'ارسال هفتگی گزارش کیفیت جوش', lines: [8], quote: 'خانم احمدی هم هر هفته گزارش کیفیت جوش را برای کارفرما ارسال کند', topic: 1, owner: 0, owner_text: 'خانم احمدی', due_text: 'هر هفته', certain: true }] }
  const got = settle(raw, mt, said).items; assert.deepEqual(short(got), [['commitment', 3], ['action', 2], ['disagreement', -1], ['resolution', 2], ['resolution', 1]]); assert.ok(!got[4].why.join().includes('تاریخ روشنی'))
  assert.deepEqual(missed(mt, said, got).map((x) => x.kind), ['commitment', 'open', 'decision'], 'what the model passed over is added, nothing twice') }

// ── the queue of turns: one hanging answer holds up nobody, never too many at once, fewer when the service is busy
{ const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), run = async (n, ms, most, hurt = () => false) => { let next = 0, live = 0, top = 0, done = 0; const late = [], at = Date.now()
    await flow(most, () => true, async (free) => Array.from({ length: Math.min(free, n - next) }, () => next++), async (i, room) => { live++; top = Math.max(top, live); if (i > 8) late.push(live); await wait(ms(i)); live--; done++; if (hurt(i)) room.slower(); else room.good() }); return { done, top, late, took: Date.now() - at } }
  const a = await run(40, (i) => (i === 0 ? 300 : 20), 6); assert.deepEqual([a.done, a.top], [40, 6]); assert.ok(a.took < 480, `the other 39 went on beside the slow one (${a.took} ms)`)
  const b = await run(30, () => 15, 8, (i) => i < 3); assert.equal(b.done, 30); assert.ok(Math.min(...b.late.slice(0, 6)) <= 2, 'busy: fewer at a time')
  let got = 0; await assert.rejects(flow(2, () => true, async () => { if (got) throw new Error('take_failed'); return [1] }, async () => { await wait(10); got++ })); assert.equal(got, 1, 'what is on its way is finished first') }
// the models kept in the browser under a number of their own: other files need another number (MODELS in work.ts)
{ const size = (f) => statSync(new URL(`../../../../../public/voice/${f}`, import.meta.url)).size, work = readFileSync(new URL('./work.ts', import.meta.url), 'utf8'); assert.deepEqual([size('speaker.onnx'), size('speech.onnx'), /MODELS = '(.*?)'/.exec(work)[1]], [14817902, 1250932, 'farin-voice-1']) }
console.log('office voice ok')
