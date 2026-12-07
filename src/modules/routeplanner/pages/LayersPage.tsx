import { useEffect, useState } from 'react'
import { CheckCircle2, CircleDashed, MapPinned } from 'lucide-react'
import { useRplStore, type RplProject } from '../store/useRplStore'
import { fa } from '../../../lib/faNum'
import { latestOf, routesOf } from './shared'

type Meta = { built?: string; maxzoom?: number; bbox?: number[]; attribution?: string } | null

/**
 * The base part of «لایه‌ها»: what the map has today and where it comes from. The analysis layers of phase 2 are listed
 * with what they need; none of them is drawn or used before its data is loaded (nothing is shown as if it existed).
 */
export function LayersPage({ project }: { project: RplProject | null }) {
  const st = useRplStore()
  const [meta, setMeta] = useState<Meta | undefined>(undefined)
  useEffect(() => {
    fetch(new URL('/tiles/meta.json', window.location.origin).href, { cache: 'no-cache' })
      .then(async (r) => setMeta(r.ok && /json/.test(r.headers.get('content-type') ?? '') ? await r.json() : null))
      .catch(() => setMeta(null))
  }, [])
  const routes = project ? routesOf(st.routes, project.id) : st.routes
  const withVersion = routes.filter((r) => latestOf(st.versions, r.id)).length
  const cons = st.constraints.filter((c) => !c.removed_at && (!project || c.project_id === project.id))

  const have = [
    { name: 'نقشهٔ پایهٔ ایران', ok: !!meta, text: meta ? `OpenStreetMap (Protomaps)، میزبانی روی سرور فرین · ساخت ${meta.built ?? '—'} · بزرگ‌نمایی تا ${fa(meta.maxzoom ?? 14)}` : meta === undefined ? 'در حال بررسی…' : 'هنوز روی سرور نصب نشده است. مدیر سرور یک بار اجرا کند: bash /opt/farin-src/deploy/server/basemap-iran.sh' },
    { name: 'مسیرها و نسخه‌ها', ok: withVersion > 0, text: `${fa(withVersion)} مسیر با نسخه${project ? ` در «${project.name}»` : ''} · نسخه‌های قبلی با خط‌چین` },
    { name: 'نقاط شروع، پایان و تغییر جهت، نشانهٔ کیلومتر', ok: withVersion > 0, text: 'از هندسهٔ هر نسخه محاسبه می‌شود' },
    { name: 'قیود (نقاط اجباری و محدوده‌های ممنوعه)', ok: cons.length > 0, text: `${fa(cons.length)} قید فعال` },
    { name: 'مدل رقومی ارتفاع (پروفیل)', ok: true, text: 'Copernicus GLO-90 از طریق Open-Meteo (فاز اول)؛ میزبانی کاشی‌های Copernicus روی سرور در فاز دوم' },
  ]
  const later = [
    ['گسل‌های فعال', 'نقشهٔ گسل‌ها (سازمان زمین‌شناسی)'],
    ['کاربری اراضی و پوشش زمین', 'لایهٔ کاربری اراضی'],
    ['پهنه‌های سیلابی و آبراهه‌ها', 'دادهٔ سیلاب و شبکهٔ آبراهه'],
    ['مناطق حفاظت‌شده و حریم‌ها', 'لایهٔ مناطق چهارگانهٔ محیط زیست و حریم راه، راه‌آهن و خطوط موجود'],
    ['زمین‌شناسی و خاک', 'نقشهٔ زمین‌شناسی ۱:۱۰۰٬۰۰۰'],
  ]

  return (
    <>
      <section className="rpl-card">
        <div className="rpl-card-head"><b><MapPinned size={15} /> لایه‌های فعال</b></div>
        <ul className="rpl-layers">
          {have.map((l) => <li key={l.name} className={l.ok ? 'is-ok' : ''}>{l.ok ? <CheckCircle2 size={15} /> : <CircleDashed size={15} />}<span><b>{l.name}</b><small>{l.text}</small></span></li>)}
        </ul>
        <p className="rpl-meta">همهٔ مختصات در WGS84 (EPSG:4326) و همهٔ طول‌ها ژئودزیک روی بیضوی WGS84 است. روشن و خاموش کردن لایه‌ها از دکمهٔ «لایه‌ها» روی خود نقشه است.</p>
      </section>
      <section className="rpl-card">
        <div className="rpl-card-head"><b>لایه‌های تحلیلی (فاز دوم)</b></div>
        <p className="rpl-hint">این لایه‌ها برای تحلیل تقاطع‌ها لازم‌اند و داده‌شان باید از سازمان‌های مربوط تهیه شود. تا داده بارگذاری نشود، تحلیل آن لایه صریحاً «انجام نشده» اعلام می‌شود.</p>
        <ul className="rpl-layers">
          {later.map(([n, need]) => <li key={n}><CircleDashed size={15} /><span><b>{n}</b><small>دادهٔ لازم: {need}</small></span></li>)}
        </ul>
      </section>
    </>
  )
}
