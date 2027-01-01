// The public site's only script: menu, scroll story, message demo, copy buttons. It sends nothing anywhere.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)]
const fa = (x) => String(x).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])
const esc = (s) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])
const ic = (n) => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`
const nb = (s) => s.replace(/(\w)-(?=\d)/g, '$1\u2011')

const burger = $('.burger'), sheet = $('.sheet')
const menu = (on) => { document.body.classList.toggle('lock', on); burger.setAttribute('aria-expanded', on); sheet.inert = !on }
menu(false)
burger.onclick = () => menu(!document.body.classList.contains('lock'))
sheet.onclick = (e) => e.target.closest('a') && menu(false)
addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('lock')) { menu(false); burger.focus() } })

const ro = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target) } }), { rootMargin: '0px 0px -10% 0px' })
$$('.rv').forEach((s) => ro.observe(s))

if ($('#stage')) {
  const fr = $$('.fr'), st = $$('.stp'), rail = $('.rail')
  const at = (n) => { fr.forEach((f, i) => f.classList.toggle('on', i <= n)); rail.style.setProperty('--p', (n + 1) / st.length) }
  at(0)
  const so = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && at(st.indexOf(e.target))), { rootMargin: '-50% 0px -49% 0px' })
  st.forEach((s) => so.observe(s))
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('.cp'); if (!b) return
  const text = $('.code', b.parentElement).textContent, s = $('span', b)
  let ok = true
  try { await navigator.clipboard.writeText(text) } catch { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); ok = document.execCommand('copy'); a.remove() }
  s.textContent = ok ? 'کپی شد' : 'کپی نشد؛ متن را انتخاب کنید'; setTimeout(() => { s.textContent = 'کپی متن قالب' }, 1800)
})

const data = $('#site-data') && JSON.parse($('#site-data').textContent)
const make = (s, v) => (s.bale || data.texts[s.t]).replace(/#(\w+)#/g, (m, k) => v[k] ?? m)
const via = (s) => (s.bale ? 'پیام‌رسان بله' : 'پیامک')
if ($('#live')) {
  const bs = $$('#ev button')
  const live = (i) => { const s = data.scenarios[i]; bs.forEach((b, j) => b.setAttribute('aria-pressed', i === j)); $('#live').innerHTML = `<div class="sms pop"><b>${ic('chat-circle-text')}${via(s)}</b>${esc(nb(make(s, Object.fromEntries(Object.entries(s.f).map(([k, [, d]]) => [k, d])))))}</div>` }
  bs.forEach((b, i) => { b.onclick = () => live(i) })
}
if ($('#st')) {
  const bs = $$('#scs button'); let cur = 0
  // the same limit the system keeps: a value of a template is at most 25 characters
  const cut = (s) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > 25 ? `${s.slice(0, 24).trimEnd()}…` : s }
  const run = () => {
    const s = data.scenarios[cur], v = Object.fromEntries($$('#flds input').map((i) => [i.name, cut(i.value) || '—'])), out = make(s, v), n = out.length, p = n <= 70 ? 1 : Math.ceil(n / 67)
    $('#st').innerHTML = [
      ['flow-arrow', 'ثبت رویداد آزمایشی', `<div>${s.ev}.</div>`],
      ['user-focus', 'تشخیص مخاطب', `<div>${s.who}.</div>`],
      ['scroll', 'انتخاب قالب', s.bale ? '<div>کانال این رویداد <b>پیام‌رسان بله</b> است؛ فرین برای مأموریت قالب پیامکی ندارد. متن روبه‌رو کوتاه‌شدهٔ نمایشی است.</div>' : `<div>قالب <span class="id">${s.t}</span>${s.on ? '؛ به شرط آنکه مدیر سامانه پیامک این رویداد را روشن کرده باشد' : ''}.</div>`],
      ['signature', 'جایگزینی متغیرها', `<div class="code">${Object.entries(v).map(([k, x]) => `<mark>#${k}#</mark> ← ${esc(x)}`).join('\n')}</div>`],
      ['chat-circle-text', 'تولید متن پیام', `<div>${fa(n)} نویسه${s.bale ? '' : `، ${fa(p)} بخش پیامک فارسی`}.</div>`],
      ['check', 'نتیجهٔ فرضی ارسال', '<div><b>هیچ پیامی فرستاده نشد.</b> در سامانهٔ واقعی، نتیجهٔ ارسال در سابقه ثبت می‌شود.</div>'],
    ].map(([i, h, b]) => `<li>${ic(i)}<h3>${h}</h3>${b}</li>`).join('')
    $('#out').textContent = nb(out); $('#via').textContent = `${via(s)}، نمونهٔ نمایشی`
    $('#cnt').textContent = s.bale ? '' : 'پیامک فارسی: ۷۰ نویسه در یک بخش، و ۶۷ نویسه در هر بخش وقتی بیش از یکی باشد.'
  }
  const pick = (i) => {
    cur = i; bs.forEach((b, j) => b.setAttribute('aria-pressed', i === j))
    $('#flds').innerHTML = Object.entries(data.scenarios[i].f).map(([k, [l, d]]) => `<label>${l}<input name="${k}" value="${d}" maxlength="60" autocomplete="off"></label>`).join('')
    $$('#flds input').forEach((x) => { x.oninput = run }); run()
  }
  bs.forEach((b, j) => { b.onclick = () => pick(j) }); pick(0)
}
