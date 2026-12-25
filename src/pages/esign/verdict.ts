/** What the verification page says at the top, from everything it knows: the record, the file chosen, the QR code's own signature. */
import type { FileCheck, VerifyResult } from '../../lib/esign'

export type Verdict = 'unknown' | 'forged' | 'revoked' | 'genuine' | 'outdated' | 'altered' | 'copy' | 'paper' | 'matched' | 'mismatch' | 'wrong' | 'unsigned' | 'rejected' | 'registered' | 'damaged' | 'original'
export interface Known { r: VerifyResult; /** the chosen file: `ours` = it carries the marks of a file Farin wrote */ file?: (FileCheck & { ours: boolean }) | null; /** the signature inside the QR code; null = could not be checked here */ qr?: { ok: boolean | null; version: number; hash: string } | null; /** what the paper's holder answered: are the figures on it the same? */ said?: boolean | null }
export const VERDICT: Record<Verdict, { fa: string; tone: 'ok' | 'wait' | 'bad'; why: string }> = {
  genuine: { fa: 'اصل و معتبر', tone: 'ok', why: 'این فایل، بیت‌به‌بیت همان فایلی است که سامانه ثبت کرده و نسخهٔ جاری سند است.' },
  paper: { fa: 'شناسه درست است؛ خود برگه هنوز بررسی نشده', tone: 'wait', why: 'سندی با این شناسه در فرین ثبت است. اسکن، دستکاری متن یا ارقام برگه را نشان نمی‌دهد؛ ارقام را مقایسه کنید یا فایل PDF را بسنجید.' },
  matched: { fa: 'ارقام اصلی با سند ثبت‌شده یکی است', tone: 'ok', why: 'به گفتهٔ شما ارقام برگه با سابقهٔ سامانه یکی است. ردیف‌های جدول و متن سند جداگانه بررسی نشده‌اند؛ نتیجهٔ قطعی فقط با بررسی فایل PDF به دست می‌آید.' },
  mismatch: { fa: 'برگه با سند ثبت‌شده یکی نیست', tone: 'bad', why: 'QR اصل است، ولی ارقام برگه عوض شده‌اند. این برگه معتبر نیست؛ ارقام درست را پایین می‌بینید. موضوع را به صادرکنندهٔ سند خبر دهید.' },
  original: { fa: 'فایل اصلی و دست‌نخورده', tone: 'ok', why: 'این فایل، بیت‌به‌بیت همان فایلی است که در شناسنامهٔ اصالت ثبت شده است.' },
  outdated: { fa: 'اصل است، ولی نسخهٔ تازه دارد', tone: 'wait', why: 'این نسخه در زمان خود معتبر بوده و نسخهٔ دیگری جای آن را گرفته است.' },
  revoked: { fa: 'ابطال‌شده', tone: 'bad', why: 'این سند در فرین صادر شده، ولی دیگر اعتبار ندارد.' },
  altered: { fa: 'دستکاری‌شده', tone: 'bad', why: 'فایل نشانه‌های فایل فرین را دارد، ولی با نسخهٔ ثبت‌شده یکی نیست: پس از صدور تغییر کرده یا دوباره ذخیره شده است.' },
  copy: { fa: 'فایل اصلی نیست', tone: 'wait', why: 'این فایل اسکن، چاپ دوباره یا ساختگی است و خودش اصالت را ثابت نمی‌کند. QR روی آن را با دوربین بخوانید و ارقام را مقایسه کنید.' },
  forged: { fa: 'QR ساختگی است', tone: 'bad', why: 'امضای درون QR با کلید سامانه جور نیست؛ این QR را فرین نساخته یا محتوای آن عوض شده است.' },
  wrong: { fa: 'کد کنترل نادرست است', tone: 'bad', why: 'شناسه در فرین هست، ولی کد کنترل برگه به آن تعلق ندارد. کد را دوباره بررسی کنید؛ اگر درست وارد شده، برگه مشکوک است.' },
  unknown: { fa: 'شناسه در فرین ثبت نشده است', tone: 'bad', why: 'شناسه را دوباره بررسی کنید. سندی که اینجا پیدا نشود از فرین صادر نشده یا شناسهٔ آن نادرست است.' },
  unsigned: { fa: 'هنوز امضا نشده است', tone: 'wait', why: 'این سند در گردش امضاست و تا آخرین امضا اعتبار ندارد.' },
  rejected: { fa: 'برگشت داده شده است', tone: 'bad', why: 'این نسخه امضا نشد و اعتبار ندارد.' },
  registered: { fa: 'شناسه معتبر است', tone: 'wait', why: 'برای بررسی برگه، کد کنترل روی آن را وارد کنید یا QR را بخوانید. برای بررسی فایل، آن را انتخاب کنید.' },
  damaged: { fa: 'سابقهٔ سند ناسازگار است', tone: 'bad', why: 'محتوای ثبت‌شدهٔ این سند با هش خود یکی نیست. به مدیر سامانه خبر دهید.' },
}
export function verdictOf({ r, file, qr, said }: Known): Verdict {
  if (qr?.ok === false) return 'forged'
  if (!r.found) return 'unknown'
  const cur = r.versions?.find((v) => v.version === r.current_version)
  if (cur && !cur.intact) return 'damaged'
  if (file && !file.match) return file.ours ? 'altered' : 'copy'
  if (r.status === 'revoked') return 'revoked'
  if (file?.match) return (file.version ?? 0) < (r.current_version ?? 0) || r.status === 'superseded' ? 'outdated' : file.what === 'original' ? 'original' : 'genuine'
  if (r.wrong_check) return 'wrong'
  if (r.status === 'superseded' || (r.held_version && r.held_version < (r.current_version ?? 0))) return 'outdated'
  if (r.status === 'signing') return 'unsigned'
  if (r.status === 'rejected') return 'rejected'
  // the QR's signature speaks of a content other than the registered one
  if (qr?.ok && cur?.content_sha256 && !cur.content_sha256.startsWith(qr.hash)) return 'forged'
  return r.held_version || qr?.ok || (r.light && (r.level ?? 1) > 1) ? (said === true ? 'matched' : said === false ? 'mismatch' : 'paper') : 'registered'
}
