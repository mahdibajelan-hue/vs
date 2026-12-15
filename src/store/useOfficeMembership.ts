import { create } from 'zustand'
import { supabase } from '../lib/supabaseClient'

/**
 * Whether the signed-in user belongs to the executive's office (the executive, an office manager, or a system admin).
 * The office tile shows only to them; the data itself is closed by RLS either way. Asked once per sign-in.
 */
export const useOfficeMembership = create<{ member: boolean; askedFor: string | null; check: (userId: string) => Promise<void> }>()((set, get) => ({
  member: false,
  askedFor: null,
  check: async (userId) => {
    if (get().askedFor === userId) return
    set({ askedFor: userId })
    const { data, error } = await supabase.rpc('ofc_role')
    if (!error && data) { set({ member: true }); return }
    // not in the office: the minutes centre is still open to project members, participants and action owners
    const mn = await supabase.rpc('ofc_mn_access')
    set({ member: !mn.error && !!mn.data })
  },
}))
