import { useEffect, useMemo, type CSSProperties } from 'react'
import { ArrowLeft, ClipboardList, Radar, Siren, FileWarning, Flame, Gauge, PaintRoller, ScanSearch, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useWqStore } from '../store/useWqStore'
import { useQc, fa } from '../lib/useQc'
import { useTestingStore } from '../../testing/store/useTestingStore'
import { coveredKm } from '../../testing/lib/htCore'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { isQcRelated } from '../../execution/lib/formCatalog'
import { useCapa } from '../lib/useCapa'
import { todayTehran } from '../../../lib/today'
import { ESCALATE_FA } from '../lib/capa'
import type { QcTab } from '../WeldQcApp'

const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0)
interface Tile { tab: QcTab; icon: LucideIcon; color: string; title: string; big: string; unit: string; lines: [string, string][]; warn?: string }

/** میز کیفیت — one view of every quality stream of the project; each tile opens its own area. */
export function QcHome({ projectId, onGo }: { projectId: string; onGo: (t: QcTab) => void }) {
  const wq = useWqStore()
  const qc = useQc()
  const ht = useTestingStore()
  const epc = useEpcStore()
  const ex = useExecutionStore()
  const capa = useCapa()
  useEffect(() => { if (!epc.loaded) void epc.fetchAll() }, [epc.loaded, epc])

  const tiles = useMemo<Tile[]>(() => {
    const rows = qc.rows
    const acc = rows.filter((r) => r.state === 'accepted' || r.state === 'site_ok').length, cut = rows.filter((r) => r.state === 'cut_out').length
    const due = rows.filter((r) => r.state === 'repair_due' || r.state === 'reshoot' || r.state === 'site_open').length
    // the first radiography of each weld, as the weld dashboard and the health centre count it
    const firsts = [...qc.last.values()].filter((e) => e.round === 0), firstOk = firsts.filter((e) => e.overall === 'accept').length
    const scored = rows.filter((r) => r.health.score != null)
    const health = scored.length ? scored.reduce((s, r) => s + (r.health.score ?? 0), 0) / scored.length : 0
    const coat = wq.coatings.filter((c) => !c.removed)
    const insp = coat.filter((c) => c.kind === 'inspection'), insFail = insp.filter((c) => c.result === 'fail' || c.result === 'repair').length
    const coatedW = new Set(coat.filter((c) => c.kind === 'application').map((c) => c.weldId)), inspW = new Set(insp.map((c) => c.weldId))
    const coatedKm = coveredKm(ht.coated), holKm = coveredKm(ht.records.filter((r) => r.kind === 'holiday' && r.result === 'pass').map((r) => [r.kmFrom, r.kmTo]))
    const openDef = ht.defects.filter((d) => d.status === 'open').length
    const pre = ht.packs.filter((p) => p.category === 'pretest'), preAcc = pre.filter((p) => p.stage === 'accepted').length, preFail = pre.filter((p) => p.failed).length
    const ncr = epc.ncrs.filter((n) => n.projectId === projectId && n.status !== 'void'), ncrOpen = ncr.filter((n) => n.status !== 'closed')
    const today = todayTehran()
    const late = ncrOpen.filter((n) => n.dueDate && n.dueDate < today).length
    const inNcr = new Set(ncr.map((n) => n.findingId).filter(Boolean)), findOpen = epc.findings.filter((f) => f.projectId === projectId && f.status === 'open' && !inNcr.has(f.id)).length
    const forms = ex.reports.filter((r) => r.projectId === projectId && isQcRelated(r.formKey) && r.status !== 'rejected')
    const waiting = forms.filter((r) => r.status === 'submitted' || r.status === 'partially_approved').length
    const returned = forms.filter((r) => r.status === 'returned' || r.status === 'incomplete').length
    const cLive = capa.cases.filter((x) => x.c.status !== 'closed' && x.c.status !== 'void'), cLate = cLive.filter((x) => x.late.late)
    return [
      { tab: 'dash', icon: Flame, color: '#f43f5e', title: 'جوش و رادیوگرافی', big: firsts.length ? `${fa(pct(firstOk, firsts.length), 1)}٪` : '—', unit: 'قبولی در اولین رادیوگرافی',
        lines: [['سرجوش', fa(rows.length)], ['پذیرفته', fa(acc)], ['منتظر تعمیر / عکس مجدد', fa(due)], ['برش', fa(cut)], ['میانگین شاخص سلامت', scored.length ? fa(health, 0) : '—']], warn: due ? `${fa(due)} سرجوش منتظر تعمیر یا عکس مجدد است` : undefined },
      { tab: 'coating', icon: PaintRoller, color: '#a855f7', title: 'پوشش سرجوش', big: fa(coatedW.size), unit: 'سرجوش پوشش‌شده',
        lines: [['بازرسی‌شده', fa(inspW.size)], ['آزمون تصادفی', fa(insp.filter((c) => c.random).length)], ['نیازمند تعمیر / مردود', fa(insFail)], ['پوشش‌کاران', fa(new Set(coat.map((c) => c.applicatorKey).filter(Boolean)).size)]], warn: coatedW.size > inspW.size ? `${fa(coatedW.size - inspW.size)} سرجوش پوشش‌شده بازرسی نشده است` : undefined },
      { tab: 'linecoat', icon: ShieldCheck, color: '#0ea5e9', title: 'تست پوشش خط', big: `${fa(holKm, 1)} km`, unit: 'هالیدی قبول',
        lines: [['پوشش‌شده (دوقلوی دیجیتال)', `${fa(coatedKm, 1)} km`], ['آزمون الکتریکی I/S', fa(ht.ctTests.length)], ['عیوب پوشش باز', fa(openDef)]], warn: coatedKm - holKm > 0.5 ? `${fa(coatedKm - holKm, 1)} km پوشش‌شده هنوز هالیدی نشده است` : undefined },
      { tab: 'pretest', icon: Gauge, color: '#14b8a6', title: 'پیش‌تست قطعات عبوری', big: `${fa(preAcc)} از ${fa(pre.length)}`, unit: 'قطعهٔ پذیرفته',
        lines: [['در جریان', fa(pre.length - preAcc - preFail)], ['مردود', fa(preFail)], ['طول لولهٔ آزمون‌شده', `${fa(pre.filter((p) => p.stage === 'accepted').reduce((s, p) => s + (p.lengthM ?? 0), 0))} m`]], warn: preFail ? `${fa(preFail)} قطعه مردود شده است` : undefined },
      { tab: 'ncr', icon: FileWarning, color: '#ef4444', title: 'NCR و عدم انطباق', big: fa(ncrOpen.length), unit: 'NCR باز',
        lines: [['کل NCR', fa(ncr.length)], ['مهلت‌گذشته', fa(late)], ['یافتهٔ باز بدون NCR', fa(findOpen)]], warn: late ? `${fa(late)} NCR از مهلت گذشته است` : undefined },
      { tab: 'capa', icon: Radar, color: '#f97316', title: 'بهبود کیفیت (CAPA)', big: fa(cLive.length), unit: 'پروندهٔ باز',
        lines: [['الزامی', fa(cLive.filter((x) => x.c.mandatory).length)], ['در ریشه‌یابی و توافق', fa(cLive.filter((x) => x.c.status === 'open' || x.c.status === 'rca').length)], ['در اجرای اقدام‌ها', fa(cLive.filter((x) => x.c.status === 'agreed').length)], ['در سنجش اثربخشی', fa(cLive.filter((x) => x.c.status === 'verifying').length)]], warn: cLate.length ? `${fa(cLate.length)} پرونده از مهلت گذشته است` : capa.pending.filter((t) => t.mandatory).length ? `${fa(capa.pending.filter((t) => t.mandatory).length)} الگوی الزامی هنوز پرونده ندارد` : undefined },
      { tab: 'forms', icon: ClipboardList, color: '#22c55e', title: 'فرم‌ها و گزارش‌های کیفی', big: fa(forms.length), unit: 'فرم صادرشده',
        lines: [['در انتظار بررسی', fa(waiting)], ['برگشتی / ناقص', fa(returned)], ['جوشکاری روزانه', fa(forms.filter((r) => r.formKey === 'welding').length)], ['درخواست / گزارش RT', `${fa(forms.filter((r) => r.formKey.startsWith('rt_request')).length)} / ${fa(forms.filter((r) => r.formKey === 'rt_report').length)}`]], warn: returned ? `${fa(returned)} فرم برگشت خورده است` : undefined },
    ]
  }, [qc.rows, qc.last, wq.coatings, ht.coated, ht.records, ht.defects, ht.packs, ht.ctTests, epc.ncrs, epc.findings, ex.reports, projectId, capa.cases, capa.pending])

  const late = capa.cases.filter((x) => x.late.late && x.c.status !== 'closed' && x.c.status !== 'void')
  return (
    <div className="qc-home">
      <header className="qc-home-head">
        <span className="qc-home-ico" aria-hidden><ScanSearch size={20} /></span>
        <div><b>میز کیفیت پروژه</b><small>هر کاشی خلاصهٔ یک جریان کیفی است؛ با کلیک، بخش مربوط باز می‌شود. داده‌ها از همان ثبت‌های اجرا، آزمایش‌ها و ارزیابی صلاحیت خوانده می‌شوند و جایی دوباره وارد نمی‌شوند.</small></div>
      </header>
      {late.length > 0 && (
        <button type="button" className="cp-alarm is-btn" onClick={() => onGo('capa')}><Siren size={17} aria-hidden /><span><b>{fa(late.length)} پروندهٔ اقدام اصلاحی از مهلت گذشته است.</b> {late.slice(0, 3).map((x) => `${x.c.code}: ${fa(x.late.days)} روز تأخیر در ${x.late.what} (ارجاع به ${ESCALATE_FA[x.late.level]})`).join(' · ')}</span><ArrowLeft size={15} aria-hidden /></button>
      )}
      <div className="qc-tiles">
        {tiles.map((t, i) => (
          <button key={t.tab} type="button" className="qc-tile" style={{ '--c': t.color, '--i': i } as CSSProperties} onClick={() => onGo(t.tab)}>
            <span className="qc-tile-top"><t.icon size={17} aria-hidden /><b>{t.title}</b><ArrowLeft size={15} aria-hidden className="qc-tile-go" /></span>
            <span className="qc-tile-big"><strong>{t.big}</strong><small>{t.unit}</small></span>
            <dl>{t.lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {t.warn && <em>{t.warn}</em>}
          </button>
        ))}
      </div>
    </div>
  )
}
