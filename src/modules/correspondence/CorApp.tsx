import { useCallback, useEffect, useState } from 'react'
import { Handshake, Mail, Settings2 } from 'lucide-react'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { useDeepLinkStore } from '../../store/useDeepLinkStore'
import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { NavScroller } from '../../components/common/NavScroller'
import { useRemembered } from '../../lib/navMemory'
import '../issues/issues.css'
import '../finance/finance-dashboard.css'
import './correspondence.css'
import { ALL, useCorStore } from './store/useCorStore'
import { GENERAL, GENERAL_FA } from './lib/model'
import { supabase } from '../../lib/supabaseClient'
import type { AccordRow } from './lib/accord'
import { AccordGate } from './components/AccordGate'
import { AccordsPage } from './pages/AccordsPage'
import { LettersPage } from './pages/LettersPage'
import { SettingsPage } from './pages/SettingsPage'

type Tab = 'letters' | 'accords' | 'settings'
/** «مکاتبات»: the letters of a project (inside it), or of every project the person may read (from the home page). */
export function CorApp({ onExitToHub, onBackToRadar }: { onExitToHub: () => void; onBackToRadar: () => void }) {
  const projects = useMasterDataStore((s) => s.projects), mdLoaded = useMasterDataStore((s) => s.loaded), fetchMd = useMasterDataStore((s) => s.fetchAll)
  const context = useProjectContextStore((s) => s.projectId)
  const { loaded, error, load, refreshWork, can, due, readDue } = useCorStore()
  useCorStore((s) => s.people)
  const [tab, setTab] = useRemembered<Tab>('tab', 'letters', (v) => v === 'letters' || v === 'accords' || v === 'settings', 'tab')
  const [chosen, setChosen] = useRemembered<string | null>('projectId', null, (v) => v === null || typeof v === 'string', 'p')
  const [openId, setOpenId] = useState<string | null>(null), [accordId, setAccordId] = useState<string | null>(null), [accords, setAccords] = useState<AccordRow[] | null>(null)
  const pending = useDeepLinkStore((s) => s.pending)
  useEffect(() => { if (!mdLoaded) fetchMd() }, [mdLoaded, fetchMd])
  useEffect(() => { if (pending?.module !== 'correspondence') return; const accord = useCorStore.getState().work.some((w) => w.kind.startsWith('accord') && w.letterId === pending.recordId); setTab(accord ? 'accords' : 'letters'); (accord ? setAccordId : setOpenId)(useCorStore.getState().work.some((w) => w.kind === 'accord' && w.projectId === pending.recordId) ? null : pending.recordId); useDeepLinkStore.getState().clear() }, [pending, setTab])
  const projectId = context ?? (chosen && (projects.some((p) => p.id === chosen) || (chosen === GENERAL && can(GENERAL, 'view'))) ? chosen : ALL)
  // the agreement comes first: what has to be signed is asked before the letters are shown
  const [asked1, setAsked1] = useState(false), [later, setLater] = useState(false)
  useEffect(() => { void readDue().finally(() => setAsked1(true)) }, [readDue])
  useEffect(() => { void load(projectId); void refreshWork(true) }, [projectId, load, refreshWork])
  const manage = projectId === ALL ? projects.some((p) => can(p.id, 'manage')) : can(projectId, 'manage')
  // the agreements of this project, and those meant for all of them; a server that does not keep them yet has no such page
  const readAccords = useCallback(async () => { const { data, error } = await supabase.rpc('cor_accords_look', { p_project: projectId === ALL || projectId === GENERAL ? null : projectId, p_all: projectId === ALL }); setAccords(error ? null : (data ?? []) as AccordRow[]) }, [projectId])
  useEffect(() => { void readAccords() }, [readAccords])
  const agree = accords !== null && (accords.length > 0 || manage || can(projectId, 'sign')), asked = accords?.filter((a) => a.mine && a.status === 'waiting').length ?? 0
  const cur = tab === 'settings' && manage ? 'settings' : tab === 'accords' && agree ? 'accords' : 'letters', name = projects.find((p) => p.id === projectId)?.officialName ?? ''
  const shut = projectId === ALL ? due : due.filter((d) => d.project_id === projectId), others = projectId === ALL && (projects.some((p) => can(p.id, 'view')) || can(GENERAL, 'view'))
  const gate = shut.length > 0 && !(later && others)
  const signed = async () => { await readDue(); await Promise.all([load(projectId), refreshWork(true), readAccords()]) }
  return (
    <div className="im-root fn-root cor-root" dir="rtl">
      <header className="im-head no-print">
        <div className="im-head-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <span className="im-logo cor-logo" aria-hidden><Mail size={22} /></span>
            <div style={{ minWidth: 0, lineHeight: 1.3 }}><h1 className="im-head-title">مکاتبات</h1><p className="im-head-eyebrow">Correspondence</p></div>
          </div>
          <div className="im-actions" style={{ minWidth: 0 }}>
            {context ? <span className="im-select-pill" style={{ pointerEvents: 'none' }}>{name}</span>
              : <select className="im-select-pill" value={projectId} onChange={(e) => setChosen(e.target.value === ALL ? null : e.target.value)} aria-label="پروژه"><option value={ALL}>همهٔ پروژه‌ها</option>{can(GENERAL, 'view') && <option value={GENERAL}>{GENERAL_FA}</option>}{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select>}
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
          </div>
        </div>
        {(manage || agree) && !gate && <NavScroller label="بخش‌های مکاتبات"><nav className="im-nav" role="tablist" aria-label="بخش‌های مکاتبات">
          {([['letters', 'نامه‌ها', Mail, '#6366f1'], ['accords', 'توافق‌نامه‌ها', Handshake, '#0d9488'], ['settings', 'تنظیمات', Settings2, '#64748b']] as const).filter(([id]) => (id === 'accords' ? agree : id !== 'settings' || manage)).map(([id, label, Icon, c]) => <button key={id} role="tab" aria-selected={cur === id} className="im-nav-tab" style={{ ['--c' as string]: c }} onClick={() => setTab(id)}><Icon size={15} aria-hidden />{label}{id === 'accords' && asked > 0 && <em className="cor-nav-n">{asked.toLocaleString('fa-IR')}</em>}</button>)}
        </nav></NavScroller>}
      </header>
      <StorageErrorBanner />
      <main className="im-main" id="im-main"><div className="im-page" key={`${cur}:${projectId}`}>
        {error ? <div className="im-card im-empty" role="alert">{error} <button className="im-btn im-btn-sm" onClick={() => void load(projectId)}>تلاش دوباره</button></div>
          : !loaded || !mdLoaded || !asked1 ? <div className="im-skeleton" style={{ height: 260, borderRadius: 18 }} />
            : gate ? <AccordGate key={shut.map((d) => d.id).join()} list={shut} onChange={() => void signed()} onAgain={() => void readDue(true)} onLater={others ? () => setLater(true) : undefined} /> : cur === 'accords' ? <AccordsPage list={accords ?? []} reload={() => void readAccords()} nameOf={(id) => projects.find((p) => p.id === id)?.officialName ?? ''} openId={accordId} setOpenId={setAccordId} /> : cur === 'settings' ? <SettingsPage projectId={projectId === GENERAL ? ALL : projectId} /> : <LettersPage projectId={projectId} inProject={!!context} onProject={setChosen} openId={openId} setOpenId={setOpenId} />}
      </div></main>
    </div>
  )
}
