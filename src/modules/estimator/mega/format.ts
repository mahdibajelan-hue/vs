import { createElement, type ReactNode } from 'react'
import { Building2, Container, Cylinder, Droplets, Drill, Factory, Gauge, Landmark, MapPinned, Mountain, Plus, RadioTower, Route, Ship, Spline, TrainTrack, Warehouse, Waves, Fuel } from 'lucide-react'
import type { Group, Kind } from './engine'

const FA = '۰۱۲۳۴۵۶۷۸۹'
export const toFa = (s: string | number) => String(s).replace(/\d/g, (d) => FA[+d]).replace(/\./g, '٫')
const group3 = (n: number, digits = 0) => n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** «۱٬۲۳۴٫۵ میلیون دلار» (below a million: thousands) */
export function usdM(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '—'
  if (Math.abs(v) >= 1e9) return `${toFa(group3(v / 1e9, 2))} میلیارد دلار`
  if (Math.abs(v) >= 1e6) return `${toFa(group3(v / 1e6, digits))} میلیون دلار`
  return `${toFa(group3(v / 1e3, 0))} هزار دلار`
}
/** the number alone, in millions */
export const mNum = (v: number, digits = 1) => toFa(group3(v / 1e6, digits))
/** Rials as «همت» (thousand billion) or billion */
export function rialB(v: number): string {
  if (!Number.isFinite(v)) return '—'
  if (Math.abs(v) >= 1e15) return `${toFa(group3(v / 1e15, 1))} همت`
  return `${toFa(group3(v / 1e9, 0))} میلیارد ریال`
}
export const pct = (v: number, digits = 1) => `${toFa(group3(v * 100, digits))}٪`
export const faInt = (v: number) => toFa(group3(v, 0))

export const GROUP_COLOR: Record<Group, string> = { upstream: '#F5BC42', process: '#E9785B', transport: '#4FB6D8', infra: '#8FD18B', other: '#B49CF0' }
export const GROUP_ORDER: Group[] = ['upstream', 'process', 'transport', 'infra', 'other']

const ICONS: Record<Kind, typeof Plus> = {
  well: Drill, platform: Ship, flowline: Spline, cpf: Factory, processing: Factory, desalting: Droplets, gasProcessing: Fuel,
  pumpStation: Gauge, compressorStation: Gauge, pipelineOnshore: Route, pipelineOffshore: Waves, tanks: Cylinder,
  road: TrainTrack, bridge: Landmark, tunnel: Mountain, building: Building2, shed: Warehouse, wellPad: MapPinned,
  telecom: RadioTower, land: MapPinned, custom: Plus, pipelineDetailed: Route,
}
export function KindIcon({ kind, size = 16 }: { kind: Kind; size?: number }): ReactNode {
  return createElement(ICONS[kind] ?? Container, { size, 'aria-hidden': true })
}
