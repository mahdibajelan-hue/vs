/**
 * On an iPhone the key of a site is kept by whichever password app the phone's settings name. When that is Google
 * Chrome, iOS hands over to Google's own page, which has to load from Google: where it does not load, a white sheet
 * opens and closes and nothing is saved. Apple's «Passwords» keeps the key without that page.
 */
import './appleKeyHelp.css'
import { useEffect, useState } from 'react'
import { keyStoreReady, onPhoneNow } from '../../lib/identityLevel'

/** an iPhone or iPad here, or a computer (whose QR code may be read by one) */
const concerned = () => !/android/i.test(navigator.userAgent)

export function AppleKeyHelp({ open = false }: { open?: boolean }) {
  const [ready, setReady] = useState(true)
  useEffect(() => { void keyStoreReady().then(setReady) }, [])
  if (!concerned()) return null
  const show = open || !ready
  return (
    <details key={String(show)} className="akh" open={show}>
      <summary>{!ready ? 'پیش از ثبت، این تنظیم‌های آیفون را بررسی کنید' : onPhoneNow() ? 'گوشی ثبت نمی‌شود؟' : 'آیفون ثبت نمی‌شود؟'}</summary>
      <p>آیفون برای نگه داشتن کلید به برنامهٔ «Passwords» خود اپل و iCloud Keychain نیاز دارد:</p>
      <ol>
        <li>به <bdi dir="ltr">Settings › [Your name] › iCloud › Passwords</bdi> بروید و گزینهٔ <bdi dir="ltr">Sync this iPhone</bdi> را روشن کنید.</li>
        <li>به <bdi dir="ltr">Settings › General › AutoFill &amp; Passwords</bdi> بروید.</li>
        <li><bdi dir="ltr">AutoFill Passwords and Passkeys</bdi> و <bdi dir="ltr">Passwords</bdi> را روشن و <bdi dir="ltr">Chrome</bdi> را خاموش کنید.</li>
        <li>فرین را در Safari تازه و دوباره ثبت کنید. در پنجرهٔ تأیید باید نام <bdi dir="ltr">Passwords</bdi> یا <bdi dir="ltr">iCloud Keychain</bdi> نوشته شده باشد.</li>
      </ol>
      <p>اگر با Chrome صفحهٔ سفیدی باز و بسته می‌شود، همین مراحل آن را برطرف می‌کند.</p>
    </details>
  )
}
