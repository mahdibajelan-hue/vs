/**
 * A signed file link made by a server function carries the address the function itself knows the storage by; on our own server that is an inner
 * name (http://kong:8000) no phone can reach. The path and its signature are right, so the link is put on the address the app uses.
 */
export function reachable(link: string | null, base: string | undefined): string | null {
  const i = link?.indexOf('/storage/v1/') ?? -1
  return link && base && i > 0 ? base.replace(/\/+$/, '') + link.slice(i) : link
}
