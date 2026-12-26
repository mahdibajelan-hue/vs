import type { Wide } from '../lib/filmio'
import type { Plan } from './engine'
import type { Turned } from './letters'

/**
 * What a scan of a film must be like for the engine and the interpreter, in one place: the guide page writes these numbers,
 * the check before an upload measures against them. A radiograph is read through (transmitted light), not from its face.
 */
export const SCAN = {
  /** points per millimetre: what we ask for (50 µm), and the least that is still of use (100 µm) */ good: 20, least: 10,
  bits: 16, maxFileMb: 400, /** the original goes up in parts of this size, so a cut line costs one part only */ partMb: 40,
  /** longest side of the copy that is shown and read */ shown: 16000,
  accept: '.tif,.tiff,image/tiff,image/png,image/jpeg,image/webp', density: { from: 1.8, to: 4 },
}
export const um = (pxPerMm: number) => Math.round(1000 / pxPerMm)
export const dpi = (pxPerMm: number) => Math.round(pxPerMm * 25.4)

export type Mark = 'ok' | 'warn' | 'bad' | 'info'
export interface Check { k: string; label: string; mark: Mark; value: string; tip: string }
export interface ScanReport { checks: Check[]; mark: Mark; pxPerMm: number | null; turned: Turned }

const fa = (v: number, d = 0) => v.toLocaleString('fa-IR', { maximumFractionDigits: d })
/** `raw` as the scanner gave it (before the light is stretched); `plan` of the copy that is `k` times the raw size */
export function checkScan(o: { raw: Wide; name: string; bytes: number; dpi: number | null; plan: Plan | null; k: number; scanLines: number; turned: Turned }): ScanReport {
  const { raw, plan, k } = o, checks: Check[] = [], add = (key: string, label: string, mark: Mark, value: string, tip = '') => checks.push({ k: key, label, mark, value, tip })
  const byBelt = plan?.ruler ? plan.ruler.pxPerMm / k : null, ppm = byBelt ?? (o.dpi && o.dpi >= 72 ? o.dpi / 25.4 : null)
  if (ppm) add('size', 'دقت اسکن', ppm >= SCAN.good * 0.95 ? 'ok' : ppm >= SCAN.least * 0.95 ? 'warn' : 'bad', `${fa(um(ppm))} میکرون، ${fa(dpi(ppm))} dpi`, ppm >= SCAN.good * 0.95 ? '' : `برای ترک‌های مویی ${fa(um(SCAN.good))} میکرون (${fa(dpi(SCAN.good))} dpi) لازم است؛ کمینه ${fa(um(SCAN.least))} میکرون (${fa(dpi(SCAN.least))} dpi).`)
  else add('size', 'دقت اسکن', 'warn', 'نامعلوم', 'نه شماره‌های سربی پیدا شد و نه dpi در فایل بود؛ مقیاس را روی میز نور کالیبره کنید.')
  add('bits', 'عمق خاکستری', raw.bits === 16 ? 'ok' : 'warn', `${fa(raw.bits)} بیت`, raw.bits === 16 ? '' : 'اسکن ۱۶ بیتی خاکستری، جزئیات بخش‌های تیره و روشن را نگه می‌دارد.')
  const lossy = /\.(jpe?g|webp)$/i.test(o.name); add('format', 'قالب فایل', lossy ? 'warn' : 'ok', o.name.split('.').pop()!.toUpperCase(), lossy ? 'فشرده‌سازی JPG جزئیات ریز را پاک می‌کند؛ TIFF بگیرید.' : '')
  // light: what is cut off at either end inside the weld cannot be brought back
  const max = raw.bits === 16 ? 65535 : 255; let hi = 0, lo = 0, n = 0; const seen = new Uint8Array(raw.bits === 16 ? 4096 : 256)
  if (plan) { const b = plan.bead, H = raw.h, turned = b.turned, L = turned ? raw.h : raw.w, sx = Math.max(1, Math.floor(L / 3000))
    for (let u = Math.floor(L * 0.02); u < L * 0.98; u += sx) { const i = Math.min(b.top.length - 1, Math.floor((u * k) / b.block)), t = Math.floor(b.top[i] / k), e = Math.ceil(b.bottom[i] / k), st = Math.max(1, Math.floor((e - t) / 40)); for (let v = Math.max(0, t); v < Math.min(turned ? raw.w : H, e); v += st) { const q = turned ? raw.d[u * raw.w + v] : raw.d[v * raw.w + u]; n++; if (q >= max * 0.996) hi++; if (q <= max * 0.004) lo++; seen[raw.bits === 16 ? q >> 4 : q] = 1 } }
    const cut = Math.max(hi, lo) / Math.max(1, n), tones = seen.reduce((s, x) => s + x, 0)
    add('light', 'نور روی جوش', cut > 0.05 ? 'bad' : cut > 0.01 ? 'warn' : 'ok', cut > 0.01 ? `${fa(cut * 100)}٪ ${hi >= lo ? 'سفید بریده' : 'سیاه بریده'}` : 'کامل', cut > 0.01 ? `نور اسکنر را ${hi >= lo ? 'کم' : 'زیاد'} کنید و تصحیح خودکار رنگ و کنتراست را خاموش کنید.` : '')
    add('tones', 'پله‌های خاکستری روی جوش', tones >= 180 ? 'ok' : tones >= 70 ? 'warn' : 'bad', fa(tones), tones >= 180 ? '' : 'دامنهٔ نور کم است؛ اسکن در حالت فیلم (نور عبوری) و ۱۶ بیتی بگیرید.')
    add('belt', 'نوار شماره‌های سربی', plan.ruler ? 'ok' : 'warn', plan.ruler ? `${fa(plan.ruler.plates.length)} پلاک` : 'دیده نشد', plan.ruler ? '' : 'بدون نوار، مقیاس و جای عیب خودکار نیست؛ نوار اعداد باید کنار جوش و داخل کادر باشد.')
  } else add('bead', 'نوار جوش', 'bad', 'پیدا نشد', 'فیلم باید صاف و کامل داخل کادر باشد و جوش از یک سر تا سر دیگر دیده شود.')
  if (o.scanLines) add('lines', 'خط‌های سراسری', o.scanLines > 3 ? 'bad' : 'warn', `${fa(o.scanLines)} خط`, 'شیشه و غلتک اسکنر و دو روی فیلم را تمیز کنید؛ اگر خط روی خود فیلم است، خراش فیلم است.')
  add('way', 'جهت فیلم', o.turned ? 'warn' : 'ok', o.turned === 'both' ? 'وارونه (۱۸۰ درجه)' : o.turned === 'mirror' ? 'آینه‌ای' : o.turned === 'upside' ? 'آینه‌ای و وارونه' : 'درست', o.turned ? 'برنامه خودش آن را درست می‌کند.' : '')
  const mb = o.bytes / 1048576; add('bytes', 'حجم', mb > SCAN.maxFileMb ? 'bad' : 'ok', `${fa(mb, 1)} مگابایت`, mb > SCAN.maxFileMb ? `بیشتر از ${fa(SCAN.maxFileMb)} مگابایت پذیرفته نمی‌شود؛ فیلم را در دو تکه با چند سانتی‌متر هم‌پوشانی اسکن کنید.` : '')
  return { checks, mark: checks.some((c) => c.mark === 'bad') ? 'bad' : checks.some((c) => c.mark === 'warn') ? 'warn' : 'ok', pxPerMm: ppm, turned: o.turned }
}

/** size of a scan, for the calculator of the guide */
export function sizeOf(o: { odIn: number; films: number; widthMm: number; pxPerMm: number; bits: number; technique: 'panoramic' | 'dwsi' | 'dwdi' | 'swsi' }) {
  const lenMm = Math.round((Math.PI * o.odIn * 25.4) / Math.max(1, o.films)) + 50, w = Math.round(lenMm * o.pxPerMm), h = Math.round(o.widthMm * o.pxPerMm), mb = (w * h * o.bits) / 8 / 1048576
  return { lenMm, w, h, mb, fits: mb <= SCAN.maxFileMb, shownUm: Math.max(um(o.pxPerMm), Math.round((1000 * lenMm) / SCAN.shown)) }
}
