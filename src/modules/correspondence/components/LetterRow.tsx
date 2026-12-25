import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Files } from 'lucide-react'
import { Chip, faDigits, fmtD } from '../../finance/components/fn'
import { STATUS_FA, isTransmittal, party } from '../lib/model'
import type { CorLetter } from '../types'

/** one letter in a list: not opened yet — bold on a tinted row with a dot; opened — plain; waiting for this person — amber */
export function LetterRow({ l, unread, mine, late, project, onOpen }: { l: CorLetter; unread: boolean; mine: boolean; late: boolean; project?: string; onOpen: (id: string) => void }) {
  const tr = isTransmittal(l.sourceModule), kind = tr ? 'ترانسمیتال' : l.dir === 'in' ? 'وارده' : 'صادره', Icon = tr ? Files : l.dir === 'in' ? ArrowDownLeft : ArrowUpRight
  return (
    <li><button type="button" onClick={() => onOpen(l.id)} className={`cor-item${unread ? ' is-new' : ''}${mine ? ' is-mine' : ''}${l.status === 'void' ? ' is-void' : ''}`}>
      <span className={`cor-dir is-${tr ? 'tr' : l.dir}`} title={kind}><Icon size={15} aria-label={kind} /></span>
      <span className="cor-main"><b>{unread && <i className="cor-new" role="img" aria-label="خوانده‌نشده" />}{l.subject || 'بدون موضوع'}</b><small>{party(l)}{project && ` · ${project}`}</small></span>
      <span className="cor-chips">{mine && <Chip tone="warn">منتظر شما</Chip>}{late && <Chip tone="bad"><AlertTriangle size={11} /> بی‌پاسخ</Chip>}{l.urgent && <Chip tone="bad">فوری</Chip>}{l.secret && <Chip tone="warn">محرمانه</Chip>}{l.status !== 'issued' && l.status !== 'registered' && <Chip tone={STATUS_FA[l.status].tone}>{STATUS_FA[l.status].label}</Chip>}</span>
      <span className="cor-no"><b><bdi>{faDigits(l.no || l.theirNo) || '—'}</bdi></b><small>{fmtD(l.letterDate ?? l.createdAt.slice(0, 10))}</small></span>
    </button></li>
  )
}
