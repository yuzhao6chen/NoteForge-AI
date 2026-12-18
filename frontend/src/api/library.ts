import { getJson, putJson } from './client'

export interface ArticleSummary {
  id: string
  title: string
  platform: string
  status: string
  created_at: string
  updated_at: string
  preview?: string
  version_count?: number
  path: string
}

export interface MaterialSummary {
  id: string
  title: string
  source_type?: string
  source_name?: string
  summary?: string
  created_at: string
  preview?: string
  path: string
}

export interface StoredArticle extends ArticleSummary {
  version_count: number
  outline?: string
  content: string
  body_content: string
  metadata?: Record<string, unknown>
}

export interface StoredMaterial extends MaterialSummary {
  content: string
  body_content: string
  metadata?: Record<string, unknown>
}

export interface ArticleVersion {
  article_id: string
  version_id: string
  version_no: number
  title: string
  platform: string
  status: string
  change_note: string
  created_at: string
  outline?: string
  preview?: string
  path: string
  content?: string
  body_content?: string
}

export interface ArticleSavePayload {
  expected_version_count: number
  title: string
  content: string
  platform: string
  outline?: string
  status?: string
  change_note?: string
}

export function listArticles() {
  return getJson<ArticleSummary[]>('/api/articles')
}

export function getArticle(articleId: string) {
  return getJson<StoredArticle>(`/api/articles/${encodeURIComponent(articleId)}`)
}

export function saveArticle(articleId: string, payload: ArticleSavePayload) {
  return putJson<StoredArticle & { saved_version: ArticleVersion }>(`/api/articles/${encodeURIComponent(articleId)}`, payload)
}

export function listMaterials() {
  return getJson<MaterialSummary[]>('/api/materials')
}

export function getMaterial(materialId: string) {
  return getJson<StoredMaterial>(`/api/materials/${encodeURIComponent(materialId)}`)
}

export function listArticleVersions(articleId: string) {
  return getJson<ArticleVersion[]>(`/api/articles/${encodeURIComponent(articleId)}/versions`)
}

export function getArticleVersion(articleId: string, versionNo: number) {
  return getJson<ArticleVersion>(`/api/articles/${encodeURIComponent(articleId)}/versions/${versionNo}`)
}
