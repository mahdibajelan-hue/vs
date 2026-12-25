import { supabase } from '../../../../lib/supabaseClient'
import { openOnClick } from '../../../../lib/openOnClick'
import { useSystemStore } from '../../../../store/useSystemStore'

/** opens a file of the module (private bucket «mtl-docs») in a new tab */
export async function openDoc(path: string): Promise<void> {
  // files of the module start with their project; the older evidence of stages and inspections lies in the shared bucket of finance
  const bucket = /^(material-stages|material-inspection)\//.test(path) ? 'finance-docs' : 'mtl-docs'
  const tab = openOnClick('در حال باز کردن فایل…')
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 600)
  if (error || !data) { tab.cancel(); return useSystemStore.getState().setStorageError('فایل باز نشد؛ شاید حذف شده یا به این پروژه دسترسی ندارید.') }
  if (!tab.go(data.signedUrl)) useSystemStore.getState().setStorageError('مرورگر پنجرهٔ فایل را بست؛ باز شدن پنجره (Pop-up) را برای این سایت مجاز کنید.')
}
