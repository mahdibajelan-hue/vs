import { create } from 'zustand'
import { supabase } from '../lib/supabaseClient'

/**
 * Whether the office tile («سامانه هوشمند مدیریت دفاتر و صورت‌جلسات») shows for the signed-in user. Since «جلسات من»
 * every user has his own meetings there, so the tile shows to everyone signed in; `office` says whether he is also one of
 * the executive's office (the executive, an office manager, or a system admin). The data itself is closed by RLS either way.
 */
export const useOfficeMembership = create<{ member: boolean; office: boolean; askedFor: string | null; check: (userId: string) => Promise<void> }>()((set, get) => ({
  member: false,
  office: false,
  askedFor: null,
  check: async (userId) => {
    if (get().askedFor === userId) return
    set({ askedFor: userId, member: !!userId })
    const { data, error } = await supabase.rpc('ofc_role')
    set({ office: !error && !!data })
  },
}))
