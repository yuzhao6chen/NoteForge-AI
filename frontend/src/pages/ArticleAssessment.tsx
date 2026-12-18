import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Brain,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
  Workflow,
} from 'lucide-react'
import type { ApiStatus } from '../App'
import {
  assessArticle,
  assessDemoArticle,
  ArticleAssessmentResult,
  CoreDiagnosis,
  EditorialChecklistItem,
  getModelOptions,
  getStyleMemory,
  ModelOption,
  OptimizationMode,
  OptimizationSummary,
  PersonaSuggestion,
  PriorityFix,
  PracticalRevisionStep,
  RewriteSample,
  SectionDiagnosis,
  StyleMemory,
  TitleOption,
  updateStyleMemoryFromFinal,
} from '../api/agent'
import FactReviewPanel from '../components/FactReviewPanel'
import ReviewPanel from '../components/ReviewPanel'
import StyleProfilePanel from '../components/StyleProfilePanel'
import { defaultModelLabel, resizeTextarea } from '../utils/form'
import type { ArticleAssessmentSeed } from '../types/workspace'

const decisionLabels = {
  ready: '可以发布',
  revise: '修改后发布',
  hold: '暂不建议发布',
}

const optimizationModes: Array<{ value: OptimizationMode; label: string; note: string }> = [
  { value: 'publish_ready', label: '发布稿', note: '重排开头和节奏' },
  { value: 'light_polish', label: '轻润色', note: '保留结构，收紧表达' },
  { value: 'advice_only', label: '只建议', note: '跳过全文改写' },
]

const demoAssessment = {
  title: '你不是没有时间，而是注意力被切碎了',
  targetReader: '公众号读者、大学生和自学者',
  content: `很多人以为自己缺的是时间。

但更准确地说，我们缺的是一段不会被打断的时间。

你可能也有过这样的经验：打开电脑准备学习，先回一条消息；刚读了两页书，又忍不住看一眼短视频；晚上复盘时发现自己一整天都很忙，却说不出真正推进了什么。

这不是你不努力，而是注意力被切得太碎。

《深度工作》提醒我的一点是：真正有复利的成长，往往发生在连续专注的时间里。不是一天学了多少个知识点，而是有没有给一个问题留出完整的思考空间。

对大学生和自学者来说，最值得训练的不是更强的打卡意志，而是更稳定的专注环境。比如每天留出 60 分钟不看手机，只处理一个任务。`,
}

interface ArticleAssessmentPageProps {
  active: boolean
  apiStatus: ApiStatus
  initialSeed?: ArticleAssessmentSeed | null
  onSeedConsumed?: () => void
}

export default function ArticleAssessmentPage({ active, apiStatus, initialSeed, onSeedConsumed }: ArticleAssessmentPageProps) {
  const [title, setTitle] = useState('')
  const [selectedTitle, setSelectedTitle] = useState('')
  const [content, setContent] = useState('')
  const [targetReader, setTargetReader] = useState('公众号读者')
  const [llmModel, setLlmModel] = useState('')
  const [optimizationMode, setOptimizationMode] = useState<OptimizationMode>('publish_ready')
  const [modelOptions, setModelOptions] = useState<ModelOption[]>([])
  const [useStyleMemory, setUseStyleMemory] = useState(true)
  const [styleMemory, setStyleMemory] = useState<StyleMemory | null>(null)
  const [styleMemoryNote, setStyleMemoryNote] = useState('')
  const [styleMemoryStatus, setStyleMemoryStatus] = useState('')
  const [styleMemoryLoading, setStyleMemoryLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ArticleAssessmentResult | null>(null)

  const articleInputRef = useRef<HTMLTextAreaElement | null>(null)
  const appliedSeedRef = useRef('')

  useEffect(() => {
    if (!active) return
    let mounted = true

    getStyleMemory()
      .then(data => {
        if (mounted) setStyleMemory(data)
      })
      .catch(() => {
        if (mounted) setStyleMemory(null)
      })

    getModelOptions()
      .then(data => {
        if (mounted) setModelOptions(data.models || [])
      })
      .catch(() => {
        if (mounted) setModelOptions([])
      })

    return () => {
      mounted = false
    }
  }, [active])

  useEffect(() => {
    if (active) resizeTextarea(articleInputRef.current)
  }, [active, content])

  useEffect(() => {
    if (!initialSeed || appliedSeedRef.current === initialSeed.id) return

    appliedSeedRef.current = initialSeed.id
    onSeedConsumed?.()
    if (loading || styleMemoryLoading) {
      setError('当前操作尚未完成，请稍后从作品库重新送入文章。')
      return
    }
    if ((title || content) && (title !== initialSeed.title || content !== initialSeed.content)
      && !window.confirm('用作品库中的文章替换当前体检内容？')) return
    setTitle(initialSeed.title)
    setSelectedTitle(initialSeed.title)
    setContent(initialSeed.content)
    setTargetReader(initialSeed.targetReader || targetReader)
    setResult(null)
    setStyleMemoryNote('')
    setStyleMemoryStatus('')
    setError('')
  }, [initialSeed, onSeedConsumed, targetReader, title, content, loading, styleMemoryLoading])

  async function handleAssess() {
    if (!apiReady) {
      setError('后端未连接，启动 backend 后再体检。')
      return
    }
    setError('')
    setStyleMemoryStatus('')
    setLoading(true)
    try {
      if (content.trim().length < 50) {
        throw new Error('请先粘贴一篇完整文章，至少 50 个字。')
      }

      const data = await assessArticle({
        title: title.trim(),
        content,
        platform: 'wechat',
        target_reader: targetReader,
        use_style_memory: useStyleMemory,
        llm_model: llmModel || undefined,
        optimization_mode: optimizationMode,
      })
      const recommendedTitle = pickRecommendedTitle(data.title_options || [], data.titles || [])
      if (recommendedTitle) {
        setSelectedTitle(recommendedTitle)
        setTitle(recommendedTitle)
      }
      setResult(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : '文章体检失败')
    } finally {
      setLoading(false)
    }
  }

  function handleUseSample() {
    setTitle(demoAssessment.title)
    setSelectedTitle(demoAssessment.title)
    setContent(demoAssessment.content)
    setTargetReader(demoAssessment.targetReader)
    setStyleMemoryStatus('')
    setError('')
  }

  async function handleRunDemo() {
    if (!apiReady) {
      setError('后端未连接，启动 backend 后再运行 Demo。')
      return
    }
    setError('')
    setStyleMemoryStatus('')
    setLoading(true)
    try {
      setTitle(demoAssessment.title)
      setSelectedTitle(demoAssessment.title)
      setContent(demoAssessment.content)
      setTargetReader(demoAssessment.targetReader)
      setUseStyleMemory(true)

      const data = await assessDemoArticle({
        title: demoAssessment.title,
        content: demoAssessment.content,
        platform: 'wechat',
        target_reader: demoAssessment.targetReader,
        use_style_memory: true,
        llm_model: undefined,
        optimization_mode: optimizationMode,
      })
      const recommendedTitle = pickRecommendedTitle(data.title_options || [], data.titles || [])
      if (recommendedTitle) {
        setSelectedTitle(recommendedTitle)
        setTitle(recommendedTitle)
      }
      setResult(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Demo 体检失败')
    } finally {
      setLoading(false)
    }
  }

  async function handleLearnStyle() {
    if (!apiReady) {
      setError('后端未连接，启动 backend 后再学习风格。')
      return
    }
    if (content.trim().length < 50) return

    setError('')
    setStyleMemoryStatus('')
    setStyleMemoryLoading(true)
    try {
      const data = await updateStyleMemoryFromFinal({
        final_article: content,
        title: selectedTitle || title.trim() || result?.titles?.[0] || '未命名文章',
        platform: 'wechat',
        satisfaction_note: styleMemoryNote,
        source_article_id: result?.assessment_run_id || '',
      })
      setStyleMemory(data)
      setStyleMemoryNote('')
      setStyleMemoryStatus('已学习这篇文章的写作风格，创作页和体检页都会复用。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '风格记忆更新失败')
    } finally {
      setStyleMemoryLoading(false)
    }
  }

  const apiReady = apiStatus === 'online'
  const backendActionTitle = apiReady ? undefined : '请先启动后端服务'
  const styleMemoryCount = styleMemory?.sample_count || 0
  const styleMemorySummary = styleMemory?.profile?.voice_summary
  const gate = result?.publish_gate
  const assessment = result?.assessment
  const styleAlignment = assessment?.style_alignment
  const factRisk = result?.fact_review?.overall_risk || 'low'
  const contentLength = content.trim().length

  return (
    <main className={loading ? 'studio-shell assessment-shell is-loading' : 'studio-shell assessment-shell'}>
      {error && <div className="error">{error}</div>}

      <section className="compose-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Assessment</span>
            <h2>公众号文章体检</h2>
            <p>只粘贴文章主体也可以，系统会同时评估质量并生成标题候选。</p>
          </div>
          <div className="heading-actions">
            <button className="secondary" onClick={handleUseSample} disabled={loading}>
              <FileText size={18} />
              填入示例
            </button>
            <button className="secondary" onClick={handleRunDemo} disabled={loading || !apiReady} title={backendActionTitle}>
              <Sparkles size={18} />
              运行 Demo
            </button>
            <button className="primary" onClick={handleAssess} disabled={loading || !apiReady} title={backendActionTitle}>
              {loading ? <Loader2 className="spin" size={18} /> : <ClipboardCheck size={18} />}
              {loading ? '体检中...' : result ? '重新体检' : '开始体检'}
            </button>
          </div>
        </div>

        <div className="assessment-grid simple">
          <div className="field-stack">
            <div className="primary-input-grid">
              <div>
                <label>文章标题（可选）</label>
                <input
                  value={title}
                  onChange={e => {
                    setTitle(e.target.value)
                    setSelectedTitle(e.target.value)
                  }}
                  placeholder="不填也可以"
                />
              </div>
              <div>
                <label>目标读者</label>
                <input value={targetReader} onChange={e => setTargetReader(e.target.value)} />
              </div>
            </div>

            <label>完整文章</label>
            <textarea
              ref={articleInputRef}
              className="article-input auto-textarea"
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="把已经写好的文章粘贴到这里"
              rows={12}
            />
            <div className="input-meta">
              <span>{contentLength} 字符</span>
              <span>建议 800 字以上更稳定</span>
            </div>

            <details className="advanced-settings settings-drawer">
              <summary>
                <ShieldCheck size={16} />
                可选设置
              </summary>

              <label>模型</label>
              <select value={llmModel} onChange={e => setLlmModel(e.target.value)}>
                <option value="">使用 .env 默认{defaultModelLabel(modelOptions)}</option>
                {modelOptions.map(option => (
                  <option key={option.id} value={option.id} disabled={option.deprecated}>
                    {option.label}{option.is_default ? '（默认）' : ''}{option.deprecated ? '（将弃用）' : ''}
                  </option>
                ))}
              </select>

              <label>优化模式</label>
              <div className="segmented-control optimization-mode-control" role="group" aria-label="优化模式">
                {optimizationModes.map(mode => (
                  <button
                    key={mode.value}
                    type="button"
                    className={optimizationMode === mode.value ? 'active' : ''}
                    onClick={() => setOptimizationMode(mode.value)}
                  >
                    <Wand2 size={15} />
                    <span>
                      <b>{mode.label}</b>
                      <small>{mode.note}</small>
                    </span>
                  </button>
                ))}
              </div>

              <div className="switch-grid single">
                <label className="switch-row">
                  <input type="checkbox" checked={useStyleMemory} onChange={e => setUseStyleMemory(e.target.checked)} />
                  <span>
                    <Brain size={16} />
                    复用个人写作风格
                  </span>
                </label>
              </div>

              <div className="memory-summary">
                <b>{styleMemoryCount > 0 ? `已学习 ${styleMemoryCount} 篇` : '暂无风格记忆'}</b>
                {styleMemorySummary && <p>{styleMemorySummary}</p>}
              </div>
            </details>
          </div>
        </div>
      </section>

      {result && gate ? (
        <>
          <section className={`result-summary decision-banner ${gate.decision}`}>
            <div className="result-title-block">
              <span className="eyebrow">Publish Gate</span>
              <h2>{decisionLabels[gate.decision]}</h2>
              <p>{assessment?.overall_summary || gate.warnings[0] || gate.blocking_items[0] || '当前文章已完成体检。'}</p>
            </div>

            <div className="metric-grid">
              <AssessmentMetric label="总分" value={String(result.review?.score ?? '-')} />
              <AssessmentMetric label="事实风险" value={factRisk} />
              <AssessmentMetric label="风格匹配" value={String(styleAlignment?.score ?? '-')} />
              <AssessmentMetric label="优化模式" value={result.optimization?.mode_label || modeLabel(result.optimization_mode)} />
              <AssessmentMetric label="画像建议" value={String(result.persona_suggestions?.length ?? 0)} />
              <AssessmentMetric label="阈值" value={String(gate.score_threshold)} />
            </div>

            <GateList title="阻断项" items={gate.blocking_items} tone="danger" />
            <GateList title="发布前提醒" items={gate.warnings} tone="warning" />
          </section>

          <div className="assessment-layout">
            <section className="output-column">
              <OptimizationOverview optimization={result.optimization} />
              <PersonaSuggestionPanel suggestions={result.persona_suggestions || []} styleMemoryUsed={!!result.style_memory_used} />
              <ArticleCompare
                original={result.original_article || content}
                revised={result.revised_article || ''}
              />
              <TitleCandidates
                options={result.title_options || []}
                fallbackTitles={result.titles || []}
                selectedTitle={selectedTitle}
                onSelect={nextTitle => {
                  setSelectedTitle(nextTitle)
                  setTitle(nextTitle)
                }}
              />
              <EditorialAssessment result={result} />
              <ReviewPanel review={result.review} />
              <FactReviewPanel review={result.fact_review || {}} />
            </section>

            <aside className="assist-column">
              <StyleProfilePanel profile={result.style_profile || {}} />
              <WorkflowTracePanel engine={result.workflow_engine} trace={result.workflow_trace || []} />

              <section className="content-section">
                <div className="section-heading compact-heading">
                  <div>
                    <h2>风格共用</h2>
                    <p className="muted">这里学习到的风格，会同时影响创作页和体检页。</p>
                  </div>
                  <button
                    className="secondary"
                    onClick={handleLearnStyle}
                    disabled={styleMemoryLoading || content.trim().length < 50 || !apiReady}
                    title={backendActionTitle}
                  >
                    <Brain size={16} />
                    {styleMemoryLoading ? '学习中...' : '学习这篇'}
                  </button>
                </div>

                <label>风格学习备注</label>
                <textarea
                  className="memory-note"
                  value={styleMemoryNote}
                  onChange={e => setStyleMemoryNote(e.target.value)}
                  placeholder="例如：这篇的开头像我、语气自然、结尾克制"
                  rows={3}
                />

                {styleMemoryStatus && <p className="success">{styleMemoryStatus}</p>}
              </section>
            </aside>
          </div>
        </>
      ) : (
        <section className="empty-state assessment-empty">
          <div>
            <ClipboardCheck size={26} />
            <h2>等待体检</h2>
            <p>结果会分成发布判断、必须修改项、公众号专项评分和事实风险。</p>
          </div>
          <div className="empty-checks">
            <span><CheckCircle2 size={16} /> 开头钩子</span>
            <span><CheckCircle2 size={16} /> 手机阅读节奏</span>
            <span><CheckCircle2 size={16} /> 个人风格匹配</span>
            <span><CheckCircle2 size={16} /> 事实风险</span>
          </div>
        </section>
      )}
    </main>
  )
}

function AssessmentMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric-card">
      <span><ShieldCheck size={17} /></span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
      </div>
    </div>
  )
}

function GateList({ title, items, tone }: { title: string; items: string[]; tone: 'danger' | 'warning' }) {
  if (!items.length) return null
  const Icon = tone === 'danger' ? AlertTriangle : RefreshCw

  return (
    <div className={`gate-list ${tone}`}>
      <b>{title}</b>
      <ul>
        {items.map(item => (
          <li key={item}>
            <Icon size={15} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function OptimizationOverview({ optimization }: { optimization?: OptimizationSummary }) {
  if (!optimization) return null

  return (
    <section className="content-section optimization-overview">
      <div className="section-heading compact-heading">
        <div>
          <h2>文章优化</h2>
          <p className="muted">{optimization.summary || optimization.next_action}</p>
        </div>
        <span className="mode-pill">
          <Wand2 size={15} />
          {optimization.mode_label}
        </span>
      </div>

      <div className="optimization-grid">
        <OptimizationStat label="原始评分" value={String(optimization.score_before ?? '-')} />
        <OptimizationStat label="目标评分" value={`${optimization.target_score}+`} />
        <OptimizationStat label="画像信号" value={String(optimization.persona_signal_count)} />
      </div>

      {!!optimization.focus_areas?.length && <TagLine label="重点" items={optimization.focus_areas} />}
      {optimization.next_action && <p className="next-action"><b>下一步：</b>{optimization.next_action}</p>}
      {optimization.expected_score_lift && <p className="muted">{optimization.expected_score_lift}</p>}

      {!!optimization.quick_wins?.length && (
        <>
          <h3>快速提升点</h3>
          <div className="quick-win-list">
            {optimization.quick_wins.map(item => (
              <span key={item}>
                <CheckCircle2 size={15} />
                {item}
              </span>
            ))}
          </div>
        </>
      )}

      {!!optimization.risk_notes?.length && (
        <div className="risk-note-list">
          {optimization.risk_notes.map(item => (
            <p key={item}><ShieldCheck size={15} />{item}</p>
          ))}
        </div>
      )}
    </section>
  )
}

function OptimizationStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="optimization-stat">
      <small>{label}</small>
      <b>{value}</b>
    </div>
  )
}

function PersonaSuggestionPanel({
  suggestions,
  styleMemoryUsed,
}: {
  suggestions: PersonaSuggestion[]
  styleMemoryUsed: boolean
}) {
  if (!styleMemoryUsed) {
    return (
      <section className="content-section persona-panel empty-persona">
        <h2>画像驱动建议</h2>
        <p className="muted">本次未启用本地写作画像。</p>
      </section>
    )
  }

  if (!suggestions.length) {
    return (
      <section className="content-section persona-panel empty-persona">
        <h2>画像驱动建议</h2>
        <p className="muted">当前文章和本地画像冲突不明显，优先处理结构、来源和节奏。</p>
      </section>
    )
  }

  return (
    <section className="content-section persona-panel">
      <div className="section-heading compact-heading">
        <div>
          <h2>画像驱动建议</h2>
          <p className="muted">本地画像会影响建议优先级、标题候选和改写语气。</p>
        </div>
        <span className="mode-pill">
          <Brain size={15} />
          {suggestions.length} 条
        </span>
      </div>
      <div className="persona-suggestion-list">
        {suggestions.map((item, idx) => (
          <div className={`persona-suggestion ${item.priority}`} key={`${item.profile_signal}-${idx}`}>
            <div className="row-between">
              <b>{item.profile_signal}</b>
              <span>{priorityLabel(item.priority)}</span>
            </div>
            {item.article_gap && <p><b>偏差：</b>{item.article_gap}</p>}
            {item.suggestion && <p><b>建议：</b>{item.suggestion}</p>}
            {item.example && <pre>{item.example}</pre>}
          </div>
        ))}
      </div>
    </section>
  )
}

function WorkflowTracePanel({
  engine,
  trace,
}: {
  engine?: string
  trace: Array<{ step: string; status: string; note: string }>
}) {
  if (!trace.length && !engine) return null

  return (
    <section className="content-section workflow-trace-panel">
      <div className="section-heading compact-heading">
        <div>
          <h2>优化工作流</h2>
          <p className="muted">{engineLabel(engine)}</p>
        </div>
        <Workflow size={18} />
      </div>
      <div className="workflow-node-list">
        {trace.map(item => (
          <div className="workflow-node" key={item.step}>
            <span className={`dot ${item.status === 'done' ? 'done' : 'running'}`} />
            <div>
              <b>{workflowStepLabel(item.step)}</b>
              <p>{item.note}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function ArticleCompare({ original, revised }: { original: string; revised: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  if (!revised.trim()) return null

  async function handleCopyRevised() {
    try {
      await navigator.clipboard.writeText(revised)
      setCopyState('copied')
      window.setTimeout(() => setCopyState('idle'), 1600)
    } catch {
      setCopyState('failed')
      window.setTimeout(() => setCopyState('idle'), 1800)
    }
  }

  return (
    <section className="content-section article-compare-section">
      <div className="section-heading compact-heading">
        <div>
          <h2>发布稿对照</h2>
          <p className="muted">左边是原文，右边是按个人风格和公众号阅读节奏改过后的版本。</p>
        </div>
        <button className="secondary compact" onClick={handleCopyRevised} type="button">
          {copyState === 'copied' ? <Check size={15} /> : <Copy size={15} />}
          {copyState === 'copied' ? '已复制' : copyState === 'failed' ? '复制失败' : '复制修改稿'}
        </button>
      </div>
      <div className="article-compare-grid">
        <article className="article-version">
          <div className="version-title">原文</div>
          <div className="article-version-body">{original}</div>
        </article>
        <article className="article-version revised">
          <div className="version-title">修改后</div>
          <div className="article-version-body">{revised}</div>
        </article>
      </div>
    </section>
  )
}

function TitleCandidates({
  options,
  fallbackTitles,
  selectedTitle,
  onSelect,
}: {
  options: TitleOption[]
  fallbackTitles: string[]
  selectedTitle: string
  onSelect: (title: string) => void
}) {
  const selectableOptions = options.length
    ? options
    : fallbackTitles.map((title, idx) => ({
      title,
      reason: '根据文章正文生成的标题候选。',
      angle: '候选',
      style_fit: '基础公众号标题候选。',
      recommended: idx === 0,
    }))

  if (!selectableOptions.length) return null

  return (
    <section className="content-section">
      <h2>标题候选</h2>
      <div className="title-candidate-grid">
        {selectableOptions.map((option, idx) => (
          <button
            type="button"
            className={[
              'title-candidate',
              option.recommended ? 'primary-title' : '',
              selectedTitle === option.title ? 'selected' : '',
            ].filter(Boolean).join(' ')}
            key={`${option.title}-${idx}`}
            onClick={() => onSelect(option.title)}
          >
            <small>{option.recommended ? '推荐' : option.angle || `候选 ${idx + 1}`}</small>
            <b>{option.title}</b>
            {option.reason && <span>{option.reason}</span>}
            {option.style_fit && <em>{option.style_fit}</em>}
          </button>
        ))}
      </div>
    </section>
  )
}

function pickRecommendedTitle(options: TitleOption[], fallbackTitles: string[]) {
  return options.find(option => option.recommended)?.title || options[0]?.title || fallbackTitles[0] || ''
}

function EditorialAssessment({ result }: { result: ArticleAssessmentResult }) {
  const assessment = result.assessment || {}
  const coreDiagnosis = assessment.core_diagnosis
  const checklist = assessment.editorial_checklist || []
  const fixes = assessment.priority_fixes || []
  const revisionPlan = assessment.practical_revision_plan || []
  const sectionDiagnosis = assessment.section_diagnosis || []
  const samples = assessment.rewrite_samples || []
  const style = assessment.style_alignment

  return (
    <section className="content-section">
      <h2>编辑判断</h2>
      {coreDiagnosis && <CoreDiagnosisPanel diagnosis={coreDiagnosis} />}
      {style && (
        <div className="style-alignment">
          <div className="row-between">
            <b>风格匹配：{style.score ?? '-'}</b>
            <span>{result.style_memory_used ? '已使用风格记忆' : '未使用风格记忆'}</span>
          </div>
          {style.comment && <p>{style.comment}</p>}
          {!!style.matched_traits?.length && <TagLine label="符合" items={style.matched_traits} />}
          {!!style.off_track_traits?.length && <TagLine label="偏离" items={style.off_track_traits} />}
        </div>
      )}

      {!!revisionPlan.length && (
        <>
          <h3>实用修改路径</h3>
          <div className="revision-plan-list">
            {revisionPlan.map((step, idx) => <RevisionStepCard key={`${step.target}-${idx}`} step={step} fallbackStep={idx + 1} />)}
          </div>
        </>
      )}

      {!!sectionDiagnosis.length && (
        <>
          <h3>分段诊断</h3>
          <div className="section-diagnosis-list">
            {sectionDiagnosis.map((item, idx) => <SectionDiagnosisCard key={`${item.section}-${idx}`} item={item} />)}
          </div>
        </>
      )}

      {!!checklist.length && (
        <>
          <h3>公众号专项检查</h3>
          <div className="checklist-grid">
            {checklist.map(item => <ChecklistItem key={item.item} item={item} />)}
          </div>
        </>
      )}

      {!!fixes.length && (
        <>
          <h3>优先修改项</h3>
          <div className="fix-list">
            {fixes.map((fix, idx) => <PriorityFixCard key={`${fix.area}-${idx}`} fix={fix} />)}
          </div>
        </>
      )}

      {!!samples.length && (
        <>
          <h3>可替换示例</h3>
          <div className="sample-list">
            {samples.map((sample, idx) => <RewriteSampleCard key={`${sample.section}-${idx}`} sample={sample} />)}
          </div>
        </>
      )}

      {assessment.final_advice && <p className="quality applied">{assessment.final_advice}</p>}
    </section>
  )
}

function CoreDiagnosisPanel({ diagnosis }: { diagnosis: CoreDiagnosis }) {
  return (
    <div className="core-diagnosis">
      {diagnosis.main_argument && <p><b>主观点：</b>{diagnosis.main_argument}</p>}
      {diagnosis.reader_takeaway && <p><b>读者带走：</b>{diagnosis.reader_takeaway}</p>}
      {diagnosis.biggest_gap && <p><b>最大缺口：</b>{diagnosis.biggest_gap}</p>}
      {diagnosis.best_next_move && <p><b>下一步：</b>{diagnosis.best_next_move}</p>}
    </div>
  )
}

function RevisionStepCard({ step, fallbackStep }: { step: PracticalRevisionStep; fallbackStep: number }) {
  return (
    <div className="revision-step-card">
      <small>Step {step.step || fallbackStep}</small>
      <b>{step.target}</b>
      <p>{step.action}</p>
      {step.expected_effect && <p className="muted">效果：{step.expected_effect}</p>}
    </div>
  )
}

function SectionDiagnosisCard({ item }: { item: SectionDiagnosis }) {
  return (
    <div className={`section-diagnosis-card ${item.status}`}>
      <div className="row-between">
        <b>{item.section}</b>
        <span>{item.status}</span>
      </div>
      <p>{item.problem}</p>
      {item.fix && <p><b>怎么改：</b>{item.fix}</p>}
      {item.rewrite_hint && <p className="muted">改写方向：{item.rewrite_hint}</p>}
    </div>
  )
}

function ChecklistItem({ item }: { item: EditorialChecklistItem }) {
  return (
    <div className={`check-item ${item.status}`}>
      <div className="row-between">
        <b>{item.item}</b>
        <span>{item.status}</span>
      </div>
      <p>{item.note}</p>
      {item.fix && <p className="muted">建议：{item.fix}</p>}
    </div>
  )
}

function PriorityFixCard({ fix }: { fix: PriorityFix }) {
  return (
    <div className={`fix-card ${fix.priority}`}>
      <div className="row-between">
        <b>{fix.issue}</b>
        <span>{fix.priority}</span>
      </div>
      <p>{fix.suggestion}</p>
      {fix.replacement && <pre>{fix.replacement}</pre>}
    </div>
  )
}

function RewriteSampleCard({ sample }: { sample: RewriteSample }) {
  return (
    <div className="sample-card">
      <b>{sample.section}</b>
      {sample.before && <p><span>原文：</span>{sample.before}</p>}
      {sample.after && <p><span>建议：</span>{sample.after}</p>}
      {sample.reason && <p className="muted">{sample.reason}</p>}
    </div>
  )
}

function TagLine({ label, items }: { label: string; items: string[] }) {
  return (
    <p className="tag-line">
      <b>{label}</b>
      {items.map(item => <span key={item}>{item}</span>)}
    </p>
  )
}

function modeLabel(mode?: OptimizationMode) {
  return optimizationModes.find(item => item.value === mode)?.label || '发布稿'
}

function priorityLabel(priority: PersonaSuggestion['priority']) {
  if (priority === 'high') return '高'
  if (priority === 'low') return '低'
  return '中'
}

function engineLabel(engine?: string) {
  if (engine === 'langgraph') return 'LangGraph StateGraph'
  if (engine === 'classic') return '本地顺序编排'
  if (engine === 'demo-local') return 'Demo 本地输出'
  return engine || '工作流'
}

function workflowStepLabel(step: string) {
  const labels: Record<string, string> = {
    normalize: '输入归一',
    review_sources: '并行审查',
    assess_and_rewrite: '评估改写',
    build_publish_gate: '发布门槛',
    summarize_optimization: '画像建议',
  }
  return labels[step] || step
}
