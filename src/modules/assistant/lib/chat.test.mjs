import assert from 'node:assert/strict'
import { chatIn, chatReply, greet } from './chat.ts'
import { planOf } from './plan.ts'
import { PROJECTS } from './questionBank.mjs'

const IS = { hi: ['سلام', 'سلام آوید جان', 'سلاااام', 'سلام، خسته نباشید', 'صبح بخیر', 'درود بر شما', 'خدا قوت'], how: ['سلام خوبی؟', 'چطوری رادین؟', 'حالت چطوره؟', 'سلام حال شما خوبه', 'از خودت چه خبر؟'], thanks: ['ممنون', 'خیلی ممنونم آوید', 'مرسی', 'دستت درد نکنه'], bye: ['خداحافظ', 'خدانگهدار رادین'], night: ['شب بخیر'],
  joke: ['یه جوک بگو', 'یک لطیفه برام تعریف کن', 'حوصله‌ام سر رفته'], tired: ['خسته‌ام', 'امروز خیلی خسته شدم', 'چه روز سختی بود'], self: ['اسمت چیه؟', 'تو رباتی هستی یا آدم؟', 'چند سالته؟'], praise: ['آفرین', 'خیلی عالی بود', 'دمت گرم'], scold: ['اشتباه گفتی', 'خیلی خنگی'], fine: ['من هم خوبم شکر'] }
for (const [k, qs] of Object.entries(IS)) for (const q of qs) { assert.equal(chatIn(q), k, `${q} → ${chatIn(q)}`); const p = planOf(q, PROJECTS, { projects: ['A'], tool: 'project' }); assert.equal(p.tool, 'chat', q); assert.equal(p.chat, k); assert.ok(p.sure) }
// anything that asks for something is no small talk
for (const q of ['سلام، وضعیت کویر ساحل چطور است؟', 'حال پروژه‌ها چطوره؟', 'چه خبر؟', 'ممنون، حالا ریسک‌ها را بگو', 'خسته نباشید، جلسه‌های امروز من چیست؟', 'هوای تهران فردا', 'حال مادربزرگ همسایه چطور است', 'سلامت پروژه چطوره؟', 'چطور پیش می‌رود؟', 'شب‌کاری داریم؟']) assert.equal(chatIn(q), null, q)
// every reply is whole, without a leftover mark, and the next turn gives another one
for (const who of ['avid', 'radin']) for (const k of ['hi', 'night', 'how', 'fine', 'thanks', 'bye', 'joke', 'self', 'tired', 'praise', 'scold', 'weather']) for (let turn = 0; turn < 5; turn++) for (const name of ['', 'سارا احمدی']) { const t = chatReply(k, { who, hour: 9, name, turn }); assert.ok(t.length > 10 && !/[{}]|undefined|  /.test(t), t) }
assert.notEqual(chatReply('joke', { who: 'avid', hour: 9, name: '', turn: 0 }), chatReply('joke', { who: 'avid', hour: 9, name: '', turn: 1 }))
assert.match(greet({ who: 'avid', hour: 8, name: 'سارا احمدی', turn: 0 }), /^سلام سارا احمدی عزیز، صبح بخیر و خسته نباشید/); assert.match(greet({ who: 'radin', hour: 23, name: '', turn: 0 }), /هنوز سر کارید/)
