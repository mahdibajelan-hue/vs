/** Ready sentences of office letters, by what the letter wants. «…» is where the writer's own words go. */
export const PHRASES: [string, string[]][] = [
  ['درخواست', ['خواهشمند است دستور فرمایید … انجام و نتیجه به این شرکت اعلام شود.', 'خواهشمند است نظر خود را دربارهٔ … حداکثر تا تاریخ … اعلام فرمایید.', 'مقتضی است مدارک زیر برای بررسی ارسال شود:']],
  ['ارسال مدارک', ['به پیوست … برای بررسی و اعلام نظر ارسال می‌شود.', 'به پیوست … برای اطلاع و اقدام لازم ارسال می‌شود.', 'خواهشمند است دریافت مدارک پیوست را اعلام فرمایید.']],
  ['پاسخ موافق', ['با درخواست آن شرکت دربارهٔ … موافقت می‌شود.', 'با درخواست آن شرکت، مشروط به …، موافقت می‌شود.', 'موضوع بررسی شد و از نظر این شرکت بلامانع است.']],
  ['پاسخ منفی', ['پس از بررسی، با درخواست آن شرکت دربارهٔ … به دلیل … موافقت نمی‌شود.', 'مستندات ارسال‌شده برای تأیید کافی نیست؛ خواهشمند است … تکمیل و دوباره ارسال شود.']],
  ['پیگیری', ['با وجود نامهٔ قبلی، تا این تاریخ پاسخی دریافت نشده است.', 'با توجه به پایان مهلت اعلام‌شده، خواهشمند است وضعیت … را در اولین فرصت اعلام فرمایید.']],
  ['اخطار', ['با وجود پیگیری‌های انجام‌شده، تعهد آن شرکت دربارهٔ … تا این تاریخ انجام نشده است.', 'مقتضی است اقدام لازم حداکثر تا تاریخ … انجام و نتیجه به صورت مکتوب اعلام شود.', 'این شرکت حقوق قراردادی خود را در این خصوص محفوظ می‌دارد.']],
  ['دعوت', ['خواهشمند است نمایندهٔ تام‌الاختیار آن شرکت در جلسهٔ … در تاریخ … حضور یابد.']],
  ['قدردانی', ['بدین‌وسیله از همکاری و تلاش آن شرکت در … قدردانی می‌شود.']],
]
/** An older letter as the start of a new one: its words stay, its facts do not. Every date, code and figure becomes a blank, and a letter with a blank left asks before it is signed. */
export function blanks(text: string): string {
  const d = '0-9۰-۹'
  return text.split('\n').map((l) => {
    const [, mark, rest] = new RegExp(`^(\\s*[${d}]{1,2}[.)-]\\s+)?([\\s\\S]*)$`).exec(l)!
    return (mark ?? '') + rest.replace(new RegExp(`[${d}]{2,4}[/.-][${d}]{1,2}[/.-][${d}]{1,4}`, 'g'), '[تاریخ]').replace(new RegExp(`(?<![A-Za-z${d}])(?=[A-Za-z${d}/_-]*[${d}])[A-Za-z${d}]+(?:[/_-][A-Za-z${d}]+)+`, 'g'), '[شماره]').replace(new RegExp(`[${d}]+(?:[.,٫٬][${d}]+)*`, 'g'), '[عدد]')
  }).join('\n')
}
/** pairs of words changed one for one in the same sentence: what a careful editor's hand teaches */
export function swaps(before: string, after: string): { w: string; g: string }[] {
  const cut = (t: string) => t.split(/(?<=[.؟!])\s+|\n+/).map((s) => s.trim().split(/\s+/).map((w) => w.replace(/^[«(]+|[.،؛:؟!»)]+$/g, ''))), a = cut(before), b = cut(after), out: { w: string; g: string }[] = []
  for (const x of a) {
    if (b.some((y) => y.join(' ') === x.join(' '))) continue
    const y = b.find((z) => z.length === x.length && z.length > 3 && z.filter((w, i) => w !== x[i]).length <= Math.min(2, Math.floor(z.length / 4) + 1))
    if (y) y.forEach((w, i) => { if (w !== x[i] && x[i].length > 1 && w.length > 1 && !/[0-9۰-۹@]/.test(x[i] + w)) out.push({ w: x[i], g: w }) })
  }
  return out.slice(0, 10)
}
