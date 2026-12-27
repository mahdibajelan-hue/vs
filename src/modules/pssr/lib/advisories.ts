/** What the other modules say about a project's readiness (server function pssr_evidence), placed on the PSSR systems. Pure. */
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const s = (v: unknown) => (v == null ? '' : String(v))
const n = (v: unknown) => (v == null || v === '' ? null : Number(v))
export interface Evidence { ncr: Row[]; docs: Row[]; moc: Row[]; ht: Row[]; ht_packs: Row[]; packs: Row[]; equipment: Row[] }
export interface PssrAdvisories {
  ncr: { code: string; text: string }[]; docs: { code: string; text: string; asBuilt: boolean }[]; moc: { code: string; text: string; status: string }[]
  /** hydrotest sections of the line (testing module) not yet accepted */
  ht: { code: string; kmFrom: number; kmTo: number; failed: boolean }[]
  /** test packs not yet complete: a station's hydrotest packages (testing module, placed by the station's kilometre; '' = on no system) and the compressor station's packs (execution module) */
  packs: { systemId: string; code: string; text: string }[]
  /** compressor-station equipment linked to a system whose installation is not complete */
  equipment: { systemId: string; code: string; text: string }[]
}
// equipment installation steps (execution module's csCore EQ_STEPS without the civil prerequisite)
const INSTALL_STEPS: [string, string][] = [['set', 'استقرار'], ['level', 'تراز'], ['grout', 'گروت'], ['align', 'الاینمنت'], ['piping', 'اتصال لوله‌کشی']]
const left = (steps: unknown) => INSTALL_STEPS.filter(([k]) => !(steps as Record<string, string> | null)?.[k]).map(([, f]) => f)
/** half a kilometre round a point system's chainage still is that station */
const NEAR_KM = 0.5
export interface Placed { id: string; kmFrom: number | null; kmTo: number | null }
/** the system a station's kilometre belongs to: the station system at that point before the stretch that passes it */
export function systemAt(systems: Placed[], km: number | null): string {
  if (km == null) return ''
  const point = systems.filter((x) => x.kmFrom != null && !(x.kmTo != null && x.kmTo > x.kmFrom) && Math.abs(x.kmFrom - km) <= NEAR_KM).sort((a, b) => Math.abs(a.kmFrom! - km) - Math.abs(b.kmFrom! - km))[0]
  return (point ?? systems.find((x) => x.kmFrom != null && x.kmTo != null && x.kmFrom <= km && km <= x.kmTo))?.id ?? ''
}
export function advisoriesOf(e: Evidence, systems: Placed[]): PssrAdvisories {
  return {
    ncr: e.ncr.map((r) => ({ code: s(r.code), text: s(r.text) })),
    docs: e.docs.map((r) => ({ code: s(r.code), text: s(r.text), asBuilt: /as.?built|ازبیلت|چون.?ساخت/i.test(`${r.text} ${r.category ?? ''}`) })),
    moc: e.moc.map((r) => ({ code: s(r.code), text: s(r.text), status: s(r.status) })),
    ht: e.ht.map((r) => ({ code: s(r.code), kmFrom: Number(r.km_from), kmTo: Number(r.km_to), failed: !!r.failed })),
    packs: [
      ...e.ht_packs.map((r) => ({ systemId: systemAt(systems, n(r.km)), code: s(r.code), text: `${r.station ? `${s(r.station)}، ` : ''}${r.failed ? 'مردود' : r.stage === 'planned' ? 'آزمون نشده' : 'آزمون در جریان'}` })),
      ...e.packs.map((r) => ({ systemId: s(r.system_id), code: s(r.code), text: r.status === 'tested' || r.status === 'reinstated' ? `آزمون‌شده، ${Number(r.punch_a).toLocaleString('fa-IR')} پانچ A باز` : r.status === 'ready' ? 'آمادهٔ آزمون، هنوز آزمون نشده' : 'در حال تکمیل — آزمون نشده' })),
    ],
    equipment: e.equipment.filter((r) => left(r.steps).length > 0).map((r) => ({ systemId: s(r.system_id), code: s(r.code), text: `${s(r.text)} — نصب ناتمام (${left(r.steps).join('، ')})` })),
  }
}
