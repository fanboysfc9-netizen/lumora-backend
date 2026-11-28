import { Session } from '@supabase/supabase-js'
import { buildWorkspaceApiUrl } from '../utils/api-endpoints'
import { authenticatedFetch } from '../utils/api-client'

export type ArticleSearchItem = {
  key: string
  title: string
  description: string
  excerpt: string
  thumbnailUrl: string | null
  sourceUrl: string
}

export type ArticleSection = { heading: string; paragraphs: string[] }

export type WikipediaArticle = {
  key: string
  title: string
  description: string
  thumbnailUrl: string | null
  imageSourceUrl: string | null
  sourceUrl: string
  historyUrl: string
  language: string
  lastModified: string | null
  licenseName: string
  licenseUrl: string
  wordCount: number
  readingMinutes: number
  contentTruncated: boolean
  sections: ArticleSection[]
  related: ArticleSearchItem[]
}

export type ArticleInsights = {
  summary: string
  simpleExplanation: string
  keyTakeaways: string[]
  category: string
  relatedTopics: string[]
  generatedAt: string
  sourceUrl: string
}

export type ArticleLibraryItem = {
  page_key: string
  title: string
  source_url: string
  description: string
  thumbnail_url: string | null
  category: string | null
  summary: string | null
  created_at?: string
  read_at?: string
}

async function requestJson<T>(url: string, session: Pick<Session, 'access_token'> | null, init: RequestInit = {}): Promise<T> {
  const response = session
    ? await authenticatedFetch(url, session, init)
    : await fetch(url, init)
  const body = await response.text()
  let payload: any
  try {
    payload = body ? JSON.parse(body) : {}
  } catch {
    const contentType = response.headers.get('content-type') || 'unknown content type'
    if (!contentType.toLowerCase().includes('json')) {
      throw new Error(
        `Articles service returned a non-JSON response (HTTP ${response.status}, ${contentType}). Check that the backend URL points to a deployment with Articles support.`
      )
    }
    throw new Error(`Articles service returned invalid JSON (HTTP ${response.status}).`)
  }
  if (!response.ok || payload?.ok === false) {
    throw new Error(typeof payload?.error === 'string' ? payload.error : 'Articles service is unavailable.')
  }
  return payload as T
}

function articlesUrl(apiUrl: string, path: string) {
  return buildWorkspaceApiUrl(apiUrl, `/articles${path}`)
}

export async function searchArticles(apiUrl: string, query: string): Promise<ArticleSearchItem[]> {
  const payload = await requestJson<{ articles: ArticleSearchItem[] }>(
    articlesUrl(apiUrl, `/search?q=${encodeURIComponent(query)}`), null
  )
  return Array.isArray(payload.articles) ? payload.articles : []
}

export async function getArticle(apiUrl: string, title: string): Promise<WikipediaArticle> {
  const payload = await requestJson<{ article: WikipediaArticle }>(
    articlesUrl(apiUrl, `/article/${encodeURIComponent(title)}`), null
  )
  return payload.article
}

export async function getArticleInsights(apiUrl: string, session: Pick<Session, 'access_token'>, title: string): Promise<ArticleInsights> {
  const payload = await requestJson<{ insights: ArticleInsights }>(
    articlesUrl(apiUrl, `/article/${encodeURIComponent(title)}/insights`), session, { method: 'POST' }
  )
  return payload.insights
}

export async function askAboutArticle(apiUrl: string, session: Pick<Session, 'access_token'>, title: string, question: string): Promise<string> {
  const payload = await requestJson<{ answer: string }>(
    articlesUrl(apiUrl, `/article/${encodeURIComponent(title)}/ask`),
    session,
    { method: 'POST', body: JSON.stringify({ question }) }
  )
  return payload.answer
}

export async function getArticleLibrary(apiUrl: string, session: Pick<Session, 'access_token'>, list: 'saved' | 'history'): Promise<ArticleLibraryItem[]> {
  const payload = await requestJson<{ articles: ArticleLibraryItem[] }>(articlesUrl(apiUrl, `/${list}`), session)
  return Array.isArray(payload.articles) ? payload.articles : []
}

export async function recordArticleRead(apiUrl: string, session: Pick<Session, 'access_token'>, article: WikipediaArticle, insights?: ArticleInsights | null) {
  await requestJson(articlesUrl(apiUrl, '/history'), session, {
    method: 'POST',
    body: JSON.stringify({ article: {
      key: article.key,
      title: article.title,
      sourceUrl: article.sourceUrl,
      description: article.description,
      thumbnailUrl: article.thumbnailUrl,
      category: insights?.category,
      summary: insights?.summary
    } })
  })
}

export async function saveArticle(apiUrl: string, session: Pick<Session, 'access_token'>, article: WikipediaArticle, insights?: ArticleInsights | null) {
  await requestJson(articlesUrl(apiUrl, '/saved'), session, {
    method: 'PUT',
    body: JSON.stringify({ article: {
      key: article.key,
      title: article.title,
      sourceUrl: article.sourceUrl,
      description: article.description,
      thumbnailUrl: article.thumbnailUrl,
      category: insights?.category,
      summary: insights?.summary
    } })
  })
}

export async function removeSavedArticle(apiUrl: string, session: Pick<Session, 'access_token'>, key: string) {
  await requestJson(articlesUrl(apiUrl, `/saved/${encodeURIComponent(key)}`), session, { method: 'DELETE' })
}
