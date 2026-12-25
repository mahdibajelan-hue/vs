import { tehranDateTime } from '../../../lib/today'

/** a signature put on a transmittal: by whom, in what position, and how he was recognised */
export interface PaperSign { kind: string; name: string; title: string; image: string | null; at: string; method?: string | null }
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
export const METHOD_FA: Record<string, string> = { totp: 'با رمز یک‌بارمصرف Google Authenticator', sms: 'با رمز یک‌بارمصرف پیامکی' }
export const isPicture = (s: string | null | undefined): s is string => /^data:image\/(png|jpeg|webp);base64,/.test(s ?? '')
export const SIGN_CSS = `.st-sign{display:grid;grid-template-columns:repeat(2,1fr);gap:6mm;margin-top:10mm;break-inside:avoid}.st-sign>div{border:1px solid #b9bfd6;border-radius:6px;min-height:28mm;padding:2mm 3mm;font-weight:700}.st-sign small{display:block;font-weight:400;margin-top:1mm}.st-sign img{display:block;max-width:80%;height:20mm;object-fit:contain;margin:1mm auto;mix-blend-mode:multiply}.st-sign .at{color:#5b6074;font-size:7.6pt;text-align:end}`
/** the box of one signature on a printed sheet; without a signature the name alone and room to sign */
export const signBox = (head: string, s: PaperSign | undefined, name: string) => `<div>${esc(head)}<small>${esc(s?.name || name)}${s?.title ? `، ${esc(s.title)}` : ''}</small>${isPicture(s?.image) ? `<img src="${esc(s.image)}" alt="">` : ''}${s ? `<small class="at">${tehranDateTime(s.at)}${s.method && METHOD_FA[s.method] ? ` · ${METHOD_FA[s.method]}` : ''}</small>` : ''}</div>`
