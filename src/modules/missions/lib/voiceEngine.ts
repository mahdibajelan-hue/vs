/** Who writes down speech first: the browser's own recogniser (word by word, the best Persian there is) or the server's model.
 * The browser's needs a line to its maker (Google for Chrome, Microsoft for Edge); where that is cut off, this device goes to the server for half an hour: the server's text is much poorer, so the browser is soon tried again. */
export type Engine = 'browser' | 'server'
const CHOICE = 'farin.voice', BAD = 'farin.voice.bad', REST = 1800_000
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* private window */ } }
/** Safari hears through Apple, which knows no Persian: it may refuse, or write nonsense */
export const apple = (ua: string) => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrom|Edg\//.test(ua))
export function firstEngine(ua: string, now = Date.now()): Engine {
  const mine = read(CHOICE)
  if (mine === 'browser' || mine === 'server') return mine
  return apple(ua) || now - Number(read(BAD) ?? 0) < REST ? 'server' : 'browser'
}
export const chooseEngine = (e: Engine) => { write(CHOICE, e); write(BAD, null) }
/** the browser's recogniser could not be reached; a choice for it does not hold any more */
export const engineFailed = (now = Date.now()) => { write(BAD, String(now)); if (read(CHOICE) === 'browser') write(CHOICE, null) }
