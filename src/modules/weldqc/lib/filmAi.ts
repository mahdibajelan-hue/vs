import { supabase } from '../../../lib/supabaseClient'
import type { ReportRow } from '../repo'
import type { Code } from './api1104'

export type ReportRead = { rows: Pick<ReportRow, 'code' | 'cm' | 'clock' | 'lengthMm' | 'result' | 'note'>[]; clean: boolean } | { error: string }
const SAY: Record<string, string> = { limit_person: 'سهم امروز شما از دستیار تمام شده است.', limit_total: 'سقف مصرف دستیار در سامانه پر شده است.', no_model: 'مدل هوش مصنوعی روی سرور تنظیم نشده یا برای این بخش خاموش است؛ ردیف‌ها را دستی وارد کنید.' }
/** the pages of a scanned report → its rows for one joint. Only on a person's click; only these pages leave the browser */
export async function readReport(pages: string[], o: { joint: string }): Promise<ReportRead> {
  const { data, error } = await supabase.functions.invoke('wq-ai', { body: { task: 'report', joint: o.joint, pages } })
  if (error || !data) return { error: 'سرویس خواندن گزارش پاسخ نداد؛ ردیف‌ها را دستی وارد کنید.' }
  if (data.available === false) return { error: SAY[String(data.error)] ?? SAY.no_model }
  return { rows: (data.rows ?? []).map((r: Record<string, unknown>) => ({ code: (r.code ?? '') as Code | '', cm: r.cm as number | null, clock: r.clock as number | null, lengthMm: r.length_mm as number | null, result: (r.result ?? '') as ReportRow['result'], note: String(r.note ?? '') })), clean: data.clean === true }
}
