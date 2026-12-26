/** The open file of the goods lives in the address (?qd=): the page of the files reads it when it opens, so another page only names it here before it goes there. */
export function openDossier(id: string | null): void {
  const u = new URL(window.location.href)
  if (id) u.searchParams.set('qd', id); else u.searchParams.delete('qd')
  window.history.replaceState(window.history.state, '', u)
}
export const askedDossier = (): string | null => new URLSearchParams(window.location.search).get('qd')
