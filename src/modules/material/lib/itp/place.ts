/** The open file of the goods lives in the address (?qd=): the page of the files reads it when it opens, so another page only names it here before it goes there. */
export function openDossier(id: string | null): void {
  const u = new URL(window.location.href)
  if (id) u.searchParams.set('qd', id); else u.searchParams.delete('qd')
  window.history.replaceState(window.history.state, '', u)
}
export const askedDossier = (): string | null => new URLSearchParams(window.location.search).get('qd')

/** «پروندهٔ جدید» asked for on another page (an order, a plan of the library): that page names the goods or the plan, the page of the files opens its form with them, once. */
export interface NewFile { po?: string; mat?: string; tpl?: string }
let asked: NewFile | null = null
export const askNewFile = (x: NewFile): void => { asked = x }
export const takeNewFile = (): NewFile | null => { const x = asked; asked = null; return x }
