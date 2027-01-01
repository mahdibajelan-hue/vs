// Farin's public site: plain static pages, no framework, no request to any server.
//   node website/build.mjs [output folder]      (default: dist-site)
// The app's build runs it too (vite.config.ts), so the pages reach the server with every update. They live beside the app
// in the same folder and share nothing with it, except the SMS texts: those are read from the system's own source.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { smsTemplates } from '../src/pages/security/smsTemplates.ts'
import * as C from './content.mjs'

const here = import.meta.dirname, out = process.argv[2] ?? 'dist-site', read = (f) => readFileSync(join(here, f), 'utf8')
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])
const ic = (n) => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`
const go = `<span class="c">${ic('arrow-left')}</span>`
const SIZE = { top1: [1600, 704], top2: [1600, 704], top3: [1600, 704], top4: [1600, 704], hero: [1920, 1075], end: [1920, 1075], cell: [832, 1088], m2: [1024, 768], m3: [1024, 768], m6: [1024, 768], m7: [1024, 768], m1: [1100, 629], m4: [1100, 629], m5: [1100, 629], m8: [1100, 629] }
const img = (k, eager) => { const [w, h] = SIZE[k] ?? [1600, 914]; return `<img class="ph" src="site/ph/${k}.webp" width="${w}" height="${h}" alt="" ${eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}>` }
const ver = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10)
const css = read('site.css'), js = read('site.js')

// ── the real templates, with what the page says about them ──
const templates = Object.fromEntries(smsTemplates(C.SITE).map((t) => [t.kind, t]))
const placed = C.TPL_GROUPS.flatMap((g) => g[4])
for (const t of Object.values(templates)) {
  const meta = C.TPL[t.kind]; if (!meta || !placed.includes(t.kind)) throw new Error(`website/content.mjs says nothing about the SMS template «${t.kind}»`)
  const vars = [...t.text.matchAll(/#(\w+)#/g)].map((m) => m[1])
  if ([...vars].sort().join() !== Object.keys(meta.vars).sort().join()) throw new Error(`website/content.mjs: the variables of «${t.kind}» are not those of its text (${vars})`)
}
for (const k of placed) if (!templates[k]) throw new Error(`the system has no SMS template «${k}»`)
const texts = Object.fromEntries(Object.entries(templates).map(([k, t]) => [k, t.text]))
const data = (full) => `<script type="application/json" id="site-data">${JSON.stringify({ texts: full ? texts : Object.fromEntries(C.SCENARIOS.filter((s) => s.t).map((s) => [s.t, texts[s.t]])), scenarios: C.SCENARIOS }).replace(/</g, '\\u003c')}</script>`

const NAV = [['features', 'قابلیت‌ها'], ['solutions', 'راهکارها'], ['technology', 'فناوری و امنیت'], ['notifications', 'اطلاع‌رسانی'], ['live-demo', 'دمو']]
const FOOT = [
  ['فرین', [['about', 'خانه'], ['product', 'دربارهٔ فرین'], ['features', 'قابلیت‌ها'], ['solutions', 'راهکارها']]],
  ['پیام‌رسانی و امنیت', [['technology', 'فناوری و امنیت'], ['notifications', 'مرکز اطلاع‌رسانی'], ['sms-templates', 'الگوهای پیامکی'], ['live-demo', 'دموی تعاملی']]],
  ['قانونی', [['contact', 'بهره‌بردار و تماس'], ['privacy', 'سیاست حریم خصوصی'], ['terms', 'شرایط استفاده']]],
]
const top = (photo, h, p, extra = '') => `<div class="top">${img(photo, 1)}<div class="w"><h1>${h}</h1><p>${p}</p>${extra}</div></div>`
const when = `<span class="when">آخرین نسخه: <time datetime="${C.DATE_ISO}">${C.DATE}</time></span>`
const duo = (rows, cls = 'duo') => `<ul class="${cls}">${rows.map(([i, t, p]) => `<li class="rv">${ic(i)}<div><b>${t}</b><p>${p}</p></div></li>`).join('')}</ul>`
const end = (h, a, b) => `<section class="end">${img('end')}<div class="w"><h2 class="rv">${h}</h2><div class="cta"><a class="btn gold" href="${a[0]}">${a[1]}${go}</a><a class="btn glass" href="${b[0]}">${b[1]}</a></div></div></section>`
const policy = (secs, more = '') => `<div class="pol"><nav class="toc" aria-label="فهرست این صفحه">${secs.map(([i, t]) => `<a href="#${i}">${t}</a>`).join('')}${more ? '<a href="#en" lang="en">English</a>' : ''}</nav><div>${secs.map(([i, t, b]) => `<section id="${i}"><h2>${t}</h2>${b}</section>`).join('')}${more}</div></div>`

// ── pages ──
const SINFO = [
  ['check', 'فعال', ['ماژول‌های مدیریت پروژه، منابع انسانی و دفتر', 'پیامک کد یک‌بارمصرف، جلسه، نامه، حساب تازه و هشدار اقدام', 'پیام‌های مأموریت در پیام‌رسان بله', 'امضای دیجیتال و راستی‌آزمایی سند']],
  ['hard-hat', 'در حال توسعه', ['دستیار مدیریتی، اکنون برای اعضای منتخب', 'تنظیم ریزتر دسترسی‌ها']],
  ['prohibit', 'در فرین نیست', ['پیامک تبلیغاتی', 'پیامک مأموریت', 'ثبت‌نام عمومی']],
]
const home = `<section class="hero">${img('hero', 1)}<div class="w"><h1>پروژه‌های بزرگ، زیر یک سقف روشن.</h1><p>فرین مدیریت پروژه، کار کارگاه، اسناد و نیروی انسانی را در یک سامانهٔ فارسی کنار هم می‌آورد.</p><div class="cta"><a class="btn gold" href="features.html">قابلیت‌ها را ببینید${go}</a><a class="btn glass" href="live-demo.html">دموی پیام‌رسانی</a></div></div></section>
<section class="what"><div class="w"><p class="big rv">از روزی که مسیر روی نقشه انتخاب می‌شود تا روزی که گاز در خط جریان پیدا می‌کند، صدها نفر تصمیم می‌گیرند. <span>فرین جایی است که این تصمیم‌ها ثبت، بررسی و پیگیری می‌شوند.</span></p></div></section>
<section class="trip" aria-label="مسیر یک پروژه در فرین"><div class="stage" id="stage">${C.JOURNEY.map((y, i) => `<div class="fr${i ? '' : ' on'}">${img(y[1])}</div>`).join('')}<div class="rail"><i></i></div></div><div class="all">${C.JOURNEY.map((y) => `<div class="stp"><div class="w"><div class="in">${ic(y[0])}<h3>${y[2]}</h3><p>${y[3]}</p><ul>${y[4].map((x) => `<li>${x}</li>`).join('')}</ul></div></div></div>`).join('')}</div></section>
<section class="mods"><div class="w"><h2 class="h2 rv">هر واحد، ابزار خودش را دارد.</h2><p class="lead rv">همه روی یک تعریف از پروژه، یک فهرست اعضا و یک نظام دسترسی.</p><div class="bento">${C.AREAS.map(([id, t, i, p, c, d]) => `<a class="card ${c}" href="features.html#${id}">${img(p)}${ic(i)}<span class="go">${ic('arrow-left')}</span><h3>${t}</h3><p>${d}</p></a>`).join('')}</div></div></section>
<section class="msg"><div class="w"><div><h2 class="h2 rv">خبر به کسی می‌رسد که کار با اوست.</h2><p class="lead rv">هر پیام از یک رویداد واقعی در سامانه ساخته می‌شود. یکی را انتخاب کنید و متن آن را ببینید.</p><div class="ev" id="ev">${C.SCENARIOS.map((s, i) => `<button type="button" aria-pressed="${!i}">${ic(s.icon)}${s.ev}</button>`).join('')}</div><a class="btn pet" href="sms-templates.html">متن همهٔ قالب‌ها${go}</a></div><div class="cell">${img('cell')}<div class="phone"><div class="scr"><time>۹:۴۱</time><small>نمونهٔ نمایشی</small><div id="live" aria-live="polite"><div class="sms"><b>${ic('chat-circle-text')}پیامک</b>${esc(texts.meeting_confirmed.replace(/#(\w+)#/g, (m, k) => C.SCENARIOS[0].f[k][1]))}</div></div></div></div></div></div></section>
<section class="safe"><div class="w"><h2 class="h2 rv">امنیت، از ورود تا آخرین امضا</h2><p class="lead rv">چهار سازوکاری که در خود سامانه ساخته شده‌اند.</p>${duo(C.SECURITY, 'sg')}</div></section>
<section class="stat"><div class="w"><h2 class="h2 rv">چه چیزی آماده است و چه چیزی نیست</h2><div class="cols">${SINFO.map(([i, t, l]) => `<div><h3>${ic(i)}${t}</h3><ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div></div></section>
${end('کار را از همین‌جا ببینید.', ['./', 'ورود به فرین'], ['product.html', 'دربارهٔ فرین'])}${data()}`

const product = `${top('m5', 'دربارهٔ فرین', 'سامانه‌ای فارسی برای پروژه‌های خط لوله، ایستگاه و تأسیسات، و برای آدم‌هایی که آن‌ها را می‌سازند.')}
<section class="gap"><div class="w say"><p class="big">در بیشتر پروژه‌ها، عدد پیشرفت را کسی می‌نویسد. در فرین، پیشرفت از کار ثبت‌شده حساب می‌شود.</p><p>جوش ثبت‌شده، آزمایش انجام‌شده، کالای رسیده و گزارش روزانهٔ تأییدشده، پایهٔ پیشرفت و داشبورد هستند. اگر داده‌ای نباشد، سامانه همان کمبود را نشان می‌دهد و جای خالی را با حدس پر نمی‌کند.</p><p>کارفرما، مشاور، پیمانکار و دستگاه نظارت روی همان داده کار می‌کنند و هر کدام بخش خود را می‌بینند. پروژه و اعضای آن یک بار تعریف می‌شوند و همهٔ ماژول‌ها از همان تعریف استفاده می‌کنند.</p></div></section>
<section class="band"><div class="w"><h2 class="h2 rv">دو کار، یک سامانه</h2>${duo([['gauge', 'مدیریت پروژه', 'مسیر، مهندسی، کالا، اجرا، کیفیت، آزمایش، زمان، قرارداد، ریسک و صورت‌وضعیت.'], ['student', 'توسعهٔ نیروی انسانی', 'ارزیابی شایستگی، برنامهٔ رشد، مأموریت و حضور عوامل نظارت.'], ['hard-hat', 'در کارگاه', 'ثبت گزارش، بازرسی و حضور با تلفن همراه.'], ['chart-line-up', 'در دفتر', 'داشبورد، بررسی، تصمیم و تأیید با رایانه.']])}</div></section>
<section class="stat"><div class="w"><h2 class="h2 rv">وضعیت امروز</h2><div class="cols">${SINFO.map(([i, t, l]) => `<div><h3>${ic(i)}${t}</h3><ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div></div></section>
${end('هر ماژول چه می‌کند؟', ['features.html', 'همهٔ قابلیت‌ها'], ['solutions.html', 'راهکارها'])}`

const features = `${top('top1', 'قابلیت‌های فرین', 'هشت حوزه از مسیر و زمین تا صورت‌وضعیت و نیروی انسانی.')}<div class="w sec"><nav class="tabs" aria-label="حوزه‌ها">${C.AREAS.map(([id, t, i]) => `<a href="#${id}">${ic(i)}${t}</a>`).join('')}</nav>
${C.AREAS.map(([id, t, i, p, , d, mods]) => `<section class="area" id="${id}"><h2>${ic(i)}${t}</h2><p class="lead">${d}</p><div class="pane"><ul>${mods.map(([mi, n, use, caps, rel, dev]) => `<li class="m">${ic(mi)}<div><h3>${n}${dev ? '<span class="dev">در حال توسعه</span>' : ''}</h3><p>${use}</p><ul class="caps">${caps.map((x) => `<li>${x}</li>`).join('')}</ul><p class="rel"><b>مرتبط با:</b> ${rel}</p></div></li>`).join('')}</ul><figure>${img(p)}</figure></div></section>`).join('')}</div>`

const solutions = `${top('j4', 'راهکارها', 'همان ماژول‌ها، چیده‌شده بر اساس کاری که پیش رو دارید.')}<div class="w sec">${C.SOLUTIONS.map(([p, t, i, d, m]) => `<section class="sol"><figure>${img(p)}</figure><div>${ic(i)}<h2>${t}</h2><p>${d}</p><ul class="chips">${m.map((x) => `<li>${x}</li>`).join('')}</ul></div></section>`).join('')}</div>
<section class="band"><div class="w"><h2 class="h2 rv">هر نقش، سهم خودش را می‌بیند.</h2>${duo(C.ROLES)}</div></section>${end('متن پیام‌ها هم منتشر شده است.', ['notifications.html', 'مرکز اطلاع‌رسانی'], ['./', 'ورود به فرین'])}`

const technology = `${top('m1', 'فناوری و امنیت', 'سامانه روی چه چیزی کار می‌کند و چه کسی به چه چیزی دسترسی دارد.')}
<section class="gap"><div class="w"><h2 class="h2 rv">پایهٔ سامانه</h2>${duo(C.TECH)}</div></section>
<section class="safe"><div class="w"><h2 class="h2 rv">از ورود تا امضا</h2>${duo(C.SECURITY, 'sg')}</div></section>
<section class="gap"><div class="w"><h2 class="h2 rv">پنج سطح دسترسی برای هر ماژول</h2><p class="lead rv">حساب تازه با همهٔ ماژول‌های بسته شروع می‌شود و مدیر سامانه فقط آنچه را لازم است باز می‌کند.</p><ol class="lv">${C.LEVELS.map((x) => `<li>${x}</li>`).join('')}</ol><p class="note">هیچ گواهی یا استاندارد امنیتی بیرونی برای فرین ادعا نمی‌شود. آنچه در این صفحه آمده، سازوکارهای خود سامانه است.</p></div></section>${end('داده‌ها چطور نگهداری می‌شوند؟', ['privacy.html', 'سیاست حریم خصوصی'], ['terms.html', 'شرایط استفاده'])}`

const notifications = `${top('m7', 'مرکز اطلاع‌رسانی', 'فرین چه پیامی، به چه کسی و چه وقت می‌فرستد.')}<div class="w sec"><ol class="flow">${C.NOTIFY.map(([i, t, p]) => `<li class="rv">${ic(i)}<div><h2>${t}</h2><p>${p}</p></div></li>`).join('')}</ol></div>
<section class="band" id="no-ads"><div class="w say"><p class="big">فرین پیامک تبلیغاتی نمی‌فرستد.</p><p>شماره‌ها فروخته یا به دیگران واگذار نمی‌شوند و فهرست انبوه برای ارسال وجود ندارد. گیرنده یا کاربر سامانه است، یا کسی که جلسه یا نامه‌ای رسمی با او در میان است.</p><a class="btn pet" href="sms-templates.html">متن همهٔ قالب‌ها${go}</a></div></section>${end('ساخته‌شدن یک پیام را ببینید.', ['live-demo.html', 'دموی تعاملی'], ['privacy.html#sms', 'پیامک و حریم خصوصی'])}`

const paint = (s) => esc(s).replace(/#(\w+)#/g, '<mark>#$1#</mark>').replace(/(https:\S*(?:<mark>\S*<\/mark>)?|<mark>#USER#<\/mark>@<mark>#HOST#<\/mark>)/g, '<bdi>$1</bdi>')
const tplCard = (k) => { const m = C.TPL[k], t = templates[k]; return `<article class="tpl" id="${k}"><div><div class="code">${paint(t.text)}</div><button class="cp" type="button">${ic('copy')}<span>کپی متن قالب</span></button></div><div><h3>${k === 'otp' ? 'کد یک‌بارمصرف' : t.label}</h3><span class="id">${k}</span><dl><dt>کاربرد</dt><dd>${m.use}</dd><dt>رویداد محرک</dt><dd>${m.event}</dd><dt>گیرنده</dt><dd>${m.who}</dd><dt>متغیرها</dt><dd><ul>${Object.entries(m.vars).map(([v, d]) => `<li><span class="id">#${v}#</span> ${d}</li>`).join('')}</ul></dd></dl><span class="tag">${C.TPL_APPROVED[k] ?? 'تأیید ارائه‌دهنده: هنوز مدرکی ثبت نشده'}</span></div></article>` }
const sms = `${top('top2', 'الگوهای پیامکی', 'همان متن قالب‌هایی که سامانه به کار می‌برد. بخش‌های زردرنگ با اطلاعات همان رویداد پر می‌شوند و هر کدام حداکثر ۲۵ نویسه دارند.')}<div class="w sec">${C.TPL_GROUPS.map(([id, g, i, n, l]) => `<section class="grp" id="${id}"><h2>${ic(i)}${g}</h2>${n ? `<p>${n}</p>` : ''}${l.map(tplCard).join('')}</section>`).join('')}<p class="note">این صفحه هنگام هر به‌روزرسانی از فایل قالب‌های خود سامانه ساخته می‌شود. روش ارسال و رسیدگی به پیام ناموفق در <a href="notifications.html">مرکز اطلاع‌رسانی</a> آمده است.</p></div>`

const demo = `${top('top3', 'یک پیام چطور ساخته می‌شود؟', 'رویداد را انتخاب کنید و متن را تغییر دهید. همه چیز در مرورگر شما می‌ماند و هیچ پیامی فرستاده نمی‌شود.')}<div class="w sec demo"><div><div class="ev" id="scs">${C.SCENARIOS.map((s, i) => `<button type="button" aria-pressed="${!i}">${ic(s.icon)}${s.n}</button>`).join('')}</div><div id="flds"></div><p class="sm">نام‌ها ساختگی‌اند و شمارهٔ تلفن پرسیده نمی‌شود.</p></div><ol class="steps" id="st"><noscript><li>برای اجرای دمو، جاوااسکریپت مرورگر را روشن کنید.</li></noscript></ol><div><div class="phone"><div class="scr"><small id="via"></small><div class="sms" id="out" aria-live="polite"></div></div></div><p class="sm" id="cnt"></p></div></div>${data(1)}`

const contact = `${top('j1', 'دربارهٔ بهره‌بردار و تماس', 'چه کسی فرین را اداره می‌کند و برای هر کار سراغ چه کسی بروید.')}
<section class="gap"><div class="w say"><p class="big">فرین را یک شخص حقیقی بهره‌برداری می‌کند.</p><p>هیچ شرکت، سازمان یا کارفرمایی مالک، تأییدکننده یا ضامن آن معرفی نمی‌شود. تصاویر تأسیسات در این وب‌سایت با هوش مصنوعی ساخته شده‌اند و نشانهٔ همکاری با هیچ مجموعه‌ای نیستند.</p></div></section>
<section class="band"><div class="w"><h2 class="h2 rv">سراغ چه کسی بروم؟</h2>${duo([['user-gear', 'حساب، رمز یا دسترسی', 'با مدیر سامانه در مجموعهٔ خود صحبت کنید؛ همان کسی که حساب را برای شما ساخته است.'], ['lock-key', 'رمز را فراموش کرده‌ام', 'در صفحهٔ ورود، گزینهٔ بازیابی رمز را بزنید. کد به راه ارتباطی تأییدشدهٔ خودتان می‌رسد.'], ['envelope-open', 'نامه‌ای برایم آمده است', 'لینک داخل پیام را باز کنید. برای پرسش دربارهٔ متن نامه با فرستندهٔ آن تماس بگیرید.'], ['shield-check', 'اصلاح یا حذف اطلاعات', 'درخواست را به مدیر سامانه بدهید. حقوق شما در سیاست حریم خصوصی آمده است.']])}<p class="note">نام، نشانی ایمیل و شمارهٔ تماس عمومی اکنون منتشر نشده است.</p></div></section>${end('حساب دارید؟', ['./', 'ورود به فرین'], ['privacy.html', 'حریم خصوصی'])}`

const rows = `<ul class="rows">${C.DATA.map(([i, a, b, c]) => `<li>${ic(i)}<b>${a}</b><div>${b}</div><span>${c}</span></li>`).join('')}</ul>`
const privacy = `${top('top4', 'سیاست حریم خصوصی فرین', 'چه داده‌ای نگه می‌داریم، چرا، تا کی، و شما چه اختیاری دارید.', when)}<div class="w sec"><ul class="gl">${[['prohibit', 'داده فروخته نمی‌شود'], ['hand-palm', 'صدا، چهره و تقویم فقط با رضایت'], ['map-pin', 'مکان فقط در لحظهٔ ورود و خروج'], ['trash', 'امکان درخواست اصلاح و حذف']].map(([i, t]) => `<li>${ic(i)}${t}</li>`).join('')}</ul>${policy(C.PRIVACY.map(([i, t, b]) => [i, t, b.replace('{{DATA}}', rows)]), `<section id="en"><div class="en" lang="en">${C.PRIVACY_EN}</div></section>`)}</div>`
const terms = `${top('top4', 'شرایط استفاده', 'قاعده‌هایی که هر کاربر و بازدیدکنندهٔ فرین می‌پذیرد.', when)}<div class="w sec">${policy(C.TERMS)}</div>`

/** file: [title, description, body] */
const PAGES = {
  about: ['فرین | سامانه جامع مدیریت پروژه و توسعه نیروی انسانی', 'فرین سامانه‌ای یکپارچه برای مدیریت پروژه، جلسات، مأموریت‌ها، اقدامات، مستندات و فرآیندهای سازمانی با قابلیت اطلاع‌رسانی هوشمند است.', home],
  product: ['دربارهٔ فرین', 'فرین چیست، برای چه کسانی است و امروز چه بخش‌هایی از آن فعال است.', product],
  features: ['قابلیت‌های فرین', 'ماژول‌های فرین با کاربرد، قابلیت‌های اصلی و فرآیندهای مرتبط، در هشت حوزهٔ مدیریت پروژه و نیروی انسانی.', features],
  solutions: ['راهکارهای فرین', 'کاربرد فرین در خط انتقال گاز، ایستگاه، پیمان‌های مهندسی، تأمین و ساخت، و توسعهٔ نیروی انسانی.', solutions],
  technology: ['فناوری و امنیت فرین', 'ورود دومرحله‌ای، کنترل دسترسی در پایگاه داده، سند مهرشده و امضای قابل پیگیری در فرین.', technology],
  notifications: ['مرکز اطلاع‌رسانی فرین', 'ماهیت پیام‌های فرین، رویداد محرک، گروه مخاطب، انتخاب قالب، ارسال، پیام ناموفق و نبود پیامک تبلیغاتی.', notifications],
  'sms-templates': ['الگوهای پیامکی فرین', 'متن کامل قالب‌های پیامکی فرین با متغیرها، کاربرد، رویداد محرک و گیرندهٔ هر پیام.', sms],
  'live-demo': ['دموی تعاملی پیام‌رسانی فرین', 'ساخته‌شدن پیام دعوت به جلسه، مأموریت، ارجاع اقدام و یادآوری سررسید را در شش گام ببینید.', demo],
  contact: ['بهره‌بردار فرین و راه‌های تماس', 'فرین را یک شخص حقیقی بهره‌برداری می‌کند. برای حساب، رمز و اطلاعات خود سراغ چه کسی بروید.', contact],
  privacy: ['سیاست حریم خصوصی فرین', 'فرین چه داده‌ای نگه می‌دارد، چرا، تا کی و کاربر چه حقوقی دارد. Farin privacy policy.', privacy],
  terms: ['شرایط استفاده از فرین', 'شرایط استفاده از سامانه و وب‌سایت فرین.', terms],
}
const symbols = Object.fromEntries([...read('icons.svg').matchAll(/<symbol id="i-([^"]+)"[\s\S]*?<\/symbol>/g)].map((m) => [m[1], m[0]]))
const CSP = "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'"
const page = (key, [title, desc, body]) => {
  const url = `${C.SITE}${key}.html`, cur = (h) => (h === key ? ' aria-current="page"' : '')
  const main = `<a class="skip" href="#main">رفتن به متن</a><header class="nav"><div><a class="brand" href="about.html"><img src="site/mark.webp" width="38" height="32" alt="">فرین</a><nav aria-label="اصلی">${NAV.map(([h, t]) => `<a href="${h}.html"${cur(h)}>${t}</a>`).join('')}</nav><a class="btn gold" href="./">ورود به فرین</a><button class="burger" type="button" aria-label="منو" aria-expanded="false"><i></i><i></i></button></div></header><nav class="sheet" aria-label="همهٔ صفحه‌ها">${FOOT.flatMap((f) => f[1]).map(([h, t]) => `<a href="${h}.html"${cur(h)}>${t}</a>`).join('')}</nav>
<main id="main">${body}</main>
<footer><div class="w"><div><a class="brand" href="about.html"><img src="site/mark.webp" width="38" height="32" alt="">فرین</a><p>سامانهٔ مدیریت پروژه و توسعهٔ نیروی انسانی.</p></div>${FOOT.map(([t, l]) => `<div><b>${t}</b>${l.map(([h, x]) => `<a href="${h}.html">${x}</a>`).join('')}</div>`).join('')}<p class="fine">تصاویر تأسیسات با هوش مصنوعی ساخته شده‌اند و هیچ تأسیسات یا مشتری واقعی را نشان نمی‌دهند.</p></div></footer>`
  const used = new Set([...`${main}${body.includes('id="site-data"') ? js : ''}`.matchAll(/#i-([a-z-]+)"|ic\('([a-z-]+)'\)|\['([a-z-]+)', '/g)].map((m) => m[1] ?? m[2] ?? m[3]))
  const missing = [...main.matchAll(/#i-([a-z-]+)"/g)].map((m) => m[1]).filter((n) => !symbols[n]); if (missing.length) throw new Error(`${key}: no icon ${missing}`)
  const ld = key === 'about' ? { '@context': 'https://schema.org', '@type': 'WebSite', name: 'فرین', alternateName: 'Farin', url, inLanguage: 'fa', description: desc } : { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url, inLanguage: 'fa', description: desc, isPartOf: { '@type': 'WebSite', name: 'فرین', url: `${C.SITE}about.html` } }
  return `<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="strict-origin-when-cross-origin">
<title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${url}"><meta name="theme-color" content="#06222b">
<meta property="og:type" content="website"><meta property="og:locale" content="fa_IR"><meta property="og:site_name" content="فرین"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${url}"><meta property="og:image" content="${C.SITE}site/og.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="favicon-32.png"><link rel="preload" href="site/estedad.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="site/site.css?v=${ver(css)}"><script defer src="site/site.js?v=${ver(js)}"></script>
<script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>
<svg width="0" height="0" class="sprite" aria-hidden="true">${[...used].map((n) => symbols[n] ?? '').join('')}</svg>
${main}
</body></html>
`
}

mkdirSync(join(out, 'site'), { recursive: true })
cpSync(join(here, 'assets'), join(out, 'site'), { recursive: true })
writeFileSync(join(out, 'site/site.css'), css); writeFileSync(join(out, 'site/site.js'), js)
for (const [k, p] of Object.entries(PAGES)) writeFileSync(join(out, `${k}.html`), page(k, p))
writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(PAGES).map((k) => `<url><loc>${C.SITE}${k}.html</loc><lastmod>${C.DATE_ISO}</lastmod></url>`).join('\n')}\n</urlset>\n`)
writeFileSync(join(out, 'robots.txt'), `User-agent: *\nDisallow: /*?\nAllow: /site/\n\nSitemap: ${C.SITE}sitemap.xml\n`)
console.log(`site: ${Object.keys(PAGES).length} pages → ${out}`)
