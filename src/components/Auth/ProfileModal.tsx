import { useState } from 'react'
import { Modal } from '../common/Modal'
import { ProfileForm } from './ProfileForm'
import { MyTwoStep } from './twostep/MyTwoStep'

/** «پروفایل من» from the header, for everyone: details and password, and the two-step sign-in of one's own account */
export function ProfileModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'info' | 'security'>('info')
  return (
    <Modal title="پروفایل من" subtitle="مشخصات، رمز عبور و ورود دومرحله‌ای" onClose={onClose} width="max-w-md">
      <div className="ts-tabs" role="tablist" style={{ marginBottom: 14 }}>
        <button type="button" role="tab" aria-selected={tab === 'info'} onClick={() => setTab('info')}>مشخصات و رمز</button>
        <button type="button" role="tab" aria-selected={tab === 'security'} onClick={() => setTab('security')}>ورود دومرحله‌ای</button>
      </div>
      {tab === 'info' ? <ProfileForm mode="edit" onSaved={onClose} /> : <MyTwoStep />}
    </Modal>
  )
}
