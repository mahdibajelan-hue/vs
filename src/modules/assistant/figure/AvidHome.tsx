import { FIRST } from '../lib/first'
import { AVID_FIGURE } from './characters'
import { Companion } from './Companion'
import { AvidEmblem } from './marks'

/** Avid, on the desktop's home page: the whole picture, decisions and what waits for the manager */
export function AvidHome() {
  return <Companion id="avid" who={AVID_FIGURE} emblem={<AvidEmblem size={64} />} hello="سلام، من آوید هستم. دربارهٔ پروژه‌ها از من بپرسید." offers={FIRST} />
}
