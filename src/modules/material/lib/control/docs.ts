import { supabase } from '../../../../lib/supabaseClient'
import { useSystemStore } from '../../../../store/useSystemStore'

/** opens a file of the module (private bucket «mtl-docs») in a new tab */
export async function openDoc(path: string): Promise<void> {
  // files of the module start with their project; the older evidence of stages and inspections lies in the shared bucket of finance
  const bucket = /^(material-stages|material-inspection)\//.test(path) ? 'finance-docs' : 'mtl-docs'
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 600)
  if (error || !data) return useSystemStore.getState().setStorageError('فایل باز نشد؛ شاید حذف شده یا به این پروژه دسترسی ندارید.')
  window.open(data.signedUrl, '_blank', 'noopener')
}
