// Was a key made in a phone or tablet, or in a computer? Financial signatures accept only the first (esign/004).
//  * on the phone itself the key is a «platform» one and the browser says it is Android / iPhone / iPad
//  * from a computer, a phone is reached by the QR code (WebAuthn «hybrid»: Bluetooth nearby + internet): «cross-platform»
//    with the transport «hybrid». A USB security key is cross-platform without it.
//  * a synced phone key opened on a computer with the computer's PIN answers as «platform» from a desktop browser: refused.
const MOBILE = /android|iphone|ipad|ipod/i
/** Windows Hello's published model ids (hardware, VBS, software) */
const WINDOWS_HELLO = new Set(['08987058-cadc-4b81-b6e1-30de50dcbe96', '9ddd1817-af5a-4672-a2b9-3e3dd95000a9', '6028b017-b1d4-4c02-b4b3-afcdafc96bb2'])
/** iPad's browser calls itself a Mac; the page tells it apart by its touch screen */
export const onPhone = (ua: string, tablet: boolean) => MOBILE.test(ua) || (tablet && /macintosh/i.test(ua))
export function keyKind(x: { ua: string; tablet: boolean; attachment?: string; transports?: string[]; aaguid?: string }): 'phone' | 'computer' {
  if (x.aaguid && WINDOWS_HELLO.has(x.aaguid.toLowerCase())) return 'computer'
  if (onPhone(x.ua, x.tablet)) return x.attachment === 'cross-platform' && !(x.transports ?? []).includes('hybrid') ? 'computer' : 'phone'
  return x.attachment === 'cross-platform' && (x.transports ?? []).includes('hybrid') ? 'phone' : 'computer'
}
/** did this signature come from a phone? on a computer the answer must have crossed from another device */
export const signedByPhone = (x: { ua: string; tablet: boolean; attachment?: string }) => onPhone(x.ua, x.tablet) || x.attachment === 'cross-platform'
