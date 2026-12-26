import airDay from './art/watch-day.webp'
import airNight from './art/watch-night.webp'
import lineDay from './art/time-day.webp'
import lineNight from './art/time-night.webp'
import bridgeDay from './art/money-day.webp'
import bridgeNight from './art/money-night.webp'
import passDay from './art/risk-day.webp'
import passNight from './art/risk-night.webp'
import fieldsDay from './art/assets-day.webp'
import fieldsNight from './art/assets-night.webp'

/** The picture of each group (scripts/atlas-scene/render.cjs says where each comes from); fetched only when the map is opened. */
const DAY: Record<string, string> = { watch: airDay, time: lineDay, money: bridgeDay, risk: passDay, assets: fieldsDay }
const NIGHT: Record<string, string> = { watch: airNight, time: lineNight, money: bridgeNight, risk: passNight, assets: fieldsNight }
export const landsOf = (dark: boolean) => (dark ? NIGHT : DAY)
