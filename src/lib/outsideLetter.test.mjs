import assert from 'node:assert/strict'
import { linkOf, mail, siteOf, smsText } from '../../supabase/functions/cor-send/words.ts'
// the address in the message is the site's own, or a plain https address and nothing more
assert.equal(siteOf(undefined, 'https://farin.example.ir'), 'https://farin.example.ir/'); assert.equal(siteOf('https://a.ir/', 'https://evil.ir/'), 'https://a.ir/'); assert.equal(siteOf(undefined, 'https://x.ir/app/'), 'https://x.ir/app/')
for (const s of ['http://a.ir', 'javascript:alert(1)', 'https://a.ir/?x=', 'https://a.ir/#', 'https://a@b.ir', '', null]) assert.equal(siteOf(undefined, s), null)
const x = { name: 'جناب آقای <b>الف</b>', org: 'شرکت & ب', no: '1405/خ/0012', subject: 'موضوع "نمونه"', secret: false, way: 'sms', until: '2027-01-20T00:00:00Z', attach: true }, link = linkOf('https://a.ir/', 'T0k'), m = mail(x, link)
assert.ok(!m.html.includes('<b>الف') && m.html.includes('&amp; ب') && m.html.includes('https://a.ir/?letter=T0k') && /پیوست/.test(m.text) && /تلفن همراه/.test(m.text) && m.subject.includes('۱۴۰۵/خ/۰۰۱۲') && !/[\r\n]/.test(m.subject))
// a confidential letter: its subject is nowhere
const y = mail({ ...x, subject: null, secret: true, attach: false, way: 'pin' }, link); assert.ok(!y.text.includes('موضوع') && !/پیوست/.test(y.text) && /رمزی را که فرستنده/.test(y.text)); assert.ok(smsText(x, link).startsWith('سامانه فرین\n') && smsText(x, link).endsWith(link) && !smsText(x, link).includes('موضوع'))
console.log('letters to the outside ok')
