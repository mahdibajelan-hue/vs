import './lib/viewAs' // first: a tab opened «from his eyes» must be set apart before anything reads
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './index.css'
import { RootApp } from './RootApp.tsx'
import { ViewAsBar } from './components/common/ViewAsBar'
import { UpdateNotice } from './components/common/UpdateNotice'
import { installLiveRefresh } from './lib/liveRefresh'
import { installUrlNav } from './lib/urlNav'

installLiveRefresh()
installUrlNav()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootApp />
    <UpdateNotice />
    <ViewAsBar />
  </StrictMode>,
)
