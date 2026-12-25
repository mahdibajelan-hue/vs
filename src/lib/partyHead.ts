/** The head of the forms the three parties use together: their logos in one row of equal size, the project, and the number and date. No company's own letterhead: a voucher is not a letter of the employer. */
export interface PaperParty { role: string; name: string; logo: string }
type Key = 'consultant' | 'employer' | 'contractor'
/** right to left, as on the site reports */
const ORDER: [Key, string][] = [['consultant', 'مشاور'], ['employer', 'کارفرما'], ['contractor', 'پیمانکار']]
type Stored = Partial<Record<Key, { name?: string; logo?: string } | null>>

/** a party that is not on the project is left out; one without a logo keeps its name. `gasLogo`: the logo the app already has for the gas engineering company. */
export function partyRow(base: Partial<Record<Key, { name: string } | null>>, stored: Stored, gasLogo = ''): PaperParty[] {
  return ORDER.flatMap(([k, role]) => {
    const name = (base[k]?.name || stored[k]?.name || '').trim(), logo = stored[k]?.logo || (/مهندسی\s+و\s+توسعه\s*گاز/.test(name) ? gasLogo : '')
    return name || logo ? [{ role, name, logo }] : []
  })
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
/** the row alone, for a paper with a head of its own */
export const partyRowHtml = (parties: PaperParty[]) => (parties.length ? `<div class="pt">${parties.map((p) => `<div>${p.logo ? `<span class="lg"><img src="${esc(p.logo)}" alt="${esc(p.name || p.role)}"></span>` : ''}<b>${esc(p.name)}</b><small>${esc(p.role)}</small></div>`).join('')}</div>` : '')
/** an empty place for the row in a printed paper; `openPrintDocument` fills it, so a print function needs only the project's id */
export const partySlot = (projectId: string | null | undefined) => (projectId ? `<div class="pt-slot" data-parties="${esc(projectId)}"></div>` : '')
export const partyHeadHtml = (h: { parties: PaperParty[]; project: string; meta: [string, string][]; /** the QR code, as SVG */ qr?: string }) => `${partyRowHtml(h.parties)}
  <div class="pj"><span>پروژه: <b>${esc(h.project)}</b></span><span class="mm">${h.meta.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join('')}</span>${h.qr ? `<span class="qr">${h.qr}</span>` : ''}</div>`
/** the same head for a Word file, which knows tables only */
export const partyWordHtml = (h: { parties: PaperParty[]; project: string; meta: [string, string][] }) => `<table dir="rtl" width="100%" style="border-collapse:collapse"><tr>${h.parties.map((p) => `<td width="${Math.round(100 / h.parties.length)}%" align="center" valign="bottom" style="border:.7pt solid #d3d3e6;padding:4pt">${p.logo ? `<img src="${esc(p.logo)}" height="46" alt=""><br>` : ''}<b>${esc(p.name)}</b><br><small>${esc(p.role)}</small></td>`).join('')}</tr></table><p>پروژه: <b>${esc(h.project)}</b> &nbsp; ${h.meta.map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join(' &nbsp; ')}</p>`
export const PARTY_ROW_CSS = `
  .pt { display: flex; align-items: stretch; border: .7px solid #d3d3e6; border-radius: 6px; background: #fff; direction: rtl; break-inside: avoid; } .pt > div { flex: 1 1 0; min-width: 0; padding: 2mm 3mm 1.6mm; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; } .pt > div + div { border-right: .7px solid #d3d3e6; }
  .pt .lg { flex: 1; display: grid; place-items: center; min-height: 14mm; margin-bottom: 1mm; } .pt img { display: block; max-height: 13mm; max-width: 38mm; } .pt b { font-size: 8.6pt; font-weight: 600; color: #1b1c2c; line-height: 1.5; } .pt small { font-size: 7.4pt; color: #5b6074; line-height: 1.5; }
  .pt-slot:not(:empty) { margin-bottom: 3mm; }`
/** no edge band, so the page is centred */
export const PARTY_CSS = `${PARTY_ROW_CSS}
  .lh-band { display: none !important; } .wrap { margin-right: 0; padding: 0 15mm; } .draft { inset: 42% 0 auto 0; } .title-row { justify-content: center; }
  .pt { border-radius: 6px 6px 0 0; } .pj { display: flex; align-items: center; justify-content: space-between; gap: 6mm; border: .7px solid #d3d3e6; border-radius: 0 0 6px 6px; border-top: 0; background: var(--soft); padding: 1.4mm 3mm; font-size: 8.4pt; color: var(--muted); line-height: 1.7; } .pj:first-child { border-top: .7px solid #d3d3e6; border-radius: 6px; } .pj b { color: #1b1c2c; font-weight: 600; } .pj .mm { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0 5mm; margin-inline-start: auto; } .pj .qr svg { display: block; width: 15mm; height: 15mm; }`
