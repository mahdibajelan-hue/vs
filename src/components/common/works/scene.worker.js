// One picture, off the page's own thread: the page stays quick while the land is being built. A worker draws one scene and is closed.
import { surface } from './scene/kit.js'
import { pressure } from './scene/pressure.js'
import { station } from './scene/station.js'
import { gas } from './scene/gas.js'
import { railway } from './scene/railway.js'
import { weather } from './scene/weather.js'
import { bridges } from './scene/bridges.js'
import { rockfall } from './scene/rockfall.js'
const SCENES = { pressure, station, gas, railway, weather, bridges, rockfall }
self.onmessage = async ({ data: { kind, mode, data, W, H } }) => {
  try {
    const G = surface(W, H), info = SCENES[kind](mode, G, data)
    self.postMessage({ blob: await G.canvas.convertToBlob({ type: 'image/webp', quality: .92 }), info })
  } catch (e) { self.postMessage({ error: String(e?.message ?? e) }) }
}
