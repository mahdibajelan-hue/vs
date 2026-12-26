import { motion } from 'framer-motion'
import { faRaw as fa } from '../../../lib/faNum'
import type { MenuPeek } from './menuPeek'
import type { ProjectNavItem } from './projectNav'
import './projectMenu.css'

const ease = [0.32, 0.72, 0, 1] as const

/** the live figures of one module beside its row in the menu (the frame around it is the menu's) */
export function PeekCard({ icon: Icon, peek }: { icon: ProjectNavItem['icon']; peek: MenuPeek }) {
  const max = Math.max(1, ...(peek.bars ?? []).map((b) => b.value))
  return (
    <>
      <p className="pmenu-card-h"><span className="pmenu-card-ico"><Icon size={14} aria-hidden /></span>{peek.title}</p>
      <p className="pmenu-card-v"><b>{peek.value}</b>{peek.unit && <small>{peek.unit}</small>}</p>
      {peek.note && <p className="pmenu-card-note">{peek.note}</p>}
      {peek.bars && peek.bars.length > 0 && (
        <div className="pmenu-card-bars">
          {peek.bars.map((b, i) => (
            <span key={b.label} className="pmenu-card-bar" title={`${b.label}: ${fa(b.value)}${peek.pct ? '٪' : ''}`}>
              <em>{fa(b.value)}{peek.pct ? '٪' : ''}</em>
              <i><motion.span style={{ background: b.tone }} initial={{ scaleY: 0 }} animate={{ scaleY: (peek.pct ? b.value / 100 : b.value / max) || 0.02 }} transition={{ duration: 0.5, delay: i * 0.04, ease }} /></i>
              <small>{b.label}</small>
            </span>
          ))}
        </div>
      )}
    </>
  )
}
