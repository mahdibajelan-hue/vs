import { useState } from 'react'
import { Calculator, CircleCheck, CircleX, FileText, Printer, Radiation, ScanLine } from 'lucide-react'
import { dpi, SCAN, sizeOf, um } from '../film/scan'
import { fa } from '../lib/useQc'

const NEEDS: [string, string, string][] = [
  ['دستگاه', 'اسکنر مخصوص فیلم رادیوگرافی صنعتی با نور عبوری', 'اسکنر اداری از روی سطح بازتاب می‌گیرد و فیلم را سیاه می‌بیند؛ عکس موبایل هم کافی نیست.'],
  ['دامنهٔ تیرگی دستگاه', 'دست‌کم ۴ (بهتر: ۴٫۵ یا بیشتر)', `فیلم قابل تفسیر تیرگی ${fa(SCAN.density.from, 1)} تا ${fa(SCAN.density.to)} دارد؛ دستگاه باید تا تیره‌ترین بخش آن را ببیند.`],
  ['دقت', `${fa(um(SCAN.good))} میکرون (${fa(dpi(SCAN.good))} dpi)؛ کمینه ${fa(um(SCAN.least))} میکرون (${fa(dpi(SCAN.least))} dpi)`, 'دقت واقعی اپتیکی، نه درون‌یابی‌شده. ترک مویی در دقت پایین دیده نمی‌شود.'],
  ['رنگ', 'خاکستری ۱۶ بیتی (کمینه ۱۲ بیت داده)', 'رنگی یا سیاه‌وسفید یک‌بیتی نگیرید.'],
  ['قالب', 'TIFF بدون فشرده‌سازی یا با فشرده‌سازی LZW', 'JPG و PNG هم پذیرفته می‌شود، ولی JPG جزئیات ریز را پاک می‌کند.'],
  ['حجم', `هر فایل تا ${fa(SCAN.maxFileMb)} مگابایت`, `فایل بزرگ خودکار بدون افت فشرده و در تکه‌های ${fa(SCAN.partMb)} مگابایتی فرستاده می‌شود؛ اگر اینترنت یک لحظه قطع شود، همان تکه دوباره می‌رود.`],
  ['تنظیم‌های خودکار', 'خاموش: تیزکردن، حذف گردوغبار، کنتراست و رنگ خودکار', 'این‌ها لبهٔ عیب را عوض می‌کنند. بهبود تصویر را خود برنامه برگشت‌پذیر انجام می‌دهد.'],
  ['کادر', 'یک فیلم در هر فایل، سراسر جوش و نوار اعداد و حروف سربی داخل کادر', 'فیلم صاف و بی‌موج؛ لبه‌ها بریده نشود.'],
]
const DO = ['شیشه و غلتک اسکنر و دو روی فیلم را با پارچهٔ بی‌پرز و دستکش نخی تمیز کنید.', 'فیلم را طوری بگذارید که حروف سربی از چپ به راست خوانده شود.', 'نور را چنان تنظیم کنید که روشن‌ترین جای جوش سفید کامل نشود.', 'یک اسکن آزمایشی بگیرید و پیش از بقیه، «کنترل اسکن» برنامه را ببینید.']
const DONT = ['عکس گرفتن از فیلم روی نگاتوسکوپ با موبایل', 'اسکن در حالت سند یا عکس بازتابی', 'کم‌کردن حجم با JPG یا فرستادن از پیام‌رسان', 'چسباندن دو فیلم در یک تصویر']

/** «راهنمای اسکن فیلم»: what to scan with, how, and what the program accepts. The numbers are those of film/scan.ts, against which every upload is checked */
export function WqScan() {
  const [c, setC] = useState({ odIn: 56, films: 2, widthMm: 100, um: um(SCAN.good), bits: 16 }), s = sizeOf({ ...c, pxPerMm: 1000 / c.um, technique: 'panoramic' })
  const num = (k: keyof typeof c, label: string, min: number, max: number) => <label><span>{label}</span><input type="number" min={min} max={max} value={c[k]} onChange={(e) => setC({ ...c, [k]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })} /></label>
  return (
    <div className="sg">
      <section className="wq-card sg-head"><div><h2>فیلم را چطور اسکن کنیم؟</h2><p>فیلم رادیوگرافی را با نور عبوری، خاکستری ۱۶ بیتی و دقت {fa(um(SCAN.good))} میکرون اسکن و به‌صورت TIFF ذخیره کنید. هنگام بارگذاری، برنامه همین موارد را خودش می‌سنجد و می‌گوید چه چیزی کم است.</p></div>
        <dl><div><dt>دقت</dt><dd>{fa(um(SCAN.good))}<small>میکرون</small></dd></div><div><dt>خاکستری</dt><dd>{fa(SCAN.bits)}<small>بیت</small></dd></div><div><dt>قالب</dt><dd dir="ltr">TIFF</dd></div><div><dt>بیشترین حجم</dt><dd>{fa(SCAN.maxFileMb)}<small>مگابایت</small></dd></div></dl>
        <button type="button" className="ps-btn no-print" onClick={() => window.print()}><Printer size={14} aria-hidden /> چاپ برای پیمانکار NDT</button></section>
      <section className="wq-card"><header className="wq-card-head"><ScanLine size={16} aria-hidden /><h3>حداقل‌های اسکن</h3></header>
        <div className="wq-tbl-wrap"><table className="wq-tbl sg-tbl"><tbody>{NEEDS.map(([a, b, t]) => <tr key={a}><th scope="row">{a}</th><td><b>{b}</b></td><td>{t}</td></tr>)}</tbody></table></div>
        <p className="ps-meta">این حدها نیاز این سامانه است. اگر نسخهٔ دیجیتال باید جای فیلم را در مدارک پروژه بگیرد، دستگاه باید طبق ISO 14096 صلاحیت‌سنجی شده باشد (کلاس DS برای بایگانی، DB و DA برای تحلیل، با نگه‌داشتن فیلم) و اندازهٔ نقطه از جدول همان استاندارد برای منبع شما (Ir-192، Se-75 یا پرتو ایکس) تأیید شود.</p></section>
      <section className="wq-card no-print"><header className="wq-card-head"><Calculator size={16} aria-hidden /><h3>حجم فایل شما چقدر می‌شود؟</h3></header>
        <div className="wq-form is-row">{num('odIn', 'قطر لوله (اینچ)', 2, 60)}{num('films', 'تعداد فیلم دور لوله', 1, 20)}{num('widthMm', 'عرض فیلم (mm)', 40, 400)}{num('um', 'دقت (میکرون)', 15, 250)}<label><span>خاکستری</span><select value={c.bits} onChange={(e) => setC({ ...c, bits: +e.target.value })}><option value={16}>۱۶ بیت</option><option value={8}>۸ بیت</option></select></label></div>
        <p className="sg-size" data-fits={s.fits || undefined}><b>{fa(s.mb)} مگابایت</b> برای هر فیلم {fa(s.lenMm / 10)} سانتی‌متری، {fa(s.w)} در {fa(s.h)} نقطه. {s.fits ? 'پذیرفته می‌شود.' : `بیشتر از ${fa(SCAN.maxFileMb)} مگابایت است؛ فیلم را در دو تکه با هم‌پوشانی ۵ سانتی‌متر اسکن کنید.`}</p>
        <p className="ps-meta">روی میز نور، بلندترین ضلع تا {fa(SCAN.shown)} نقطه نشان داده می‌شود؛ برای این فیلم یعنی {fa(s.shownUm)} میکرون. فایل اصلی کامل نگه داشته می‌شود. برای دیدن ترک‌های بسیار ریز، فیلم بلند را در دو یا سه تکه اسکن کنید.</p></section>
      <div className="sg-two">
        <section className="wq-card"><header className="wq-card-head"><CircleCheck size={16} aria-hidden /><h3>انجام دهید</h3></header><ul className="sg-list is-do">{DO.map((x) => <li key={x}>{x}</li>)}</ul></section>
        <section className="wq-card"><header className="wq-card-head"><CircleX size={16} aria-hidden /><h3>انجام ندهید</h3></header><ul className="sg-list is-dont">{DONT.map((x) => <li key={x}>{x}</li>)}</ul></section>
      </div>
      <section className="wq-card"><header className="wq-card-head"><Radiation size={16} aria-hidden /><h3>روش پرتونگاری چه فرقی می‌کند؟</h3></header>
        <dl className="sg-tech"><div><dt>پانورامیک با کرالر</dt><dd>منبع در مرکز لوله است و همهٔ محیط با یک تابش گرفته می‌شود. فیلم بلند است؛ نوار اعداد باید از صفر و پیوسته دور لوله باشد تا جای هر عیب به سانتی‌متر و ساعت خوانده شود. بهترین حالت برای موتور تشخیص همین است.</dd></div>
          <div><dt>دو جداره، یک تصویر (گلدن ولد)</dt><dd>پرتو از دو دیواره می‌گذرد و فقط جوش سمت فیلم تفسیر می‌شود؛ چند تابش دور لوله لازم است. هر فیلم را جدا اسکن کنید و شروع آن را روی نوار بنویسید. تصویر کم‌کنتراست‌تر است؛ ۱۶ بیت اینجا مهم‌تر است.</dd></div>
          <div><dt>دو جداره، دو تصویر (بیضی، قطر کم)</dt><dd>دو نیمهٔ جوش روی یک فیلم می‌افتد. بارگذاری و اندازه‌گیری دستی ممکن است، ولی تشخیص خودکار فعلاً برای یک نوار جوش ساخته شده است.</dd></div></dl></section>
      <section className="wq-card"><header className="wq-card-head"><ScanLine size={16} aria-hidden /><h3>هنگام خرید یا اجارهٔ اسکنر چه بپرسیم؟</h3></header>
        <ul className="sg-list"><li>بیشترین تیرگی قابل خواندن (Dmax) چقدر است؟</li><li>بلندترین و پهن‌ترین فیلمی که می‌گیرد چقدر است؟ برای فیلم رول، دستگاه غلتکی لازم است؛ بعضی مدل‌ها فقط تا حدود ۱۳۰ سانتی‌متر می‌گیرند.</li><li>دقت اپتیکی واقعی و عمق بیت خروجی TIFF چیست؟</li><li>گواهی ISO 14096 با کدام کلاس و کدام اندازهٔ نقطه دارد؟</li></ul>
        <p className="ps-meta">نمونهٔ دستگاه‌های این رده در بازار: Array 2905 HD، سری NDT PRO از VIDAR، Microtek NDT-2000، FS50B از Waygate و Kowoscan X50. این‌ها توصیهٔ خرید نیست؛ مشخصات هر مدل را از برگهٔ سازنده بگیرید و پیش از قرارداد، یک فیلم خودتان را آزمایشی اسکن و همین‌جا بارگذاری کنید.</p></section>
      <section className="wq-card"><header className="wq-card-head"><FileText size={16} aria-hidden /><h3>گزارش کاغذی</h3></header><p>گزارش تفسیر را ۳۰۰ dpi، خاکستری یا رنگی، به‌صورت PDF یا JPG اسکن کنید (هر فایل تا ۲۵ مگابایت). شمارهٔ سرجوش، کد عیب، جای عیب روی نوار (سانتی‌متر)، طول و نتیجه باید خوانا باشد؛ همین پنج مورد به موتور یاد داده می‌شود.</p></section>
    </div>
  )
}
