import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Check,
  ClipboardCheck,
  Copy,
  FileText,
  GitCompare,
  Library,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
} from 'lucide-react'
import type { ApiStatus } from '../App'
import {
  ArticleSummary,
  ArticleVersion,
  getArticle,
  getArticleVersion,
  getMaterial,
  listArticles,
  listArticleVersions,
  listMaterials,
  MaterialSummary,
  saveArticle,
  StoredArticle,
  StoredMaterial,
} from '../api/library'
import type { ArticleAssessmentSeed, WritingStudioSeed } from '../types/workspace'

type LibraryMode = 'articles' | 'materials'
type CopyState = 'idle' | 'copied' | 'failed'
type DiffKind = 'same' | 'added' | 'removed'

interface DiffRow {
  kind: DiffKind
  text: string
}

interface LibraryWorkspaceProps {
  apiStatus: ApiStatus
  onUseMaterial: (seed: WritingStudioSeed) => void
  onAssessArticle: (seed: ArticleAssessmentSeed) => void
}

export default function LibraryWorkspace({
  apiStatus,
  onUseMaterial,
  onAssessArticle,
}: LibraryWorkspaceProps) {
  const [mode, setMode] = useState<LibraryMode>('articles')
  const [articles, setArticles] = useState<ArticleSummary[]>([])
  const [materials, setMaterials] = useState<MaterialSummary[]>([])
  const [article, setArticle] = useState<StoredArticle | null>(null)
  const [material, setMaterial] = useState<StoredMaterial | null>(null)
  const [versions, setVersions] = useState<ArticleVersion[]>([])
  const [selectedVersionNo, setSelectedVersionNo] = useState<number | ''>('')
  const [selectedVersion, setSelectedVersion] = useState<ArticleVersion | null>(null)
  const [title, setTitle] = useState('')
  const [platform, setPlatform] = useState('wechat')
  const [status, setStatus] = useState('edited')
  const [outline, setOutline] = useState('')
  const [body, setBody] = useState('')
  const [changeNote, setChangeNote] = useState('继续编辑')
  const [loading, setLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saveStatus, setSaveStatus] = useState('')
  const [copyState, setCopyState] = useState<CopyState>('idle')

  const apiReady = apiStatus === 'online'
  const dirty = Boolean(article && (
    title !== article.title ||
    platform !== article.platform ||
    status !== article.status ||
    outline !== (article.outline || '') ||
    body !== article.body_content
  ))

  const diffRows = useMemo(() => {
    if (!selectedVersion?.body_content) return []
    return buildLineDiff(selectedVersion.body_content, body)
  }, [body, selectedVersion])

  useEffect(() => {
    if (!apiReady) return
    void refreshLibrary()
  }, [apiReady])

  async function refreshLibrary() {
    if (!apiReady) return
    setError('')
    setLoading(true)
    try {
      const [nextArticles, nextMaterials] = await Promise.all([
        listArticles(),
        listMaterials(),
      ])
      setArticles(nextArticles)
      setMaterials(nextMaterials)

      if (!article && nextArticles.length) {
        await openArticle(nextArticles[0].id)
      } else if (!material && nextMaterials.length && mode === 'materials') {
        await openMaterial(nextMaterials[0].id)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取作品库失败')
    } finally {
      setLoading(false)
    }
  }

  async function openArticle(articleId: string) {
    if (!apiReady) return
    setMode('articles')
    setError('')
    setSaveStatus('')
    setDetailLoading(true)
    try {
      const nextArticle = await getArticle(articleId)
      const nextVersions = await listArticleVersions(articleId)
      setArticle(nextArticle)
      setMaterial(null)
      setTitle(nextArticle.title)
      setPlatform(nextArticle.platform || 'wechat')
      setStatus(nextArticle.status || 'edited')
      setOutline(nextArticle.outline || '')
      setBody(nextArticle.body_content || '')
      setVersions(nextVersions)

      if (nextVersions.length) {
        await openVersion(articleId, nextVersions[0].version_no)
      } else {
        setSelectedVersionNo('')
        setSelectedVersion(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取文章失败')
    } finally {
      setDetailLoading(false)
    }
  }

  async function openMaterial(materialId: string) {
    if (!apiReady) return
    setMode('materials')
    setError('')
    setSaveStatus('')
    setDetailLoading(true)
    try {
      const nextMaterial = await getMaterial(materialId)
      setMaterial(nextMaterial)
      setArticle(null)
      setVersions([])
      setSelectedVersionNo('')
      setSelectedVersion(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取素材失败')
    } finally {
      setDetailLoading(false)
    }
  }

  async function openVersion(articleId: string, versionNo: number) {
    try {
      const version = await getArticleVersion(articleId, versionNo)
      setSelectedVersion(version)
      setSelectedVersionNo(versionNo)
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取版本失败')
    }
  }

  async function handleSaveArticle() {
    if (!article || !apiReady) return
    setError('')
    setSaveStatus('')
    setSaving(true)
    try {
      const saved = await saveArticle(article.id, {
        title,
        content: body,
        platform,
        outline,
        status,
        change_note: changeNote.trim() || '继续编辑',
      })
      setArticle(saved)
      setSaveStatus(`已保存为版本 v${saved.saved_version?.version_no ?? saved.version_count}`)
      setChangeNote('继续编辑')

      const [nextArticles, nextVersions] = await Promise.all([
        listArticles(),
        listArticleVersions(saved.id),
      ])
      setArticles(nextArticles)
      setVersions(nextVersions)
      if (saved.saved_version?.version_no) {
        await openVersion(saved.id, saved.saved_version.version_no)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存文章失败')
    } finally {
      setSaving(false)
    }
  }

  function handleResetArticle() {
    if (!article) return
    setTitle(article.title)
    setPlatform(article.platform || 'wechat')
    setStatus(article.status || 'edited')
    setOutline(article.outline || '')
    setBody(article.body_content || '')
    setSaveStatus('')
  }

  function handleAssessArticle() {
    if (!article) return
    onAssessArticle({
      id: `library-article-${article.id}-${Date.now()}`,
      title,
      content: body,
      targetReader: '公众号读者',
    })
  }

  function handleUseMaterial() {
    if (!material) return
    const sourceName = String(material.metadata?.source_name || material.source_name || '')
    onUseMaterial({
      id: `library-material-${material.id}-${Date.now()}`,
      materialTitle: material.title,
      sourceName,
      content: material.body_content || material.content,
    })
  }

  async function handleCopyBody() {
    const text = article ? body : material?.body_content || ''
    if (!text.trim()) return
    try {
      await navigator.clipboard.writeText(text)
      setCopyState('copied')
      window.setTimeout(() => setCopyState('idle'), 1600)
    } catch {
      setCopyState('failed')
      window.setTimeout(() => setCopyState('idle'), 1800)
    }
  }

  return (
    <main className={loading || detailLoading || saving ? 'studio-shell library-shell is-loading' : 'studio-shell library-shell'}>
      {error && <div className="error">{error}</div>}

      <section className="compose-section library-index">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Library</span>
            <h2>作品库</h2>
            <p>沉淀生成过的草稿和素材，回来继续编辑、对比版本，或者送去体检。</p>
          </div>
          <div className="heading-actions">
            <button className="secondary" onClick={refreshLibrary} disabled={!apiReady || loading}>
              <RefreshCw size={18} />
              刷新
            </button>
          </div>
        </div>

        <div className="tabs library-tabs" aria-label="作品库类型">
          <button className={mode === 'articles' ? 'active' : ''} onClick={() => setMode('articles')}>
            文章
          </button>
          <button className={mode === 'materials' ? 'active' : ''} onClick={() => setMode('materials')}>
            素材
          </button>
        </div>

        {mode === 'articles' ? (
          <div className="library-list">
            {articles.map(item => (
              <button
                key={item.id}
                type="button"
                className={article?.id === item.id ? 'library-list-item active' : 'library-list-item'}
                onClick={() => openArticle(item.id)}
              >
                <FileText size={17} />
                <span>
                  <b>{item.title}</b>
                  <small>{item.status} · {item.version_count || 0} 个版本 · {item.updated_at || item.created_at}</small>
                  {item.preview && <em>{item.preview}</em>}
                </span>
              </button>
            ))}
            {!articles.length && <p className="muted library-empty-note">还没有保存过文章。先去“写草稿”生成一篇，作品库就会出现它。</p>}
          </div>
        ) : (
          <div className="library-list">
            {materials.map(item => (
              <button
                key={item.id}
                type="button"
                className={material?.id === item.id ? 'library-list-item active' : 'library-list-item'}
                onClick={() => openMaterial(item.id)}
              >
                <BookOpen size={17} />
                <span>
                  <b>{item.title}</b>
                  <small>{item.source_name || item.source_type || '素材'} · {item.created_at}</small>
                  {item.preview && <em>{item.preview}</em>}
                </span>
              </button>
            ))}
            {!materials.length && <p className="muted library-empty-note">还没有保存过素材。生成草稿时输入的原始素材会沉淀在这里。</p>}
          </div>
        )}
      </section>

      {article ? (
        <ArticleLibraryDetail
          article={article}
          title={title}
          platform={platform}
          status={status}
          outline={outline}
          body={body}
          changeNote={changeNote}
          versions={versions}
          selectedVersionNo={selectedVersionNo}
          selectedVersion={selectedVersion}
          diffRows={diffRows}
          dirty={dirty}
          saving={saving}
          saveStatus={saveStatus}
          copyState={copyState}
          onTitleChange={setTitle}
          onPlatformChange={setPlatform}
          onStatusChange={setStatus}
          onOutlineChange={setOutline}
          onBodyChange={setBody}
          onChangeNoteChange={setChangeNote}
          onSave={handleSaveArticle}
          onReset={handleResetArticle}
          onAssess={handleAssessArticle}
          onCopy={handleCopyBody}
          onSelectVersion={versionNo => openVersion(article.id, versionNo)}
        />
      ) : material ? (
        <MaterialLibraryDetail
          material={material}
          copyState={copyState}
          onCopy={handleCopyBody}
          onUseMaterial={handleUseMaterial}
        />
      ) : (
        <section className="empty-state library-empty-state">
          <div>
            <Library size={28} />
            <h2>等待选择</h2>
            <p>从左侧选择一篇文章或一份素材，继续编辑、查看版本，或者把它送回写作流程。</p>
          </div>
        </section>
      )}
    </main>
  )
}

function ArticleLibraryDetail({
  article,
  title,
  platform,
  status,
  outline,
  body,
  changeNote,
  versions,
  selectedVersionNo,
  selectedVersion,
  diffRows,
  dirty,
  saving,
  saveStatus,
  copyState,
  onTitleChange,
  onPlatformChange,
  onStatusChange,
  onOutlineChange,
  onBodyChange,
  onChangeNoteChange,
  onSave,
  onReset,
  onAssess,
  onCopy,
  onSelectVersion,
}: {
  article: StoredArticle
  title: string
  platform: string
  status: string
  outline: string
  body: string
  changeNote: string
  versions: ArticleVersion[]
  selectedVersionNo: number | ''
  selectedVersion: ArticleVersion | null
  diffRows: DiffRow[]
  dirty: boolean
  saving: boolean
  saveStatus: string
  copyState: CopyState
  onTitleChange: (value: string) => void
  onPlatformChange: (value: string) => void
  onStatusChange: (value: string) => void
  onOutlineChange: (value: string) => void
  onBodyChange: (value: string) => void
  onChangeNoteChange: (value: string) => void
  onSave: () => void
  onReset: () => void
  onAssess: () => void
  onCopy: () => void
  onSelectVersion: (versionNo: number) => void
}) {
  return (
    <div className="library-detail">
      <section className="result-summary library-summary">
        <div className="result-title-block">
          <span className="eyebrow">Article</span>
          <h2>{article.title}</h2>
          <p>{article.preview || '这篇文章还没有预览内容。'}</p>
        </div>
        <div className="metric-grid">
          <LibraryMetric label="状态" value={status || '-'} />
          <LibraryMetric label="平台" value={platform || '-'} />
          <LibraryMetric label="版本" value={String(versions.length)} />
          <LibraryMetric label="字数" value={String(body.length)} />
        </div>
        {saveStatus && <p className="success">{saveStatus}</p>}
      </section>

      <section className="content-section library-editor">
        <div className="section-heading compact-heading">
          <div>
            <h2>继续编辑</h2>
            <p className="muted">{dirty ? '有未保存修改，保存后会生成一个新版本。' : '当前内容已和最近读取的文章保持一致。'}</p>
          </div>
          <div className="draft-actions">
            <button className="secondary" onClick={onReset} disabled={!dirty}>
              <RotateCcw size={16} />
              恢复
            </button>
            <button className="secondary" onClick={onCopy} disabled={!body.trim()}>
              {copyState === 'copied' ? <Check size={16} /> : <Copy size={16} />}
              {copyState === 'copied' ? '已复制' : copyState === 'failed' ? '复制失败' : '复制'}
            </button>
            <button className="secondary" onClick={onAssess} disabled={!body.trim()}>
              <ClipboardCheck size={16} />
              送去体检
            </button>
            <button className="primary" onClick={onSave} disabled={saving || !body.trim()}>
              <Save size={16} />
              {saving ? '保存中...' : '保存版本'}
            </button>
          </div>
        </div>

        <div className="library-form-grid">
          <div>
            <label>标题</label>
            <input value={title} onChange={e => onTitleChange(e.target.value)} />
          </div>
          <div>
            <label>平台</label>
            <select value={platform} onChange={e => onPlatformChange(e.target.value)}>
              <option value="wechat">公众号</option>
              <option value="blog">博客</option>
            </select>
          </div>
          <div>
            <label>状态</label>
            <select value={status} onChange={e => onStatusChange(e.target.value)}>
              <option value="draft">草稿</option>
              <option value="edited">已编辑</option>
              <option value="final">定稿</option>
              <option value="demo">Demo</option>
            </select>
          </div>
          <div>
            <label>版本说明</label>
            <input value={changeNote} onChange={e => onChangeNoteChange(e.target.value)} />
          </div>
        </div>

        <details className="subtle-details library-outline" open={Boolean(outline)}>
          <summary>文章大纲</summary>
          <textarea value={outline} onChange={e => onOutlineChange(e.target.value)} rows={5} />
        </details>

        <textarea
          className="article-editor library-article-editor"
          value={body}
          onChange={e => onBodyChange(e.target.value)}
        />
      </section>

      <section className="content-section version-section">
        <div className="section-heading compact-heading">
          <div>
            <h2>版本对比</h2>
            <p className="muted">选择一个历史版本，和当前编辑框里的内容做差异对比。</p>
          </div>
          <GitCompare size={18} />
        </div>

        {!!versions.length ? (
          <>
            <label>对比版本</label>
            <select
              value={selectedVersionNo}
              onChange={e => onSelectVersion(Number(e.target.value))}
            >
              {versions.map(version => (
                <option key={version.version_id} value={version.version_no}>
                  v{version.version_no} · {version.change_note || version.status} · {version.created_at}
                </option>
              ))}
            </select>

            {selectedVersion && (
              <div className="version-meta">
                <b>v{selectedVersion.version_no}：{selectedVersion.change_note || '未填写说明'}</b>
                <span>{selectedVersion.created_at}</span>
              </div>
            )}

            <div className="diff-view">
              {diffRows.map((row, idx) => (
                <div className={`diff-row ${row.kind}`} key={`${row.kind}-${idx}-${row.text}`}>
                  <span>{row.kind === 'added' ? '+' : row.kind === 'removed' ? '-' : ''}</span>
                  <p>{row.text || ' '}</p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="muted">这篇文章还没有版本记录。保存一次后，这里会出现可对比版本。</p>
        )}
      </section>
    </div>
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
  const summary = material.preview || String(material.metadata?.summary || material.summary || '这份素材还没有摘要。')

  return (
    <div className="library-detail">
      <section className="result-summary library-summary">
        <div className="result-title-block">
          <span className="eyebrow">Material</span>
          <h2>{material.title}</h2>
          <p>{summary}</p>
        </div>
        <div className="metric-grid">
          <LibraryMetric label="来源" value={String(material.metadata?.source_name || material.source_name || '-')} />
          <LibraryMetric label="类型" value={String(material.metadata?.source_type || material.source_type || '-')} />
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
        <pre className="material-reader">{material.body_content || material.content}</pre>
      </section>
    </div>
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

function buildLineDiff(previous: string, current: string): DiffRow[] {
  const previousLines = splitLines(previous)
  const currentLines = splitLines(current)

  if (previousLines.length * currentLines.length > 40000) {
    return [
      { kind: 'removed', text: `旧版本较长，已折叠为 ${previousLines.length} 行。` },
      { kind: 'added', text: `当前版本较长，已折叠为 ${currentLines.length} 行。` },
    ]
  }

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
  const normalized = text.replace(/\r\n/g, '\n').trim()
  return normalized ? normalized.split(/\n+/) : []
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
