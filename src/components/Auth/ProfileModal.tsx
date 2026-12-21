import { Modal } from '../common/Modal'
import { ProfileForm } from './ProfileForm'
import { MyTwoStep } from './twostep/MyTwoStep'
import { MyEsign } from './account/MyEsign'
import { NedaLink } from './account/NedaLink'
import { MyIdentity } from './account/MyIdentity'
import { useProfileModal, type ProfileTab } from '../../store/useProfileModal'
import { useState } from 'react'

/** «پروفایل من» from the header, for everyone: details and password, «ندا» (Bale), and the two-step sign-in */
export function ProfileModal({ onClose, initialTab = 'info' }: { onClose: () => void; initialTab?: ProfileTab }) {
  const [tab, setTab] = useState<ProfileTab>(initialTab)
  return (
    <Modal title="پروفایل من" subtitle="مشخصات و رمز، سطح احراز هویت، اتصال به ربات «ندا» و ورود دومرحله‌ای" onClose={onClose} width="max-w-md">
      <div className="ts-tabs" role="tablist" style={{ marginBottom: 14, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <button type="button" role="tab" aria-selected={tab === 'info'} onClick={() => setTab('info')}>مشخصات و رمز</button>
        <button type="button" role="tab" aria-selected={tab === 'identity'} onClick={() => setTab('identity')}>احراز هویت من</button>
        <button type="button" role="tab" aria-selected={tab === 'neda'} onClick={() => setTab('neda')}>بله (ندا)</button>
        <button type="button" role="tab" aria-selected={tab === 'security'} onClick={() => setTab('security')}>دومرحله‌ای و امضا</button>
      </div>
      {tab === 'info' ? <ProfileForm mode="edit" onSaved={onClose} /> : tab === 'identity' ? <MyIdentity onGo={setTab} /> : tab === 'neda' ? <NedaLink /> : <><MyTwoStep /><MyEsign /></>}
    </Modal>
  )
}

/** the profile opened from anywhere (a module's «اتصال به ندا») */
export function ProfileModalHost() {
  const { open, tab, hide } = useProfileModal()
  return open ? <ProfileModal key={tab} initialTab={tab} onClose={hide} /> : null
}
