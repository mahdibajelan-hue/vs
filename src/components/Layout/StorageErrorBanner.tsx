import { AlertTriangle, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useSystemStore } from '../../store/useSystemStore'

/**
 * The message that something was NOT done. White on solid red in both themes, and in front of everything — an open form included,
 * because that is where most refused actions come from. Fixed colours: modules redefine the red palette and the theme changes tints.
 */
export function StorageErrorBanner() {
  const storageError = useSystemStore((s) => s.storageError)
  const setStorageError = useSystemStore((s) => s.setStorageError)

  if (!storageError) return null

  return createPortal(
    <div key={storageError} className="sys-error no-print" role="alert" dir="rtl">
      <AlertTriangle size={24} aria-hidden />
      <div>
        <b>انجام نشد</b>
        <p>{storageError}</p>
      </div>
      <button type="button" onClick={() => setStorageError(null)} aria-label="بستن پیام خطا"><X size={18} aria-hidden /></button>
    </div>,
    document.body,
  )
}
