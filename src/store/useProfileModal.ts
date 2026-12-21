import { create } from 'zustand'

export type ProfileTab = 'info' | 'identity' | 'neda' | 'security'
/** «پروفایل من», openable from anywhere (e.g. «اتصال به ندا» in a module points here) */
export const useProfileModal = create<{ open: boolean; tab: ProfileTab; show: (tab?: ProfileTab) => void; hide: () => void }>()((set) => ({
  open: false,
  tab: 'info',
  show: (tab = 'info') => set({ open: true, tab }),
  hide: () => set({ open: false }),
}))
