import { useEffect, useMemo, useState } from 'react'
import { BookOpenCheck, Check, FileText, Film, GraduationCap, Loader2, Play, ScanLine, Trash2, Upload } from 'lucide-react'
import * as repo from '../repo'
import { useWqStore } from '../store/useWqStore'
import { aiSamples, currentJudge, taughtRows, trainFilms } from '../lib/aiSamples'
import { enough, NEED, type Metrics, type Weights } from '../film/judge'
import { dpi, SCAN, um } from '../film/scan'
import { fa, faDate } from '../lib/useQc'
import { FilmConvert, type Converted } from '../components/FilmConvert'
import { TrainDesk } from '../components/TrainDesk'

const TECH: [repo.TrainFilm['technique'], string][] = [['panoramic', 'پانورامیک (کرالر، منبع در مرکز لوله)'], ['dwsi', 'دو جداره، یک تصویر (گلدن ولد)'], ['dwdi', 'دو جداره، دو تصویر (بیضی، قطر کم)'], ['swsi', 'تک‌جداره، منبع بیرون']]
const pc = (v: number) => `${fa(v * 100)}٪`

/** «آموزش موتور تشخیص»: films with their paper reports go in, the engine learns from them, and says how it does on films it has not seen */
export function WqTrain({ onGuide }: { onGuide: () => void }) {
  const st = useWqStore(), pid = st.projectId!, can = st.caps.submit, boss = st.caps.configure
  const [films, setFilms] = useState<repo.TrainFilm[] | null>(null), [rows, setRows] = useState<repo.AiSample[]>([]), [models, setModels] = useState<repo.FilmModel[]>([]), [miss, setMiss] = useState(false)
  const [file, setFile] = useState<File[]>([]), [reps, setReps] = useState<File[]>([]), [conv, setConv] = useState(false), [share, setShare] = useState(0), [f, setF] = useState({ joint: '', tech: 'panoramic' as repo.TrainFilm['technique'], od: '', thk: '' }), [open, setOpen] = useState<repo.TrainFilm | null>(null), [learn, setLearn] = useState<number | null>(null), [noGl, setNoGl] = useState(false)
  const load = async () => { try { setFilms(await repo.loadTrainFilms()); setMiss(false) } catch { setFilms([]); setMiss(true) } void trainFilms(true); setRows(await aiSamples(true)); setModels(await repo.loadModels().catch(() => [])) }
  useEffect(() => { void load() }, [pid]) // eslint-disable-line react-hooks/exhaustive-deps
  const taught = useMemo(() => taughtRows(films ?? [], rows), [films, rows]), nFilms = new Set(taught.map((r) => r.film)).size, real = taught.filter((r) => r.real).length, ready = enough(taught), use = models.find((m) => m.active) ?? null, last = models[0]
  const num = (t: string) => { const v = Number(t.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.')); return v > 0 ? v : null }

  const store = async ([c]: Converted[]) => {
    let id = ''; const joint = f.joint.trim() || c.letters?.fields.joint || '', od = num(f.od) ?? num(c.letters?.fields.od ?? ''), ok = await st.run('فیلم آموزشی بارگذاری شد', async () => {
      const dir = 'train', display = await repo.uploadFile(pid, dir, c.display, c.displayName), path = c.keepOriginal ? await repo.uploadOriginal(pid, dir, c.original, setShare) : display, reports: { path: string; name: string }[] = []
      for (const r of reps) { if (r.size > 25 * 1048576) throw new Error(`گزارش «${r.name}» بزرگ‌تر از ۲۵ مگابایت است.`); reports.push({ path: await repo.uploadFile(pid, dir, r, r.name), name: r.name }) }
      id = await repo.addTrainFilm({ project_id: pid, title: c.original.name, joint, technique: f.tech, od_mm: od ? od * 25.4 : null, thk_mm: num(f.thk), path, display_path: display, file_name: c.original.name, width: c.width, height: c.height, px_per_mm: c.pxPerMm, reports, letters: c.letters, scan: c.scan, by_name: st.me() })
    })
    setConv(false); setShare(0); if (!ok) return; setFile([]); setReps([]); setF({ ...f, joint: '' }); const l = await repo.loadTrainFilms(); setFilms(l); setOpen(l.find((x) => x.id === id) ?? null)
  }
  const teachNow = () => {
    setLearn(0); const w = new Worker(new URL('../film/judge.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ share?: number; done?: { weights: Weights; metrics: Metrics }; error?: string }>) => {
      if (e.data.share != null) { setLearn(e.data.share); return } w.terminate(); setLearn(null); const d = e.data.done; if (!d) { void st.run('', async () => { throw new Error('آموزش ناتمام ماند؛ دوباره اجرا کنید.') }); return }
      void st.run(d.metrics.better ? 'شبکهٔ تازه بهتر بود و فعال شد' : 'شبکهٔ تازه از موتور فعلی بهتر نبود و فعال نشد', async () => { const id = await repo.addModel({ project_id: pid, weights: d.weights, metrics: d.metrics, films: d.metrics.films, samples: taught.length, by_name: st.me() }); if (d.metrics.better) await repo.useModel(pid, id) }).then(() => { void currentJudge(true); void load() })
    }
    w.onerror = () => { w.terminate(); setLearn(null) }; w.postMessage(taught)
  }
  const pick = (id: string | null) => void st.run(id ? 'این نسخه فعال شد' : 'موتور بدون شبکه کار می‌کند', () => repo.useModel(pid, id)).then(() => { void currentJudge(true); void load() })

  if (miss) return <p className="ps-hint is-warn">جدول‌های آموزش هنوز در پایگاه داده ساخته نشده‌اند (supabase/weldqc/011_training.sql).</p>
  return (
    <div className="tr">
      {can && <section className="wq-card tr-new"><header className="wq-card-head"><Upload size={16} aria-hidden /><h3>فیلم تازه با گزارش کاغذی‌اش</h3><button type="button" className="ps-link wq-head-link" onClick={onGuide}><BookOpenCheck size={14} aria-hidden /> فیلم را چطور اسکن کنم؟</button></header>
        <div className="tr-drops">
          <label className="wq-drop"><Film size={20} aria-hidden /><span>{file[0]?.name ?? 'اسکن فیلم رادیوگرافی'}</span><small>TIFF خاکستری ۱۶ بیتی، {fa(um(SCAN.good))} میکرون ({fa(dpi(SCAN.good))} dpi)، تا {fa(SCAN.maxFileMb)} مگابایت</small><input type="file" accept={SCAN.accept} onChange={(e) => setFile([...(e.target.files ?? [])].slice(0, 1))} /></label>
          <label className="wq-drop"><FileText size={20} aria-hidden /><span>{reps.length ? reps.map((r) => r.name).join('، ') : 'اسکن گزارش تفسیر'}</span><small>PDF یا JPG، ۳۰۰ dpi، هر فایل تا ۲۵ مگابایت</small><input type="file" accept="application/pdf,image/jpeg,image/png" multiple onChange={(e) => setReps([...(e.target.files ?? [])].slice(0, 4))} /></label>
        </div>
        <div className="wq-form is-row">
          <label><span>شمارهٔ سرجوش</span><input value={f.joint} dir="ltr" onChange={(e) => setF({ ...f, joint: e.target.value })} placeholder="از حروف سربی" /></label>
          <label className="is-grow"><span>روش پرتونگاری</span><select value={f.tech} onChange={(e) => setF({ ...f, tech: e.target.value as typeof f.tech })}>{TECH.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label><span>قطر (اینچ)</span><input inputMode="decimal" value={f.od} onChange={(e) => setF({ ...f, od: e.target.value })} placeholder="از حروف سربی" /></label>
          <label><span>ضخامت (mm)</span><input inputMode="decimal" value={f.thk} onChange={(e) => setF({ ...f, thk: e.target.value })} /></label>
          <button type="button" className="ps-btn is-primary" disabled={!file.length} onClick={() => setConv(true)}><ScanLine size={14} aria-hidden /> کنترل اسکن و بارگذاری</button>
        </div>
        {f.tech === 'dwdi' && <p className="ps-hint is-warn">در تصویر بیضی دو جداره، دو نوار جوش روی فیلم است و موتور فعلی برای یک نوار ساخته شده است. این فیلم‌ها را بارگذاری کنید ولی انتظار تشخیص خودکار نداشته باشید.</p>}
        {!reps.length && file.length > 0 && <p className="ps-meta">بدون گزارش هم می‌شود؛ ردیف‌ها را خودتان روی میز آموزش وارد می‌کنید.</p>}
      </section>}

      <section className="wq-card tr-engine"><header className="wq-card-head"><GraduationCap size={16} aria-hidden /><h3>شبکهٔ تشخیص خودمان</h3><span className={`wq-learn ${use ? 'is-on' : ''}`}>{use ? 'فعال' : ready ? 'آمادهٔ آموزش' : 'در حال جمع‌شدن فیلم'}</span></header>
        <div className="tr-need">{([['فیلم', nFilms, NEED.films], ['عیب واقعی', real, NEED.real], ['هشدار کاذب', taught.length - real, NEED.false]] as const).map(([l, v, n]) => <div key={l} data-full={v >= n || undefined}><span>{l}</span><b>{fa(v)}<small> از {fa(n)}</small></b><i><em style={{ transform: `scaleX(${Math.min(1, v / n)})` }} /></i></div>)}</div>
        {use && <Score m={use.metrics} />}
        {!use && last && <><p className="ps-meta">آخرین آموزش از موتور بدون شبکه بهتر نشد و کنار گذاشته شد. با فیلم‌های بیشتر دوباره آموزش دهید.</p><Score m={last.metrics} /></>}
        <p className="ps-meta">این عددها کمینه برای شروع است؛ نتیجهٔ قابل اعتماد از حدود ۱۰۰ فیلم به بالا به دست می‌آید. کارنامه همیشه روی فیلم‌هایی است که شبکه ندیده، و شبکه‌ای که بهتر نباشد فعال نمی‌شود. تصمیم نهایی با مفسر است.</p>
        <div className="wq-form-actions">{boss && <button type="button" className="ps-btn is-primary" disabled={!ready || learn != null} onClick={teachNow}>{learn != null ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Play size={14} aria-hidden />} {learn != null ? `در حال یادگیری ${fa(learn * 100)}٪` : use ? 'آموزش دوباره با همهٔ فیلم‌ها' : 'شروع آموزش'}</button>}{boss && use && <button type="button" className="ps-btn is-ghost" onClick={() => pick(null)}>خاموش کردن شبکه</button>}{!boss && <span className="ps-meta">اجرای آموزش با دسترسی پیکربندی ماژول کنترل کیفیت ممکن است.</span>}</div>
        {models.length > 1 && <details className="tr-old"><summary>نسخه‌های قبلی ({fa(models.length)})</summary><ul>{models.map((m) => <li key={m.id}><span>{faDate(m.at)}، {fa(m.films)} فیلم، {fa(m.samples)} نمونه</span><span>یافته {pc(m.metrics.net.kept)}، هشدار کاذب {fa(m.metrics.net.alarms, 1)} در فیلم</span>{m.active ? <b><Check size={14} aria-hidden /> فعال</b> : boss && <button type="button" className="ps-link" onClick={() => pick(m.id)}>فعال کن</button>}</li>)}</ul></details>}
      </section>

      <section className="wq-card"><header className="wq-card-head"><Film size={16} aria-hidden /><h3>فیلم‌های آموزشی</h3>{films && films.length > 0 && <span className="ps-meta">{fa(films.filter((x) => x.status === 'ready').length)} از {fa(films.length)} تأییدشده</span>}</header>
        {!films ? <p className="ps-loading"><Loader2 size={16} className="animate-spin" aria-hidden /> بارگذاری…</p> : !films.length ? <p className="ps-hint">هنوز فیلمی برای آموزش بارگذاری نشده است. از فیلم‌هایی شروع کنید که در گزارش آن‌ها ترک، نفوذ ناقص یا بریدگی کناره نوشته شده است؛ فیلم‌های بی‌عیب هم لازم‌اند.</p>
          : <ul className="tr-films">{films.map((x) => <li key={x.id} data-ready={x.status === 'ready' || undefined}><button type="button" className="tr-open" onClick={() => setOpen(x)}><b>{x.joint ? `سرجوش ${x.joint}` : x.fileName}</b><small>{TECH.find(([k]) => k === x.technique)?.[1].split(' (')[0]}{x.odMm ? `، ${fa(x.odMm / 25.4, 1)} اینچ` : ''}، {faDate(x.at)}</small></button>
            <span className="tr-state">{x.status === 'ready' ? <><Check size={14} aria-hidden /> {fa(x.samples.filter((q) => q.real).length)} عیب و {fa(x.samples.filter((q) => !q.real).length)} هشدار کاذب یاد گرفته شد</> : x.rows.length ? `پیش‌نویس با ${fa(x.rows.length)} ردیف` : 'منتظر تطبیق با گزارش'}</span>
            {x.scan && <span className={`tr-scan is-${x.scan.mark}`}>{x.scan.mark === 'ok' ? 'اسکن خوب' : x.scan.mark === 'warn' ? 'اسکن قابل استفاده' : 'اسکن ضعیف'}</span>}
            {can && x.projectId === pid && <button type="button" className="ps-x" aria-label={`کنار گذاشتن فیلم ${x.joint || x.fileName}`} title="کنار گذاشتن از آموزش" onClick={() => { if (window.confirm('این فیلم از آموزش کنار گذاشته شود؟')) void st.run('فیلم کنار گذاشته شد', () => repo.updateTrainFilm(x.id, { removed_at: new Date().toISOString() })).then(load) }}><Trash2 size={15} aria-hidden /></button>}</li>)}</ul>}
        {noGl && <p className="ps-hint is-warn">میز آموزش به رایانه‌ای با کارت گرافیک فعال نیاز دارد؛ در این مرورگر WebGL خاموش است.</p>}
      </section>
      {conv && <FilmConvert files={file} onCancel={() => setConv(false)} onDone={store} share={share} />}
      {open && <TrainDesk key={open.id} film={open} onClose={() => { setOpen(null); void load() }} onDone={() => { setOpen(null); void load() }} onNoLight={() => { setOpen(null); setNoGl(true) }} />}
    </div>
  )
}
function Score({ m }: { m: Metrics }) {
  return <div className="tr-score"><table><thead><tr><th>روی فیلم‌های دیده‌نشده</th><th>موتور بدون شبکه</th><th>با شبکهٔ خودمان</th></tr></thead><tbody><tr><th>عیب‌های پیداشده</th><td>{pc(m.engine.kept)}</td><td><b>{pc(m.net.kept)}</b></td></tr><tr><th>هشدار کاذب در هر فیلم</th><td>{fa(m.engine.alarms, 1)}</td><td><b>{fa(m.net.alarms, 1)}</b></td></tr></tbody></table><small>{fa(m.films)} فیلم، {fa(m.real)} عیب واقعی و {fa(m.false)} هشدار کاذب</small></div>
}
