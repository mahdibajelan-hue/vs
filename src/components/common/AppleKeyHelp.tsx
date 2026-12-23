/**
 * On an iPhone the key of a site is kept by whichever password app the phone's settings name. When that is Google
 * Chrome, iOS hands over to Google's own page, which has to load from Google: where it does not load, a white sheet
 * opens and closes and nothing is saved. Apple's «Passwords» keeps the key without that page.
 */
import './appleKeyHelp.css'
import { onPhoneNow } from '../../lib/identityLevel'

/** an iPhone or iPad here, or a computer (whose QR code may be read by one) */
const concerned = () => !/android/i.test(navigator.userAgent)

export function AppleKeyHelp({ open = false }: { open?: boolean }) {
  if (!concerned()) return null
  return (
    <details key={String(open)} className="akh" open={open}>
      <summary>{onPhoneNow() ? 'صفحهٔ سفید باز و بسته می‌شود؟' : 'روی آیفون صفحهٔ سفید باز و بسته می‌شود؟'}</summary>
      <p>آن صفحه از مدیریت رمز گوگل (Chrome) است و باز نمی‌شود. کلید را در «Passwords» خود اپل نگه دارید:</p>
      <ol>
        <li>در آیفون به <bdi dir="ltr">Settings › General › AutoFill &amp; Passwords</bdi> بروید.</li>
        <li><bdi dir="ltr">Passwords</bdi> را روشن و <bdi dir="ltr">Chrome</bdi> را خاموش کنید.</li>
        <li>به فرین برگردید و دوباره بزنید. در پنجرهٔ تأیید باید به‌جای Chrome نام <bdi dir="ltr">Passwords</bdi> یا <bdi dir="ltr">iCloud Keychain</bdi> نوشته شده باشد.</li>
      </ol>
      <p>اگر آیفون خواست <bdi dir="ltr">iCloud Keychain</bdi> را روشن کنید، بپذیرید.</p>
    </details>
  )
}
