/** the prices are kept in rials for 1000 tokens, as Arvan's panel shows them; people read tomans */
export const modelKey = (s: string): string => s.toLowerCase().replace(/^(.*\/|google: *)/, '').replace(/[^a-z0-9]/g, '')
export const toman = (rial: number): string => Math.round(Number(rial) / 10).toLocaleString('fa-IR')
/** Persian or Latin digits, with or without separators; null when it is not a number */
export function readNumber(s: string): number | null {
  const t = s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/٫/g, '.').replace(/[٬,،\s]/g, '')
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null
}
