import type { ReactNode } from 'react'
import { fmtD } from '../../finance/components/fn'
import { JALALI_MONTHS, isoToJalali, jalaliWeekday } from '../../../lib/jalali'
import { MarkQr, useLightMark } from '../../../components/common/DocMark'
import { fa } from './common'
import type { PaperCtx } from './ReportPaper'

const WEEKDAY_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
/** «سه‌شنبه ۹ آذر ۱۴۰۵»: the report's day, written out */
export function dayTitle(iso: string): string {
  const j = isoToJalali(iso); if (!j) return fmtD(iso)
  return `${WEEKDAY_FA[jalaliWeekday(j.jy, j.jm, j.jd)]} ${j.jd.toLocaleString('fa-IR')} ${JALALI_MONTHS[j.jm - 1]} ${j.jy.toLocaleString('fa-IR', { useGrouping: false })}`
}

/**
 * The one head every form's paper starts with (each page of a long one): the project in bold, the form's title band
 * (Persian title with the English name of the sheet under it), then the report number, the report's day and the page.
 * `info` adds the form's own header fields as one compact row of cells under it.
 */
export function PaperHead({ c, page = 1, pages = 1, title, en, info }: { c: PaperCtx; page?: number; pages?: number; title?: string; en?: string; info?: [ReactNode, ReactNode][] }) {
  const r = c.report
  const t = title ?? c.form?.title ?? 'گزارش', e = en ?? c.form?.en ?? ''
  const m = useLightMark('ex_reports', r.id, r.status === 'approved')
  const shown = (info ?? []).filter(([, v]) => v !== '' && v != null)
  return (
    <div className="fp-head" dir="rtl">
      {m && page === 1 && <div className="fp-head-qr"><MarkQr m={m} size={50} /></div>}
      <div className="fp-head-proj">{c.projectName}</div>
      <div className="fp-head-title"><b>{t}</b>{e && e !== t && <small dir="ltr">{e}</small>}</div>
      <div className="fp-head-meta">
        <span>شمارهٔ گزارش: <b dir="ltr">{r.reportNo}</b></span>
        <span>تاریخ گزارش: <b>{dayTitle(r.reportDate)}</b></span>
        <span>صفحه: <b>{fa(page)} از {fa(pages)}</b></span>
      </div>
      {shown.length > 0 && <div className="fp-head-info">{shown.map(([k, v], i) => <span key={i}><small>{k}</small><b dir="auto">{v}</b></span>)}</div>}
    </div>
  )
}

/** the one foot of every form's page: the sheet code, the archive line and the page */
export function PaperFoot({ c, page = 1, pages = 1 }: { c: PaperCtx; page?: number; pages?: number }) {
  const m = useLightMark('ex_reports', c.report.id, c.report.status === 'approved')
  return (
    <div className="fp-foot2" dir="rtl">
      <span dir="ltr">{c.report.reportNo}{c.form?.sheet ? ` · ${c.form.sheet}` : ''}</span>
      <span>{m ? <>سامانهٔ فرین · اعتبار <b dir="ltr">{m.code}</b> · کد <b dir="ltr">{m.check}</b></> : 'نسخهٔ بایگانی — سامانهٔ فرین'}</span>
      <span>صفحهٔ {fa(page)} از {fa(pages)}</span>
    </div>
  )
}
