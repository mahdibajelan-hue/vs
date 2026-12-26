import { teach, type Taught } from './judge'
self.onmessage = (e: MessageEvent<Taught[]>) => { try { self.postMessage({ done: teach(e.data, (share) => self.postMessage({ share })) }) } catch (x) { self.postMessage({ error: x instanceof Error ? x.message : 'error' }) } }
