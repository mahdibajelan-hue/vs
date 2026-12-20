import { create } from 'zustand'
import { supabase } from '../lib/supabaseClient'

/**
 * Whether the office tile («سامانه هوشمند مدیریت دفاتر و صورت‌جلسات») shows for the signed-in user: the executive's
 * office, the unit heads the executive named («جلسات من» and writing minutes), and anyone who takes part in minutes
 * (to read, sign or carry out resolutions). The data itself is closed by RLS either way. Asked once per sign-in.
 */
export const useOfficeMembership = create<{ member: boolean; askedFor: string | null; check: (userId: string) => Promise<void> }>()((set, get) => ({
  member: false,
  askedFor: null,
  check: async (userId) => {
    if (get().askedFor === userId) return
    set({ askedFor: userId })
    const { data, error } = await supabase.rpc('ofc_role')
    if (!error && data) { set({ member: true }); return }
    // ofc_mn_access covers the unit heads (they may write minutes) and the minutes' participants and action owners
    const mn = await supabase.rpc('ofc_mn_access')
    set({ member: !mn.error && !!mn.data })
  },
}))
