import avidBody from './avid/art/body.webp'
import avidHand from './avid/art/hand.webp'
import avidMedallion from './avid/art/medallion.webp'
import avidStill from './avid/art/still.webp'
import { CRITICAL_PATH } from './avid/criticalPath'
import { FRAGMENT as AVID } from './avid/shader'
import type { Character } from './engine'
import radinBehind from './radin/art/behind.webp'
import radinBody from './radin/art/body.webp'
import radinFold from './radin/art/fold.webp'
import radinStill from './radin/art/still.webp'
import { PIPELINE } from './radin/pipeline'
import { FRAGMENT as RADIN } from './radin/shader'

/** the sage of the home page */
export const AVID_FIGURE: Character = { name: 'آوید', w: 1160, h: 960, x: 60, y: 0, art: [avidBody, avidHand, avidMedallion], wide: [1160, 300, 150], still: avidStill, fragment: AVID, path: CRITICAL_PATH, pathColor: '150 250 238', treasury: true, medal: { x: 670, y: 680, rx: 36, ry: 50 } }
/** the site engineer of the projects and the modules */
export const RADIN_FIGURE: Character = { name: 'رادین', w: 825, h: 970, x: 120, y: 5, art: [radinBody, radinBehind, radinFold], wide: [825, 825, 825], still: radinStill, fragment: RADIN, path: PIPELINE, pathColor: '245 158 11', folds: true }
