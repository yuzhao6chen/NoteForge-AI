import { ReactNode, useEffect, useRef, useState } from 'react'
import {
  Brain,
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import type { ApiStatus } from '../App'
import {
  exportArticleContent,
  getModelOptions,
  getStyleMemory,
  ModelOption,
  runDemoWorkflow,
  runFullWorkflow,
  StyleMemory,
  updateStyleMemoryFromFinal,
  WorkflowResult,
} from '../api/agent'
import AgentStepTimeline from '../components/AgentStepTimeline'
import TopicCard from '../components/TopicCard'
import ReviewPanel from '../components/ReviewPanel'
import FactReviewPanel from '../components/FactReviewPanel'
import StyleProfilePanel from '../components/StyleProfilePanel'
import SourceCards from '../components/SourceCards'
import IdeaBriefPanel from '../components/IdeaBriefPanel'
import { defaultModelLabel, resizeTextarea } from '../utils/form'
import type { WritingStudioSeed } from '../types/workspace'

type ResultView = 'draft' | 'quality' | 'outline' | 'research'

const resultTabs: Array<{ id: ResultView; label: string }> = [
  { id: 'draft', label: '草稿' },
  { id: 'quality', label: '质量' },
  { id: 'outline', label: '大纲' },
  { id: 'research', label: '来源' },
]

const demoInput = {
  materialTitle: '读《深度工作》的思考',
  sourceName: '深度工作',
  content: '今天读《深度工作》，我发现现在很多人不是没有时间，而是注意力被短视频和社交软件切碎了。真正重要的不是每天学多久，而是有没有连续专注的时间。我想写给大学生和自学者，提醒他们别把努力变成碎片化打卡。',
  targetReader: '大学生和自学者',
  style: '真诚、自然、有个人感',
}

interface WritingStudioProps {
  apiStatus: ApiStatus
  initialSeed?: WritingStudioSeed | null
  onSeedConsumed?: () => void
}

export default function WritingStudio({ apiStatus, initialSeed, onSeedConsumed }: WritingStudioProps) {
  const [materialTitle, setMaterialTitle] = useState('')
  const [sourceName, setSourceName] = useState('')
  const [content, setContent] = useState('')
  const [platform, setPlatform] = useState('wechat')
  const [style, setStyle] = useState('真诚、自然、有个人感')
  const [targetReader, setTargetReader] = useState('公众号读者 / 自学者')
  const [targetLength, setTargetLength] = useState(1200)
  const [llmModel, setLlmModel] = useState('')
  const [modelOptions, setModelOptions] = useState<ModelOption[]>([])
  const [qualityMode, setQualityMode] = useState('balanced')
  const [enableWebSearch, setEnableWebSearch] = useState(false)
  const [autoRevise, setAutoRevise] = useState(true)
  const [useStyleMemory, setUseStyleMemory] = useState(true)
  const [styleMemory, setStyleMemory] = useState<StyleMemory | null>(null)
  const [styleMemoryNote, setStyleMemoryNote] = useState('')
  const [styleMemoryStatus, setStyleMemoryStatus] = useState('')
  const [styleMemoryLoading, setStyleMemoryLoading] = useState(false)
  const [selectedTopic, setSelectedTopic] = useState('')
  const [styleReference, setStyleReference] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<WorkflowResult | null>(null)
  const [editedArticle, setEditedArticle] = useState('')
  const [error, setError] = useState('')
  const [exportPath, setExportPath] = useState('')
  const [activeView, setActiveView] = useState<ResultView>('draft')
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle')

  const ideaInputRef = useRef<HTMLTextAreaElement | null>(null)
  const articleEditorRef = useRef<HTMLTextAreaElement | null>(null)
  const appliedSeedRef = useRef('')

  useEffect(() => {
    let active = true

    getStyleMemory()
      .then(data => {
        if (active) setStyleMemory(data)
      })
      .catch(() => {
        if (active) setStyleMemory(null)
      })

    getModelOptions()
      .then(data => {
        if (active) setModelOptions(data.models || [])
      })
      .catch(() => {
        if (active) setModelOptions([])
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    resizeTextarea(ideaInputRef.current)
  }, [content])

  useEffect(() => {
    if (activeView === 'draft') resizeTextarea(articleEditorRef.current)
  }, [editedArticle, activeView])

  useEffect(() => {
    if (!initialSeed || appliedSeedRef.current === initialSeed.id) return

    appliedSeedRef.current = initialSeed.id
    setMaterialTitle(initialSeed.materialTitle)
    setSourceName(initialSeed.sourceName || '')
    setContent(initialSeed.content)
    setTargetReader(initialSeed.targetReader || targetReader)
    setStyle(initialSeed.style || style)
    setSelectedTopic(initialSeed.selectedTopic || '')
    setStyleReference('')
    setResult(null)
    setEditedArticle('')
    setExportPath('')
    setError('')
    setActiveView('draft')
    onSeedConsumed?.()
  }, [initialSeed, onSeedConsumed, style, targetReader])

  async function handleGenerate() {
    if (!apiReady) {
      setError('后端未连接，启动 backend 后再生成。')
      return
    }
    setError('')
    setExportPath('')
    setStyleMemoryStatus('')
    setLoading(true)
    try {
      if (!content.trim()) {
        throw new Error('请先输入阅读笔记或想法')
      }
      const data = await runFullWorkflow({
        material_title: materialTitle,
        material_content: content,
        source_type: 'book',
        source_name: sourceName,
        platform,
        style,
        target_length: targetLength,
        target_reader: targetReader,
        enable_web_search: enableWebSearch,
        selected_topic: selectedTopic.trim() || undefined,
        auto_revise: autoRevise,
        style_reference: styleReference,
        use_style_memory: useStyleMemory,
        llm_model: llmModel || undefined,
        quality_mode: qualityMode,
      })
      setResult(data)
      setEditedArticle(data.article)
      setSelectedTopic(data.selected_topic)
      setActiveView('draft')
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成失败')
    } finally {
      setLoading(false)
    }
  }

  function handleUseSample() {
    setMaterialTitle(demoInput.materialTitle)
    setSourceName(demoInput.sourceName)
    setContent(demoInput.content)
    setStyle(demoInput.style)
    setTargetReader(demoInput.targetReader)
    setSelectedTopic('')
    setStyleReference('')
    setExportPath('')
    setError('')
  }

  async function handleRunDemo() {
    if (!apiReady) {
      setError('后端未连接，启动 backend 后再运行 Demo。')
      return
    }
    setError('')
    setExportPath('')
    setStyleMemoryStatus('')
    setLoading(true)

    const payload = {
      material_title: demoInput.materialTitle,
      material_content: demoInput.content,
      source_type: 'book',
      source_name: demoInput.sourceName,
      platform,
      style: demoInput.style,
      target_length: targetLength,
      target_reader: demoInput.targetReader,
      enable_web_search: true,
      selected_topic: undefined,
      auto_revise: true,
      style_reference: '',
      use_style_memory: false,
      quality_mode: qualityMode,
    }

    try {
      setMaterialTitle(demoInput.materialTitle)
      setSourceName(demoInput.sourceName)
      setContent(demoInput.content)
      setStyle(demoInput.style)
      setTargetReader(demoInput.targetReader)
      setEnableWebSearch(true)
      setAutoRevise(true)
      setUseStyleMemory(false)
      setSelectedTopic('')
      setStyleReference('')

      const data = await runDemoWorkflow(payload)
      setResult(data)
      setEditedArticle(data.article)
      setSelectedTopic(data.selected_topic)
      setActiveView('draft')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Demo 运行失败')
    } finally {
      setLoading(false)
    }
  }

  async function handleExport() {
    if (!apiReady) {
      setError('后端未连接，启动 backend 后再导出。')
      return
    }
    if (!result?.article_id) return
    try {
      const data = await exportArticleContent(result.article_id, {
        title: result.titles[0] || result.selected_topic,
        content: editedArticle,
        platform,
        outline: result.outline,
        status: editedArticle === result.article ? 'draft' : 'edited',
      })
      setExportPath(data.path)
    } catch (e) {
      setError(e instanceof Error ? e.message : '导出失败')
    }
  }

  async function handleLearnStyle() {
    if (!apiReady) {
      setError('后端未连接，启动 backend 后再学习风格。')
      return
    }
    if (!result || editedArticle.trim().length < 20) return

    setError('')
    setStyleMemoryStatus('')
    setStyleMemoryLoading(true)
    try {
      const data = await updateStyleMemoryFromFinal({
        final_article: editedArticle,
        title: result.titles[0] || result.selected_topic,
        platform,
        satisfaction_note: styleMemoryNote,
        source_article_id: result.article_id || '',
      })
      setStyleMemory(data)
      setStyleMemoryNote('')
      setStyleMemoryStatus('已更新风格记忆，下次生成会使用。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '风格记忆更新失败')
    } finally {
      setStyleMemoryLoading(false)
    }
  }

  function handleResetDraft() {
    if (!result) return
    setEditedArticle(result.article)
    setExportPath('')
  }

  async function handleCopyDraft() {
    if (!editedArticle.trim()) return
    try {
      await navigator.clipboard.writeText(editedArticle)
      setCopyStatus('copied')
      window.setTimeout(() => setCopyStatus('idle'), 1600)
    } catch {
      setError('复制失败，请手动选中文章内容复制。')
    }
  }

  const apiReady = apiStatus === 'online'
  const backendActionTitle = apiReady ? undefined : '请先启动后端服务'
  const draftChanged = Boolean(result && editedArticle !== result.article)
  const styleMemoryCount = styleMemory?.sample_count || 0
  const styleMemorySummary = styleMemory?.profile?.voice_summary
  const articleTitle = result?.titles?.[0] || result?.selected_topic || '未生成'
  const risk = result?.fact_review?.overall_risk || 'low'
  const contentLength = content.trim().length

  return (
    <main className={loading ? 'studio-shell writing-shell is-loading' : 'studio-shell writing-shell'}>
        {error && <div className="error">{error}</div>}

        <section className="compose-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Input</span>
              <h2>写作素材</h2>
            </div>
            <div className="heading-actions">
              <button className="secondary" onClick={handleUseSample} disabled={loading}>
                <BookOpen size={18} />
                填入示例
              </button>
              <button className="secondary" onClick={handleRunDemo} disabled={loading || !apiReady} title={backendActionTitle}>
                <Sparkles size={18} />
                运行 Demo
              </button>
              <button className="primary" onClick={handleGenerate} disabled={loading || !apiReady} title={backendActionTitle}>
                <Sparkles size={18} />
                {loading ? '生成中...' : result ? '重新生成' : '生成草稿'}
              </button>
            </div>
          </div>

          <div className="compose-grid simple">
            <div className="field-stack">
              <div className="primary-input-grid">
                <div>
                  <label>素材标题</label>
                  <input
                    value={materialTitle}
                    onChange={e => setMaterialTitle(e.target.value)}
                    placeholder="例如：读《深度工作》的思考"
                  />
                </div>
                <div>
                  <label>平台</label>
                  <select value={platform} onChange={e => setPlatform(e.target.value)}>
                    <option value="wechat">公众号</option>
                    <option value="blog">博客</option>
                  </select>
                </div>
              </div>

              <label>阅读笔记 / 想法</label>
              <textarea
                ref={ideaInputRef}
                className="idea-input auto-textarea"
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="把读书笔记、摘录或粗糙想法放在这里"
                rows={10}
              />
              <div className="input-meta">
                <span>{contentLength} 字符</span>
                <span>目标 {targetLength} 字</span>
              </div>

              <div className="quick-setting-grid">
                <div>
                  <label>目标读者</label>
                  <input value={targetReader} onChange={e => setTargetReader(e.target.value)} />
                </div>
                <div>
                  <label>目标字数</label>
                  <input type="number" value={targetLength} onChange={e => setTargetLength(Number(e.target.value))} />
                </div>
                <div>
                  <label>写作风格</label>
                  <input value={style} onChange={e => setStyle(e.target.value)} />
                </div>
              </div>

              <details className="advanced-settings settings-drawer">
                <summary>
                  <SlidersHorizontal size={16} />
                  可选设置
                </summary>

                <div className="drawer-grid">
                  <div>
                    <label>来源名称</label>
                    <input value={sourceName} onChange={e => setSourceName(e.target.value)} />
                  </div>
                  <div>
                    <label>模型</label>
                    <select value={llmModel} onChange={e => setLlmModel(e.target.value)}>
                      <option value="">使用 .env 默认{defaultModelLabel(modelOptions)}</option>
                      {modelOptions.map(option => (
                        <option key={option.id} value={option.id} disabled={option.deprecated}>
                          {option.label}{option.is_default ? '（默认）' : ''}{option.deprecated ? '（将弃用）' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label>质量模式</label>
                  <select value={qualityMode} onChange={e => setQualityMode(e.target.value)}>
                    <option value="balanced">均衡</option>
                    <option value="deep">深度打磨</option>
                  </select>
                </div>

                <div className="switch-grid">
                  <label className="switch-row">
                    <input type="checkbox" checked={enableWebSearch} onChange={e => setEnableWebSearch(e.target.checked)} />
                    <span>
                      <Search size={16} />
                      联网搜索
                    </span>
                  </label>
                  <label className="switch-row">
                    <input type="checkbox" checked={autoRevise} onChange={e => setAutoRevise(e.target.checked)} />
                    <span>
                      <ShieldCheck size={16} />
                      自动修订
                    </span>
                  </label>
                  <label className="switch-row">
                    <input type="checkbox" checked={useStyleMemory} onChange={e => setUseStyleMemory(e.target.checked)} />
                    <span>
                      <Brain size={16} />
                      风格记忆
                    </span>
                  </label>
                </div>

                <div className="memory-summary">
                  <b>{styleMemoryCount > 0 ? `已学习 ${styleMemoryCount} 篇` : '暂无风格记忆'}</b>
                  {styleMemorySummary && <p>{styleMemorySummary}</p>}
                </div>

                <label>参考文风</label>
                <textarea
                  value={styleReference}
                  onChange={e => setStyleReference(e.target.value)}
                  placeholder="可以粘贴你以前写过的一小段文章"
                  rows={4}
                />

                <label>指定选题</label>
                <textarea
                  value={selectedTopic}
                  onChange={e => setSelectedTopic(e.target.value)}
                  placeholder="也可以从候选选题中点击选择"
                  rows={3}
                />
              </details>
            </div>
          </div>
        </section>

        {result ? (
          <>
            <section className="result-summary">
              <div className="result-title-block">
                <span className="eyebrow">Output</span>
                <h2>{articleTitle}</h2>
                <p>{result.selected_topic}</p>
              </div>

              <div className="metric-grid">
                <Metric icon={<ShieldCheck size={17} />} label="评分" value={String(result.review?.score ?? '-')} />
                <Metric icon={<Search size={17} />} label="风险" value={risk} />
                <Metric icon={<FileText size={17} />} label="字符" value={String(editedArticle.length)} />
                <Metric icon={<Brain size={17} />} label="记忆" value={result.style_memory_used ? '已用' : '未用'} />
              </div>

              {result.revision && (
                <p className={result.revision.applied ? 'revision-note applied' : 'revision-note'}>
                  <ShieldCheck size={16} />
                  {result.revision.reason}
                </p>
              )}

              {result.polish && (
                <p className={result.polish.applied ? 'revision-note applied' : 'revision-note'}>
                  <Sparkles size={16} />
                  {result.polish.reason}
                </p>
              )}

              <div className="tabs" aria-label="结果视图">
                {resultTabs.map(tab => (
                  <button key={tab.id} className={activeView === tab.id ? 'active' : ''} onClick={() => setActiveView(tab.id)}>
                    {tab.label}
                  </button>
                ))}
              </div>
            </section>

            <div className="result-layout">
              <aside className="assist-column">
                <AgentStepTimeline loading={loading} hasResult={!!result} />

                <IdeaBriefPanel
                  brief={result.idea_brief || {}}
                  onUsePolished={setContent}
                  onUseBrief={setContent}
                  onChooseAngle={setSelectedTopic}
                />

                <section className="support-section">
                  <details>
                    <summary>素材分析</summary>
                    <pre>{JSON.stringify(result.material_analysis, null, 2)}</pre>
                  </details>

                  {result.search_error && <p className="warning">联网搜索失败：{result.search_error}</p>}

                  <h2>选题候选</h2>
                  <div className="topic-list">
                    {result.topics.map(topic => (
                      <TopicCard
                        key={topic.title}
                        topic={topic}
                        selected={topic.title === selectedTopic}
                        onSelect={setSelectedTopic}
                      />
                    ))}
                  </div>
                </section>
              </aside>

              <section className="output-column">
                {activeView === 'draft' && (
                  <>
                    <section className="content-section">
                      <div className="section-heading compact-heading">
                        <div>
                          <h2>文章草稿</h2>
                          <p className="muted">{draftChanged ? '已手动编辑，导出会使用当前编辑稿。' : '当前为 Agent 生成稿，可直接编辑。'}</p>
                        </div>
                        <div className="draft-actions">
                          <button className="secondary" onClick={handleResetDraft} disabled={!draftChanged}>
                            <RotateCcw size={16} />
                            恢复
                          </button>
                          <button
                            className="secondary"
                            onClick={handleLearnStyle}
                            disabled={styleMemoryLoading || editedArticle.trim().length < 20 || !apiReady}
                            title={backendActionTitle}
                          >
                            <Brain size={16} />
                            {styleMemoryLoading ? '学习中...' : '学习风格'}
                          </button>
                          <button className="secondary" onClick={handleCopyDraft} disabled={!editedArticle.trim()}>
                            {copyStatus === 'copied' ? <Check size={16} /> : <Copy size={16} />}
                            {copyStatus === 'copied' ? '已复制' : '复制'}
                          </button>
                          <button
                            className="secondary"
                            onClick={handleExport}
                            disabled={!result.article_id || !editedArticle.trim() || !apiReady}
                            title={backendActionTitle}
                          >
                            <Download size={16} />
                            导出
                          </button>
                        </div>
                      </div>

                      {exportPath && <p className="success">已导出：{exportPath}</p>}
                      {styleMemoryStatus && <p className="success">{styleMemoryStatus}</p>}

                      <div className="learn-style-panel">
                        <label>风格学习备注</label>
                        <textarea
                          className="memory-note"
                          value={styleMemoryNote}
                          onChange={e => setStyleMemoryNote(e.target.value)}
                          placeholder="例如：这版开头更像我、语气更自然、结尾更克制"
                          rows={2}
                        />
                      </div>

                      <textarea
                        ref={articleEditorRef}
                        className="article-editor auto-textarea"
                        value={editedArticle}
                        onChange={e => {
                          setEditedArticle(e.target.value)
                          setExportPath('')
                        }}
                      />
                    </section>

                    <details className="content-section subtle-details">
                      <summary>标题候选</summary>
                      <ol className="title-list">{result.titles.map(title => <li key={title}>{title}</li>)}</ol>
                    </details>
                  </>
                )}

                {activeView === 'quality' && (
                  <div className="stacked-sections">
                    <ReviewPanel review={result.review} />
                    <FactReviewPanel review={result.fact_review || {}} />
                    <StyleProfilePanel profile={result.style_profile || {}} />
                  </div>
                )}

                {activeView === 'outline' && (
                  <section className="content-section">
                    <h2>大纲</h2>
                    <pre>{result.outline}</pre>
                  </section>
                )}

                {activeView === 'research' && (
                  <section className="content-section">
                    {result.search_queries?.length > 0 && (
                      <>
                        <h2>搜索关键词</h2>
                        <ul className="query-list">{result.search_queries.map(q => <li key={q}>{q}</li>)}</ul>
                      </>
                    )}
                    <SourceCards sources={result.source_cards || []} />
                    {result.research_digest && (
                      <>
                        <h2>外部资料摘要</h2>
                        <pre>{result.research_digest}</pre>
                      </>
                    )}
                  </section>
                )}
              </section>
            </div>
          </>
        ) : (
          <section className="empty-state">
            <div>
              <BookOpen size={26} />
              <h2>暂无草稿</h2>
              <p>粘贴笔记或填入示例后，选题、大纲、草稿和审稿结果会在这里展开。</p>
              <div className="empty-checks single-column">
                <span><Sparkles size={16} /> 先选题再成文</span>
                <span><ShieldCheck size={16} /> 生成后自动审稿</span>
                <span><Download size={16} /> 最终稿可导出 Markdown</span>
              </div>
            </div>
            <AgentStepTimeline loading={loading} hasResult={false} />
          </section>
        )}
    </main>
  )
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="metric-card">
      <span>{icon}</span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
      </div>
    </div>
  )
}
