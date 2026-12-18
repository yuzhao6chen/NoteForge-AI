export interface WritingStudioSeed {
  id: string
  materialTitle: string
  sourceName?: string
  content: string
  targetReader?: string
  style?: string
  selectedTopic?: string
}

export interface ArticleAssessmentSeed {
  id: string
  title: string
  content: string
  targetReader?: string
}
