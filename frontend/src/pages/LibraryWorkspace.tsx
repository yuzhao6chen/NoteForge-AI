import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen, Check, ChevronDown, ClipboardCheck, Copy, Download, FileText, GitCompare,
  Library, PenLine, RefreshCw, RotateCcw, Save, Search, Send,
} from 'lucide-react'
import type { ApiStatus } from '../App'
import {
  ArticleSummary, ArticleVersion, getArticle, getArticleVersion, getMaterial, listArticles,
  listArticleVersions, listMaterials, MaterialSummary, saveArticle, StoredArticle, StoredMaterial,
} from '../api/library'
import type { ArticleAssessmentSeed, WritingStudioSeed } from '../types/workspace'
import { useUnsavedChanges } from '../utils/useUnsavedChanges'

type LibraryMode = 'articles' | 'materials'
type CopyState = 'idle' | 'copied' | 'failed'
type Draft = Pick<StoredArticle, 'title' | 'platform' | 'status' | 'outline' | 'body_content'>

interface DiffRow {
  kind: 'same' | 'added' | 'removed'
  text: string
}

const statusLabels: Record<string, string> = { draft: '草稿', edited: '已编辑', final: '定稿', demo: 'Demo' }
const platformLabels: Record<string, string> = { wechat: '公众号', blog: '博客' }

interface LibraryWorkspaceProps {
  active: boolean
  requestedArticle: string
  onRequestHandled: () => void
  apiStatus: ApiStatus
  onUseMaterial: (seed: WritingStudioSeed) => void
  onAssessArticle: (seed: ArticleAssessmentSeed) => void
}

function differs(a: Draft, b: Draft) {
  return a.title !== b.title || a.platform !== b.platform || a.status !== b.status ||
    (a.outline || '') !== (b.outline || '') || a.body_content !== b.body_content
}

function downloadDraft(draft: Draft) {
  const file = new Blob([`# ${draft.title.trim()}\n\n${draft.body_content}`], { type: 'text/markdown;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = (draft.title.trim().replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '未命名文章') + '.md'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function LibraryWorkspace({
  active, apiStatus, requestedArticle, onRequestHandled, onUseMaterial, onAssessArticle,
}: LibraryWorkspaceProps) {
  const [mode, setMode] = useState<LibraryMode>('articles')
  const [query, setQuery] = useState('')
  const [articles, setArticles] = useState<ArticleSummary[]>([])
  const [materials, setMaterials] = useState<MaterialSummary[]>([])
  const [article, setArticle] = useState<StoredArticle | null>(null)
  const [material, setMaterial] = useState<StoredMaterial | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [changeNote, setChangeNote] = useState('')
  const [comparing, setComparing] = useState(false)
  const [busy, setBusy] = useState<'loading' | 'saving' | null>(null)
  const [error, setError] = useState('')
  const [copyState, setCopyState] = useState<CopyState>('idle')

  const apiReady = apiStatus === 'online'
  const dirty = Boolean(article && draft && differs(article, draft))
  const canSave = !busy && apiReady && dirty && Boolean(draft?.title.trim() && draft.body_content.trim())
  const keyword = query.trim().toLowerCase()
  const matches = (item: ArticleSummary | MaterialSummary) => [
    item.title, item.preview, 'status' in item ? statusLabels[item.status] : item.source_name,
  ].some(field => field?.toLowerCase().includes(keyword))
  const visibleItems = (mode === 'articles' ? articles : materials).filter(matches)
  useUnsavedChanges(dirty)

  useEffect(() => {
    if (active && apiReady && !busy && !requestedArticle) void refreshLibrary(false)
  }, [active, apiReady])

  useEffect(() => {
    if (!active || !apiReady || busy || !requestedArticle) return
    onRequestHandled()
    if (dirty && (article?.id === requestedArticle || !confirmDiscard())) return
    setQuery('')
    void refreshLibrary(false, requestedArticle)
  }, [active, apiReady, busy, requestedArticle, onRequestHandled])

  function loadDraft(value: Draft | null, note = '') {
    setDraft(value)
    setChangeNote(note)
    setComparing(false)
    setError('')
  }

  function confirmDiscard() {
    return !dirty || window.confirm('当前文章有未保存的修改，确定放弃这些修改？')
  }

  async function readSelection(nextMode: LibraryMode, id?: string) {
    const nextArticle = nextMode === 'articles' && id ? await getArticle(id) : null
    const nextMaterial = nextMode === 'materials' && id ? await getMaterial(id) : null
    setMode(nextMode)
    setArticle(nextArticle)
    setMaterial(nextMaterial)
    setCopyState('idle')
    loadDraft(nextArticle)
  }

  async function refreshLibrary(manual: boolean, targetId?: string) {
    if (!apiReady || busy || (manual && !confirmDiscard())) return
    setBusy('loading')
    setError('')
    try {
      const [nextArticles, nextMaterials] = await Promise.all([listArticles(), listMaterials()])
      setArticles(nextArticles)
      setMaterials(nextMaterials)
      if (targetId) {
        await readSelection('articles', targetId)
        return
      }
      // Returning from another workspace must never replace a pending edit.
      if (!manual && dirty) return
      const items = mode === 'articles' ? nextArticles : nextMaterials
      const id = article?.id || material?.id
      await readSelection(mode, items.find(item => item.id === id)?.id || items[0]?.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取作品库失败')
    } finally {
      setBusy(null)
    }
  }

  async function selectItem(nextMode: LibraryMode, id?: string) {
    if (!apiReady || busy || (mode === nextMode && (!id || id === article?.id || id === material?.id))) return
    if (!confirmDiscard()) return
    setBusy('loading')
    setError('')
    try {
      const items = nextMode === 'articles' ? articles : materials
      await readSelection(nextMode, id || items[0]?.id)
      if (mode !== nextMode) setQuery('')
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法打开所选内容')
    } finally {
      setBusy(null)
    }
  }

  async function handleSaveArticle() {
    if (!article || !draft || !canSave) return
    setError('')
    setBusy('saving')
    try {
      const saved = await saveArticle(article.id, {
        title: draft.title.trim(),
        content: draft.body_content,
        platform: draft.platform,
        outline: draft.outline,
        status: draft.status,
        change_note: changeNote.trim() || '手动修订',
        expected_version_count: article.version_count,
      })
      setArticle(saved)
      setArticles(current => [saved, ...current.filter(item => item.id !== saved.id)])
      loadDraft(saved)
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存文章失败')
    } finally {
      setBusy(null)
    }
  }

  function handleUseMaterial() {
    if (!material) return
    onUseMaterial({
      id: `library-material-${material.id}-${Date.now()}`,
      materialTitle: material.title,
      sourceName: material.source_name,
      content: material.body_content,
    })
  }

  async function handleCopyBody() {
    const text = draft?.body_content || material?.body_content || ''
    if (!text.trim()) return
    try {
      await navigator.clipboard.writeText(text)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    } finally {
      window.setTimeout(() => setCopyState('idle'), 1600)
    }
  }

  return (
    <main className={`studio-shell library-shell${busy ? ' is-loading' : ''}`}>
      <section className="compose-section library-index">
        <div className="library-heading">
          <h2>作品库</h2>
          <button className="secondary compact" onClick={() => refreshLibrary(true)} disabled={!apiReady || !!busy}>
            <RefreshCw size={14} />刷新
          </button>
        </div>
        <div className="tabs library-tabs" aria-label="作品库类型">
          <button className={mode === 'articles' ? 'active' : ''} onClick={() => selectItem('articles')} disabled={!!busy || !apiReady}>
            文章 {articles.length}
          </button>
          <button className={mode === 'materials' ? 'active' : ''} onClick={() => selectItem('materials')} disabled={!!busy || !apiReady}>
            素材 {materials.length}
          </button>
        </div>
        <div className="library-search">
          <Search size={16} />
          <input aria-label="搜索作品库" type="search" placeholder={mode === 'articles' ? '搜索标题、摘要或状态' : '搜索标题、摘要或来源'}
            value={query} onChange={e => setQuery(e.target.value)} />
        </div>

        <div className="library-list">
          {visibleItems.map(item => {
            const selected = item.id === (article?.id || material?.id)
            const isArticle = 'status' in item
            return (
              <button key={item.id} type="button" aria-pressed={selected} disabled={!apiReady || !!busy}
                className={selected ? 'library-list-item active' : 'library-list-item'} onClick={() => selectItem(mode, item.id)}>
                {isArticle ? <FileText size={16} /> : <BookOpen size={16} />}
                <span>
                  <b title={item.title}>{item.title}</b>
                  {item.preview && <em>{item.preview}</em>}
                  <small>
                    {isArticle ? `${statusLabels[item.status] || item.status} · ${item.version_count || 0} 个版本` : item.source_name || item.source_type || '素材'}
                    {' · '}{(isArticle ? item.updated_at : item.created_at)?.slice(0, 16)}
                  </small>
                </span>
              </button>
            )
          })}
          {!visibleItems.length && <p className="muted library-empty-note">
            {!apiReady ? '连接后端后可读取作品库。' : busy ? '正在读取…' : keyword ? '没有匹配的结果，请换个关键词。' :
              mode === 'articles' ? '生成草稿后，文章会保存在这里。' : '生成草稿后，原始素材会保存在这里。'}
          </p>}
        </div>
      </section>

      <div className="library-detail">
        {error && <div className="error" role="alert">{error}</div>}
        {article && draft ? (
          <fieldset className="content-section library-editor" disabled={!!busy}>
            <div className="library-heading">
              <div className="document-status" role="status">
                <span className={dirty ? 'pending' : ''}>
                  {dirty ? <PenLine size={14} /> : <Check size={14} />}
                  {busy === 'saving' ? '保存中…' : dirty ? '未保存' : '已保存'}
                </span>
                {article.version_count > 0 && <b>v{article.version_count}</b>}
                <span>{draft.body_content.length} 字符</span>
              </div>
              <div className="draft-actions">
                <button className="secondary compact" onClick={handleCopyBody} disabled={!draft.body_content.trim()}>
                  {copyState === 'copied' ? <Check size={15} /> : <Copy size={15} />}
                  {copyState === 'copied' ? '已复制' : copyState === 'failed' ? '复制失败' : '复制'}
                </button>
                <button className="secondary compact" onClick={() => downloadDraft(draft)} disabled={!draft.body_content.trim()}>
                  <Download size={15} />下载 .md
                </button>
                <button className="secondary compact" disabled={!draft.body_content.trim()} onClick={() => onAssessArticle({
                  id: `library-article-${article.id}-${Date.now()}`,
                  title: draft.title, content: draft.body_content,
                })}>
                  <ClipboardCheck size={15} />送去体检
                </button>
              </div>
            </div>
            <textarea aria-label="文章标题" className="library-title" placeholder="输入文章标题" value={draft.title}
              rows={1} maxLength={200} onChange={e => setDraft({ ...draft, title: e.target.value.replace(/\n/g, ' ') })} />
            <div className="library-toolbar">
              <div className="tabs library-tabs" aria-label="编辑视图">
                <button className={!comparing ? 'active' : ''} onClick={() => setComparing(false)}><PenLine size={15} />编辑正文</button>
                <button className={comparing ? 'active' : ''} onClick={() => setComparing(true)}><GitCompare size={15} />版本对比</button>
              </div>
              <div className="library-settings">
                <select aria-label="平台" value={draft.platform} onChange={e => setDraft({ ...draft, platform: e.target.value })}>
                  {Object.entries(platformLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <select aria-label="状态" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}>
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
            </div>
            {comparing ? (
              <VersionHistory article={article} draft={draft} onRestore={version => {
                if (confirmDiscard()) loadDraft(version, `恢复自 v${version.version_no}`)
              }} />
            ) : (
              <>
                <details className="subtle-details library-outline" key={article.id}>
                  <summary><ChevronDown size={15} />文章大纲</summary>
                  <textarea aria-label="文章大纲" value={draft.outline || ''} rows={5}
                    onChange={e => setDraft({ ...draft, outline: e.target.value })} />
                </details>
                <textarea aria-label="文章正文" className="article-editor library-article-editor" value={draft.body_content}
                  onChange={e => setDraft({ ...draft, body_content: e.target.value })} />
              </>
            )}
            <div className="library-save">
              <input aria-label="版本说明" placeholder="版本说明（选填）" maxLength={255} value={changeNote} onChange={e => setChangeNote(e.target.value)} />
              <button className="secondary" disabled={!dirty} onClick={() => { if (confirmDiscard()) loadDraft(article) }}>
                <RotateCcw size={16} />撤销修改
              </button>
              <button className="primary" onClick={handleSaveArticle} disabled={!canSave}>
                <Save size={16} />保存版本
              </button>
            </div>
            {dirty && (!draft.title.trim() || !draft.body_content.trim()) && <p className="muted">请补全标题和正文再保存。</p>}
          </fieldset>
        ) : material ? (
          <MaterialLibraryDetail material={material} copyState={copyState} onCopy={handleCopyBody} onUseMaterial={handleUseMaterial} />
        ) : (
          <section className="empty-state library-empty-state">
            <div>
              <Library size={28} />
              <h2>{busy ? '正在读取作品…' : '还没有打开作品'}</h2>
              <p>选择文章继续编辑，或选择素材开始写作。</p>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

function VersionHistory({ article, draft, onRestore }: {
  article: StoredArticle
  draft: Draft
  onRestore: (version: ArticleVersion & Draft) => void
}) {
  const [versions, setVersions] = useState<ArticleVersion[]>([])
  const [versionNo, setVersionNo] = useState<number>()
  const [selected, setSelected] = useState<ArticleVersion | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listArticleVersions(article.id).then(items => {
      if (cancelled) return
      setVersions(items)
      const previous = differs(article, draft) ? items[0] : items[1] || items[0]
      setVersionNo(previous?.version_no)
    }).catch(e => {
      if (!cancelled) setError(e instanceof Error ? e.message : '读取版本失败')
    })
    return () => { cancelled = true }
  }, [article.id])

  useEffect(() => {
    if (!versionNo) return
    let cancelled = false
    setError('')
    getArticleVersion(article.id, versionNo).then(item => {
      if (!cancelled) setSelected(item)
    }).catch(e => {
      if (!cancelled) setError(e instanceof Error ? e.message : '读取版本失败')
    })
    return () => { cancelled = true }
  }, [article.id, versionNo])

  const rows = useMemo(() => buildLineDiff(selected?.body_content || '', draft.body_content), [selected, draft.body_content])
  if (!article.version_count) return <p className="muted">这篇文章还没有历史版本。首次保存修改时将同时保留原稿。</p>
  const version = selected?.body_content !== undefined ? { ...selected, body_content: selected.body_content } : null
  const added = rows?.filter(row => row.kind === 'added').length
  const removed = rows?.filter(row => row.kind === 'removed').length

  return (
    <section className="version-section">
      <div className="version-picker">
        <select aria-label="对比版本" value={versionNo ?? ''} onChange={e => {
          setSelected(null)
          setVersionNo(Number(e.target.value))
        }}>
          {versions.map(item => (
            <option key={item.version_id} value={item.version_no}>
              v{item.version_no} · {item.change_note || '未填写说明'} · {item.created_at}
            </option>
          ))}
        </select>
        <button className="secondary" disabled={!version || !differs(version, draft)}
          onClick={() => version && onRestore(version)}><RotateCcw size={15} />载入此版本</button>
      </div>
      {error ? <div className="error" role="alert">{error}</div> : !version ? <p className="muted">正在读取版本…</p> : (
        <>
          <div className="version-meta">
            <b>v{version.version_no} → 当前编辑稿</b>
            {rows && <span>正文新增 {added} 行 · 删除 {removed} 行</span>}
          </div>
          {version.title !== draft.title && <p>原标题为「{version.title}」</p>}
          {version.status !== draft.status && <p>原状态为{statusLabels[version.status] || version.status}</p>}
          {version.platform !== draft.platform && <p>原平台为{platformLabels[version.platform] || version.platform}</p>}
          {(version.outline || '') !== (draft.outline || '') && <details className="subtle-details">
            <summary><ChevronDown size={15} />大纲有变化，查看原大纲</summary>
            <pre>{version.outline || '无大纲'}</pre>
          </details>}
          {!rows ? <details open className="subtle-details">
            <summary>改动范围较大，展开查看历史正文</summary>
            <pre>{version.body_content}</pre>
          </details> : !added && !removed ? <p className="muted">两版正文一致。</p> : (
            <div className="diff-view">
              {rows.map((row, idx) => (
                <div className={`diff-row ${row.kind}`} key={idx}>
                  <span>{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ''}</span>
                  <p>{row.text || (row.kind === 'same' ? '' : ' ')}</p>
                </div>
              ))}
            </div>
          )}
          <p className="muted">载入后可以继续编辑。点击「保存版本」才会生成新版本，历史记录会保留。</p>
        </>
      )}
    </section>
  )
}

function MaterialLibraryDetail({
  material,
  copyState,
  onCopy,
  onUseMaterial,
}: {
  material: StoredMaterial
  copyState: CopyState
  onCopy: () => void
  onUseMaterial: () => void
}) {
  const summary = material.summary || material.preview || '这份素材还没有摘要。'

  return (
    <>
      <section className="result-summary library-summary">
        <div className="result-title-block">
          <span className="eyebrow">Material</span>
          <h2>{material.title}</h2>
          <p>{summary}</p>
        </div>
        <div className="metric-grid">
          <LibraryMetric label="来源" value={material.source_name || '-'} />
          <LibraryMetric label="类型" value={material.source_type === 'book' ? '书籍' : material.source_type || '-'} />
          <LibraryMetric label="字数" value={String((material.body_content || '').length)} />
          <LibraryMetric label="创建" value={material.created_at || '-'} />
        </div>
      </section>

      <section className="content-section">
        <div className="section-heading compact-heading">
          <div>
            <h2>素材正文</h2>
            <p className="muted">可以复制，也可以直接带回写作页作为新草稿素材。</p>
          </div>
          <div className="draft-actions">
            <button className="secondary" onClick={onCopy}>
              {copyState === 'copied' ? <Check size={16} /> : <Copy size={16} />}
              {copyState === 'copied' ? '已复制' : copyState === 'failed' ? '复制失败' : '复制'}
            </button>
            <button className="primary" onClick={onUseMaterial}>
              <Send size={16} />
              用作草稿素材
            </button>
          </div>
        </div>
        <pre className="material-reader">{material.body_content}</pre>
      </section>
    </>
  )
}

function LibraryMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric-card">
      <span><FileText size={17} /></span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
      </div>
    </div>
  )
}

function buildLineDiff(previous: string, current: string): DiffRow[] | null {
  if (previous === current) return []
  const before = splitLines(previous)
  const after = splitLines(current)
  let start = 0
  let end = 0
  const common = Math.min(before.length, after.length)
  while (start < common && before[start] === after[start]) start++
  while (end < common - start && before[before.length - end - 1] === after[after.length - end - 1]) end++

  // Only build the LCS matrix for the changed region, even in long articles.
  const previousLines = before.slice(Math.max(0, start - 2), before.length - end + 2)
  const currentLines = after.slice(Math.max(0, start - 2), after.length - end + 2)
  if ((previousLines.length + 1) * (currentLines.length + 1) > 40000) return null

  const dp = Array.from({ length: previousLines.length + 1 }, () => (
    Array<number>(currentLines.length + 1).fill(0)
  ))

  for (let i = previousLines.length - 1; i >= 0; i -= 1) {
    for (let j = currentLines.length - 1; j >= 0; j -= 1) {
      dp[i][j] = previousLines[i] === currentLines[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const rows: DiffRow[] = []
  let i = 0
  let j = 0

  while (i < previousLines.length && j < currentLines.length) {
    if (previousLines[i] === currentLines[j]) {
      rows.push({ kind: 'same', text: previousLines[i] })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ kind: 'removed', text: previousLines[i] })
      i += 1
    } else {
      rows.push({ kind: 'added', text: currentLines[j] })
      j += 1
    }
  }

  while (i < previousLines.length) {
    rows.push({ kind: 'removed', text: previousLines[i] })
    i += 1
  }
  while (j < currentLines.length) {
    rows.push({ kind: 'added', text: currentLines[j] })
    j += 1
  }

  return collapseSameRows(rows)
}

function splitLines(text: string) {
  const normalized = text.replace(/\r\n/g, '\n')
  return normalized ? normalized.split('\n') : []
}

function collapseSameRows(rows: DiffRow[]) {
  const collapsed: DiffRow[] = []
  let sameRun = 0

  for (const row of rows) {
    if (row.kind !== 'same') {
      sameRun = 0
      collapsed.push(row)
      continue
    }

    sameRun += 1
    if (sameRun <= 2) {
      collapsed.push(row)
    } else if (sameRun === 3) {
      collapsed.push({ kind: 'same', text: '...' })
    }
  }

  return collapsed
}
