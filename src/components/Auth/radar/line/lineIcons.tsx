import {
  ArrowLeftRight, BadgeCheck, Box, CalendarClock, Compass, DraftingCompass, Factory, Gauge, HardHat, HeartPulse, LandPlot, LayoutDashboard, Mail, Package, PencilRuler, Power, Radar, ReceiptText,
  TrafficCone, TriangleAlert, Users, Wallet,
} from 'lucide-react'
import { make, type NavIcon } from '../industryIcons'

/** چرخهٔ عمر — one of the ten gates of its page */
const Gate = make('Gate', <><path d="M6 21V5" /><path d="M18 21V5" /><path d="M3 5h18" /><path d="M6 10h12" /></>)
/** ایستگاه‌های مسیر — a line valve with its wheel */
const Valve = make('Valve', <><path d="M3 9v9l9-4.5L21 18V9l-9 4.5z" /><path d="M12 13.5V6" /><path d="M8 5h8" /></>)
/** Farin Piping — an elbow between two flanges */
const Elbow = make('Elbow', <><path d="M4 6h6a8 8 0 0 1 8 8v5" /><path d="M4 13h5a2 2 0 0 1 2 2v4" /><path d="M4 3.5v12" /><path d="M8.5 19h12" /></>)

/** One plain line icon per menu entry (by its id in projectNav), all on one grid with one stroke; the colour is the group's. */
export const LINE_ICON: Record<string, NavIcon> = {
  overview: Radar, dashboard: LayoutDashboard, health: HeartPulse, stagegate: Gate,
  scheduling: CalendarClock, basicdesign: DraftingCompass, engineering: PencilRuler, material: Package, execution: HardHat, weldqc: BadgeCheck, testing: Gauge, stationpiping: Valve, pssr: Power,
  delivery: Compass, finance: Wallet, statements: ReceiptText, correspondence: Mail, change: ArrowLeftRight,
  risk: TriangleAlert, taskissue: TrafficCone, stakeholders: Users,
  landacq: LandPlot, pipepulse: Elbow, twin: Box, cstwin: Factory,
}
