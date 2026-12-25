import { BrainCircuit, Database, FileCheck2, Gift, Scale, ShieldCheck, UserCheck, Users } from 'lucide-react'
import { RolesPage } from '../modules/usercenter/pages/RolesPage'
import { SecurityAdminPage } from './security/SecurityAdminPage'
import { AiStatusPage } from './ai/AiStatusPage'
import { GreetingsPage } from './greetings/GreetingsPage'
import { EsignCenter } from './esign/EsignCenter'
import { IdentityDesk } from '../components/Auth/account/IdentityDesk'
import { useAuthStore } from '../store/useAuthStore'
import { useDeepLinkStore } from '../store/useDeepLinkStore'
import { UserCenterApp } from '../modules/usercenter/UserCenterApp'
import { MasterDataApp } from '../modules/masterdata/MasterDataApp'
import { ModuleHeaderActions } from '../components/common/ModuleHeaderActions'
import { useRemembered } from '../lib/navMemory'

type Tab = 'users' | 'roles' | 'masterdata' | 'security' | 'greetings' | 'ai' | 'esign' | 'levels'

/**
 * Shell for the admin-gated 'admin' hub module — two tabs sharing one header/back-button:
 * "کاربران" (the User 360° Management Center) and "داده‌های پایه" (the new
 * centralized Organization/Portfolio/Program/Project master data, see
 * supabase/schema.sql section 12). Both are admin-only, mirroring RASTA's own Master Data
 * nav sketch which nests Users alongside Organizations/Portfolios/Programs/Projects.
 */
export function AdminApp({ onExitToHub, onBackToRadar }: { onExitToHub: () => void; onBackToRadar: () => void }) {
  const isAdmin = useAuthStore((s) => s.profile?.isAdmin ?? false)
  // «تغییر ناظران» in the supervision module lands straight on master data → that project's team
  const [tab, setTab] = useRemembered<Tab>('tab', () => (useDeepLinkStore.getState().pending?.module === 'admin' ? 'masterdata' : 'users'), (v) => v === 'users' || v === 'roles' || v === 'masterdata' || v === 'security' || v === 'greetings' || v === 'ai' || v === 'esign' || v === 'levels', 'tab')

  if (!isAdmin) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 p-8" style={{ background: 'var(--bg-app)' }}>
        <p className="text-sm text-muted">این بخش فقط برای ادمین سامانه در دسترس است.</p>
        <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
      </div>
    )
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden" style={{ background: 'var(--bg-app)' }}>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 glass-panel !rounded-none border-t-0 border-x-0 px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="m-0 text-[14.5px] font-extrabold">مدیریت کاربران و داده‌های پایه</h1>
          <span className="flex max-w-full items-center gap-1 overflow-x-auto">
          <TabButton active={tab === 'users'} icon={Users} label="افراد" onClick={() => setTab('users')} />
          <TabButton active={tab === 'roles'} icon={Scale} label="سمت‌ها و دسترسی‌ها" onClick={() => setTab('roles')} />
          <TabButton active={tab === 'masterdata'} icon={Database} label="داده‌های پایه" onClick={() => setTab('masterdata')} />
          <TabButton active={tab === 'security'} icon={ShieldCheck} label="امنیت و پیامک" onClick={() => setTab('security')} />
          <TabButton active={tab === 'esign' || tab === 'levels'} icon={FileCheck2} label="امضا و احراز هویت" onClick={() => setTab(tab === 'levels' ? 'levels' : 'esign')} />
          <TabButton active={tab === 'greetings'} icon={Gift} label="تبریک‌ها" onClick={() => setTab('greetings')} />
          <TabButton active={tab === 'ai'} icon={BrainCircuit} label="هوش مصنوعی" onClick={() => setTab('ai')} />
          </span>
        </div>
        <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
      </header>

      <div className="min-h-0 flex-1 flex flex-col">{tab === 'users' ? <UserCenterApp /> : tab === 'roles' ? <RolesPage /> : tab === 'security' ? <div className="min-h-0 flex-1 overflow-y-auto"><SecurityAdminPage /></div> : tab === 'greetings' ? <div className="min-h-0 flex-1 overflow-y-auto"><GreetingsPage /></div> : tab === 'ai' ? <div className="min-h-0 flex-1 overflow-y-auto"><AiStatusPage /></div> : tab === 'esign' || tab === 'levels' ? <TrustTab sub={tab} onSub={setTab} /> : <MasterDataApp />}</div>
    </div>
  )
}

/**
 * «امضا و احراز هویت»: the two trust pages under one tab — who is verified at which level (the in-person desk) and
 * the signed documents with their validity. Each person's own level and authorities also show in their person file.
 */
function TrustTab({ sub, onSub }: { sub: 'esign' | 'levels'; onSub: (t: Tab) => void }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex justify-center gap-1 px-3 pt-3" role="tablist" aria-label="امضا و احراز هویت">
        <SubTab active={sub === 'levels'} icon={UserCheck} label="سطح احراز هویت افراد" onClick={() => onSub('levels')} />
        <SubTab active={sub === 'esign'} icon={FileCheck2} label="اسناد امضاشده و اعتبار" onClick={() => onSub('esign')} />
      </div>
      {sub === 'levels' ? <div style={{ maxWidth: 860, margin: '0 auto', padding: '16px' }}><IdentityDesk /></div> : <EsignCenter />}
    </div>
  )
}

function SubTab({ active, icon: Icon, label, onClick }: { active: boolean; icon: typeof Users; label: string; onClick: () => void }) {
  return (
    <button role="tab" aria-selected={active} onClick={onClick}
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] transition-colors ${active ? 'border-brand-500/40 bg-brand-500/15 text-brand-300 font-medium' : 'border-white/10 text-secondary hover:bg-white/5'}`}>
      <Icon size={14} /> {label}
    </button>
  )
}

function TabButton({ active, icon: Icon, label, onClick }: { active: boolean; icon: typeof Users; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm transition-colors ${
        active ? 'bg-brand-500/15 text-brand-300 font-medium' : 'text-secondary hover:bg-white/5'
      }`}
    >
      <Icon size={15} />
      {label}
    </button>
  )
}
