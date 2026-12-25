import { supabase } from '../../../lib/supabaseClient'
import { qrSvg } from '../../office/lib/letterhead'
import { faDigits } from '../../finance/components/fn'
import { letterUrl } from './letterPaper'

/** The register's number and the QR code of a paper that is correspondence but has a form of its own (a transmittal, a package to the operator). Empty when it is not in the register. */
export async function corMarkHtml(module: string, id: string): Promise<string> {
  const { data } = await supabase.rpc('cor_mark', { p_module: module, p_source: id }), l = data as { no: string; code: string; check: string } | null
  if (!l) return ''
  return `<div style="display:flex;align-items:center;gap:8px;margin:8px 12mm 0;font-size:9px;line-height:1.7;break-inside:avoid"><span style="width:62px;height:62px;flex:none">${qrSvg(letterUrl(l.code, l.check)).replace('<svg', '<svg width="62" height="62"')}</span><span>شمارهٔ ثبت مکاتبه: <b><bdi>${faDigits(l.no)}</bdi></b><br>کد استعلام: <bdi dir="ltr">${l.code}</bdi><br>برای بررسی اصالت، QR را اسکن کنید.</span></div>`
}
