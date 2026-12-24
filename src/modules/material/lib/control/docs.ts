import { supabase } from '../../../../lib/supabaseClient'
import { useSystemStore } from '../../../../store/useSystemStore'

/** opens a file of the letters and prices (private bucket «mtl-docs») in a new tab */
export async function openDoc(path: string): Promise<void> {
  const { data, error } = await supabase.storage.from('mtl-docs').createSignedUrl(path, 600)
  if (error || !data) return useSystemStore.getState().setStorageError('فایل باز نشد؛ شاید حذف شده یا به این پروژه دسترسی ندارید.')
  window.open(data.signedUrl, '_blank', 'noopener')
}
