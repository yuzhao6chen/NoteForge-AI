import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  Library,
  PenLine,
  RefreshCw,
  Server,
  Sparkles,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import WritingStudio from './pages/WritingStudio'
import ArticleAssessmentPage from './pages/ArticleAssessment'
import LibraryWorkspace from './pages/LibraryWorkspace'
import { getHealth } from './api/system'
import type { ArticleAssessmentSeed, WritingStudioSeed } from './types/workspace'

type AppPage = 'write' | 'assess' | 'library'
export type ApiStatus = 'checking' | 'online' | 'offline'

const pages: Array<{ id: AppPage; label: string; description: string; icon: LucideIcon }> = [
  {
    id: 'write',
    label: '写草稿',
    description: '把笔记整理成文章',
    icon: PenLine,
  },
  {
    id: 'assess',
    label: '体检文章',
    description: '判断文章是否值得发布',
    icon: ClipboardCheck,
  },
  {
    id: 'library',
    label: '作品库',
    description: '回看草稿、素材和版本',
    icon: Library,
  },
]

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('write')
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking')
  const [writingSeed, setWritingSeed] = useState<WritingStudioSeed | null>(null)
  const [assessmentSeed, setAssessmentSeed] = useState<ArticleAssessmentSeed | null>(null)
  const [libraryArticleId, setLibraryArticleId] = useState('')
  const currentPage = pages.find(page => page.id === activePage) || pages[0]

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [activePage])

  const checkApiStatus = useCallback(() => {
    setApiStatus(current => (current === 'online' ? current : 'checking'))
    return getHealth()
      .then(() => {
        setApiStatus('online')
      })
      .catch(() => {
        setApiStatus('offline')
      })
  }, [])

  useEffect(() => {
    checkApiStatus()

    const interval = window.setInterval(checkApiStatus, 15000)
    window.addEventListener('focus', checkApiStatus)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', checkApiStatus)
    }
  }, [checkApiStatus])

  const openWritingWithSeed = useCallback((seed: WritingStudioSeed) => {
    setWritingSeed(seed)
    setActivePage('write')
  }, [])

  const openAssessmentWithSeed = useCallback((seed: ArticleAssessmentSeed) => {
    setAssessmentSeed(seed)
    setActivePage('assess')
  }, [])

  return (
    <div className="studio">
      <aside className="app-sidebar" aria-label="NoteForge 导航">
        <div className="sidebar-brand">
          <span className="brand-mark">N</span>
          <div>
            <h1>NoteForge</h1>
            <p>AI Writing Studio</p>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="工作台">
          <span className="nav-kicker">工作台</span>
          {pages.map(page => {
            const Icon = page.icon
            const active = activePage === page.id
            return (
              <button
                key={page.id}
                className={active ? 'sidebar-link active' : 'sidebar-link'}
                aria-current={active ? 'page' : undefined}
                onClick={() => setActivePage(page.id)}
                type="button"
              >
                <Icon size={16} />
                <span>{page.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-note">
            <span>
              <Server size={15} />
            </span>
            <div>
              <b>自托管工作台</b>
              <small>文章与素材保存在后端</small>
            </div>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-title">
            <b>{currentPage.label}</b>
            <span>{currentPage.description}</span>
          </div>

          <div className="topbar-actions">
            <StatusPill status={apiStatus} onRefresh={checkApiStatus} />
            {apiStatus === 'online' && <span className="mode-chip online">
              <Sparkles size={15} />
              Demo 可用
            </span>}
          </div>
        </header>

        <div className="app-content">
          <div hidden={activePage !== 'write'}>
            <WritingStudio
              onOpenArticle={id => {
                setLibraryArticleId(id)
                setActivePage('library')
              }}
              active={activePage === 'write'}
              apiStatus={apiStatus}
              initialSeed={writingSeed}
              onSeedConsumed={() => setWritingSeed(null)}
            />
          </div>
          <div hidden={activePage !== 'assess'}>
            <ArticleAssessmentPage
              active={activePage === 'assess'}
              apiStatus={apiStatus}
              initialSeed={assessmentSeed}
              onSeedConsumed={() => setAssessmentSeed(null)}
            />
          </div>
          <div hidden={activePage !== 'library'}>
            <LibraryWorkspace
              requestedArticle={libraryArticleId}
              onRequestHandled={() => setLibraryArticleId('')}
              active={activePage === 'library'}
              apiStatus={apiStatus}
              onUseMaterial={openWritingWithSeed}
              onAssessArticle={openAssessmentWithSeed}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

function StatusPill({ status, onRefresh }: { status: ApiStatus; onRefresh: () => void }) {
  const online = status === 'online'
  const checking = status === 'checking'

  return (
    <button
      className={`connection-pill ${status}`}
      onClick={onRefresh}
      type="button"
      disabled={checking}
      title="重新检查后端连接"
    >
      {online ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
      {checking ? '连接检查中' : online ? '后端正常' : '后端未启动'}
      {!checking && <RefreshCw className="pill-refresh" size={13} />}
    </button>
  )
}
