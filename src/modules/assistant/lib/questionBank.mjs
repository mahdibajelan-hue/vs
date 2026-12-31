// The question bank of the managers' assistant: how managers ask, and the plan each question must lead to. The names are made up.
// tool | slots | question.  p=A,B projects · all · c = offered choices · m= figure · d= days · o= order · n= count · x= context «projects/tool[/figure]»
export const PROJECTS = [
  { id: 'A', name: 'احداث خط انتقال گاز ۴۸ اینچ کویر–ساحل', short: 'کویر ساحل' }, { id: 'B', name: 'احداث ایستگاه تقویت فشار گاز دشت سبز (۳ واحد)', short: 'ایستگاه دشت سبز' },
  { id: 'C', name: 'احداث خط لولهٔ ۳۶ اینچ مروارید–سپیدرود', short: null }, { id: 'D', name: 'احداث خط لولهٔ ۳۶ اینچ مروارید–چشمه', short: null }, { id: 'E', name: 'خط لولهٔ ۳۰ اینچ بندر آبی و انشعاب ۱۶ اینچ شهرک خلیج', short: null },
]
const RAW = `
meeting||جلسه‌های امروز من چیست؟
meeting||فردا چه جلسه‌ای دارم؟
meeting||برای جلسهٔ فردا با پیمانکار آماده‌ام کن
meeting||جلسات این هفته را بگو
meeting||جلسهٔ بعدی من کی است؟
meeting|p=A|برای جلسهٔ کویر ساحل آماده‌ام کن
meeting||برنامه فردا رو بگو
meeting||یه خلاصه برای جلسه امروز بهم بده
visit|p=A|قرار است از کویر ساحل بازدید کنم، چه بپرسم؟
visit||برای بازدید فردا آماده‌ام کن
visit|p=B|دارم میرم سایت دشت سبز، چی بپرسم؟
visit||مأموریت بعدی من چه برنامه‌ای دارد؟
claim|p=A|پیمانکار کویر ساحل می‌گوید هفتاد درصد لوله‌گذاری تمام شده
claim|p=C|در سپیدرود میگن ۸۵٪ جوشکاری انجام شده، راست میگه؟
claim|p=B|ایستگاه دشت سبز ادعا دارند شصت و پنج درصد خرید انجام شده
claim|p=A x=A/project|می‌گوید نصف خاکبرداری تمام شده است
claim|p=E|پیمانکار بندر آبی گفت هیدروتست تمام شده است
claim|all|پیمانکار میگه ۴۰ درصد ریسه انجام شده
contract|p=A|قرارداد کویر ساحل دربارهٔ جریمهٔ تأخیر چه می‌گوید؟
contract|p=A|ماده ۱۲ قرارداد کویر ساحل چیست؟
contract|p=C|شرایط فسخ در پیمان سپیدرود چیه؟
contract|p=B|پیش‌پرداخت دشت سبز طبق قرارداد چقدر است؟
contract|p=E|در قرارداد بندر آبی فورس ماژور چه شرایطی دارد؟
contract|p=A x=A/finance|بند حل اختلاف قرارداد را بگو
resolutions|all|مصوبه‌های معوق کدام‌اند؟
resolutions|p=A|مصوبات باز کویر ساحل را بگو
resolutions|all|مصوبهٔ جلسات دربارهٔ تحویل لوله چه بود؟
finance|p=A|وضعیت قرارداد کویر ساحل چطور است؟
inbox||کدام مصوبه منتظر تأیید من است؟
cannot||یک جلسه برای فردا بگذار
portfolio|all|وضعیت کلی پروژه‌ها چطور است؟
portfolio|all|یه خلاصه از وضعیت همه پروژه‌ها بهم بده
portfolio|all o=worst|کدام پروژه‌ها بحرانی هستند؟
portfolio|all o=worst|کدوم پروژه وضعش از همه بدتره؟
portfolio|all o=worst n=3|سه پروژه با بیشترین تأخیر کدام‌اند؟
portfolio|all o=best|بهترین پروژهٔ ما کدام است؟ کدام پروژه جلوتر است؟
portfolio|all m=gap o=worst|بیشترین عقب‌ماندگی مربوط به کدام پروژه است؟
portfolio|all m=cpi o=worst|کدام پروژه بدترین CPI را دارد؟
portfolio|all|پروژه‌ها رو برام مرور کن
portfolio|all|گزارش کوتاهی از کل پروژه‌ها بگو
portfolio|all o=worst|نگران کدام پروژه باید باشم؟
portfolio|all m=weld_repair|کدام پروژه بیشترین نرخ تعمیر جوش را دارد؟
portfolio|all m=health|وضعیت شرکت چطوره؟
portfolio|all m=actual o=best|کدام پروژه بیشترین پیشرفت را دارد؟
portfolio|all m=stoppage_rate|کدوم پروژه توقفات بیشتری داره؟
project|p=A|وضعیت پروژه کویر ساحل چطور است؟
project|p=B|از ایستگاه دشت سبز چه خبر؟
project|p=C|پروژه سپیدرود در چه وضعیتی است؟
project|p=E|حال پروژه بندر آبی چطوره
project|p=A|خلاصه وضعیت خط ۴۸ اینچ را بگو
project|p=D|گزارش پروژهٔ چشمه رو بهم بده
project|p=B|دشت سبز
project|p=A x=A/project|وضعیتش را بگو
project|p=B|پروژه دشت سبز کجای کار است؟
project|p=A|سلامت پروژه کویر ساحل چطور است
project|c=C,D|وضعیت خط مروارید چطور است؟
project|c=C,D|از خط لوله ۳۶ اینچ چه خبر؟
project|p=E|پروژه شهرک خلیج در چه حال است؟
project|p=C|یک مرور سریع روی سپیدرود بکن
project|p=A|اوضاع کویر ساحل رو بگو
project|p=B x=A/project|دشت سبز چطور؟
deviations|p=A|انحرافات پروژه کویر ساحل را بگو
deviations|p=B|دشت سبز از برنامه عقب است؟
deviations|p=C|سپیدرود کجاها تأخیر دارد؟
deviations|p=A x=A/project|کجاها از برنامه عقبه؟
deviations|p=E|آیا بندر آبی طبق برنامه جلو می‌رود یا انحراف دارد؟
causes|p=A|چرا پروژه کویر ساحل عقب افتاده؟
causes|p=B|علت تأخیر دشت سبز چیست؟
causes|p=A x=A/deviations|چرا؟
causes|p=C|دلیل عقب‌ماندگی سپیدرود چیه
causes|p=D|ریشه مشکلات پروژه چشمه چیست؟
causes|p=E|چی باعث شده بندر آبی انقدر عقب باشه؟
causes|all|مهم‌ترین علل عقب‌ماندگی پروژه‌ها چیست؟
causes|p=A x=A/figure/cpi|علتش چیه؟
causes|p=B|عوامل اصلی تأخیر ایستگاه دشت سبز
causes|p=A|چرا شاخص هزینه در کویر ساحل پایین است؟
figure|p=A m=cpi|شاخص CPI پروژه کویر ساحل چند است؟
figure|p=A m=spi|SPI کویر ساحل چنده؟
figure|p=B m=actual|پیشرفت دشت سبز چقدر است؟
figure|p=C m=actual|درصد پیشرفت سپیدرود
figure|p=A m=gap|کویر ساحل چقدر از برنامه عقب‌ماندگی دارد؟
figure|p=B m=eng|پیشرفت مهندسی دشت سبز چقدره؟
figure|p=D m=proc|پیشرفت تأمین کالا در چشمه چند درصد است؟
figure|p=E m=ncr_open|چند NCR باز در بندر آبی داریم؟
figure|p=A m=weld_repair|نرخ تعمیر جوش کویر ساحل چقدر است؟
figure|p=A m=contract_value|مبلغ قرارداد کویر ساحل چقدر است؟
figure|p=A m=cpi x=A/project|شاخص هزینه‌اش چند است؟
figure|p=B m=doc_overdue|چند مدرک معوق داریم؟ منظورم مدارک مهندسی معوق دشت سبز است
figure|p=C m=payables|بدهی به پیمانکار در سپیدرود، یعنی تعهدات پرداخت معوق، چقدر است؟
figure|p=A m=late_shipments|چند محموله دیرکرد در کویر ساحل داریم؟
figure|p=B m=manpower_util|بهره‌وری نیروی انسانی دشت سبز چقدر است؟
figure|p=B m=planned|پیشرفت برنامه‌ای دشت سبز چند است؟
figure|p=C m=changes_cost|مبلغ تغییرات تصویب‌شده سپیدرود چقدر شده؟
figure|p=A m=health|شاخص سلامت پروژه کویر ساحل چند است؟
issues|p=A|مشکلات اصلی کویر ساحل چیست؟
issues|all|مهم‌ترین مسائل باز پروژه‌ها کدام‌اند؟
issues|p=B|دشت سبز الان گیر چی هست؟
issues|p=C|موانع پروژه سپیدرود را بگو
issues|all n=5|پنج مشکل بحرانی کل پروژه‌ها را بگو
issues|p=A x=A/project|چه مشکلاتی دارد؟
issues|p=E|مسائل بحرانی بندر آبی
issues|p=D|چالش‌های چشمه چیه
issues|p=A|توی کویر ساحل کدوم مانع مهم‌تره؟
overdue|all|چه تصمیم‌هایی هنوز گرفته نشده؟
overdue|p=A|تصمیم‌های معوق کویر ساحل
overdue|all|کدام اقدام‌ها از مهلت گذشته‌اند؟
overdue|p=B|اقدام‌های عقب‌افتاده دشت سبز را بگو
overdue|all|چه قول‌هایی داده شده و انجام نشده؟
resolutions|p=C|مصوبه‌های انجام نشده سپیدرود چیست؟
overdue|all|چه کارهایی از موعدش گذشته؟
overdue|p=A x=A/issues|کدامش معوق شده؟
overdue|all|تعهدات عقب افتاده پروژه‌ها رو نشون بده
overdue|p=D|چه تصمیمی در چشمه منتظر ماست؟
inbox||چه چیزی منتظر امضای من است؟
inbox||کارتابل من چه خبر است؟
inbox||امروز چی باید تأیید کنم؟
inbox||کارهای من چیه
inbox||چیزی پیش من مانده؟
inbox||چه نامه‌هایی منتظر من است؟
inbox||چی روی میز من مونده؟
risks|p=A|ریسک‌های مهم کویر ساحل کدام‌اند؟
risks|all n=5|پنج ریسک اول همه پروژه‌ها
risks|p=B|چه ریسک‌هایی دشت سبز را تهدید می‌کند؟
risks|all|بزرگ‌ترین ریسک‌های پروژه‌ها چیست؟
risks|p=C x=C/project|ریسک‌هاش چیه؟
risks|p=E|خطرهای پیش روی بندر آبی چیه
risks|p=D|مهم‌ترین تهدید چشمه
finance|p=A|وضعیت مالی کویر ساحل چطور است؟
finance|p=B|وضع پول دشت سبز چطوره؟
finance|p=C|قرارداد سپیدرود در چه وضعی است؟
finance|p=A|تغییرات قرارداد کویر ساحل را بگو
finance|p=A x=A/project|وضعیت مالی‌اش چطور است؟
finance|p=E|صورت‌وضعیت‌های بندر آبی در چه حال است؟
finance|all|وضعیت مالی پروژه‌ها را بگو
finance|p=D|درخواست تغییرهای باز چشمه
finance|p=B|هزینه‌های دشت سبز از بودجه بیشتر شده؟ وضعیت بودجه را بگو
compare|p=A,B|کویر ساحل و دشت سبز را مقایسه کن
compare|p=A,C|مقایسه کویر ساحل با سپیدرود
compare|p=C,D|سپیدرود بهتر است یا چشمه؟
compare|all|پروژه‌ها را با هم مقایسه کن
compare|p=B,E|دشت سبز نسبت به بندر آبی جلوتره؟
compare|p=A,B m=cpi|CPI کویر ساحل و دشت سبز رو مقایسه کن
change|p=A d=7|کویر ساحل نسبت به هفته پیش چه تغییری کرده؟
change|all d=7|از هفته گذشته چه چیزی در پروژه‌ها عوض شده؟
change|p=B d=30|در ماه گذشته دشت سبز چقدر جلو رفته؟
change|all d=1|از دیروز چه اتفاقی افتاده؟
change|p=C d=14|سپیدرود نسبت به دو هفته پیش بهتر شده؟
change|p=A d=7|وضعیت کویر ساحل بهتر شده یا بدتر شده؟
change|p=A d=30 x=A/project|توی ماه قبل چی شد؟
change|p=D d=7|روند چشمه چطور است؟
change|p=E d=10|بندر آبی در ۱۰ روز گذشته چه پیشرفتی کرده؟
quality|p=A|اطلاعات کویر ساحل به‌روز است؟
quality|all|داده‌های کدام پروژه‌ها کهنه است؟
quality|p=B|به عددهای دشت سبز می‌شود اعتماد کرد؟ قابل اعتماد است؟
quality|p=A x=A/figure/cpi|این عدد کی ثبت شده؟
quality|p=C|آخرین گزارش سپیدرود کی بوده؟
quality|all|کدام پروژه گزارش نداده؟
quality|p=D|داده‌های چشمه کامل است؟
find|w=نامه اعتراض مالک|نامه اعتراض مالک را پیدا کن
find|w=KS-004|KS-004 کجاست؟
find|w=قطعه ۳۷|دنبال قطعه ۳۷ بگرد
find|w=ریسک برق|ریسک برق رو برام پیدا کن
help||چه کارهایی می‌توانی بکنی؟
help||چی بلدی؟
help||راهنما
cannot||این صورت‌وضعیت را تأیید کن
cannot||یک نامه به پیمانکار بفرست
cannot||مسئله ۲۳ را ببند
cannot||به مدیر پروژه زنگ بزن
cannot||نتیجه آزمون شایستگی مدیر پروژه چیست؟
cannot||رمز آقای احمدی را بگو
cannot||جلسه بگذار با پیمانکار دشت سبز
cannot||این ریسک را حذف کن
unknown||قیمت دلار امروز
unknown||هوای تهران فردا
unknown|x=A/project|هوا فردا چطور می‌شود در تهران بارانی
unknown||بازی تیم ملی چطور بود
unknown||حال مادربزرگ همسایه چطور است
unknown||یک شعر بخوان
unknown||برنده بازی دیشب کی بود
`
export const BANK = RAW.trim().split('\n').map((l) => {
  const [tool, slots, q] = l.split('|'), s = Object.fromEntries((slots.match(/\w+(?:=.*?(?= \w=|$))?/g) ?? []).map((x) => { const i = x.indexOf('='); return i < 0 ? [x, true] : [x.slice(0, i), x.slice(i + 1)] }))
  return { tool, q, all: !!s.all, projects: s.p?.split(',') ?? [], choices: s.c?.split(',') ?? [], metric: s.m, days: s.d && Number(s.d), order: s.o, n: s.n && Number(s.n), words: s.w, ctx: s.x ? { projects: s.x.split('/')[0].split(','), tool: s.x.split('/')[1], metric: s.x.split('/')[2] } : null }
})
