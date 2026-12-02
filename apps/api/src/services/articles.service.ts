export type ArticleSearchResult = {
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
  related: ArticleSearchResult[]
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>
type CacheEntry<T> = { expiresAt: number; value: T }

const SEARCH_TTL_MS = 5 * 60 * 1000
const ARTICLE_TTL_MS = 30 * 60 * 1000
const CACHE_LIMIT = 80
const MAX_ARTICLE_TEXT_LENGTH = 180000
const searchCache = new Map<string, CacheEntry<ArticleSearchResult[]>>()
const articleCache = new Map<string, CacheEntry<WikipediaArticle>>()
const WIKIMEDIA_API = 'https://en.wikipedia.org/w/rest.php/v1'

function cleanText(value: unknown, maxLength = 4000): string {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

function safeWikipediaUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.startsWith('//') ? `https:${value}` : value)
    return url.protocol === 'https:' && (url.hostname === 'en.wikipedia.org' || url.hostname === 'upload.wikimedia.org' || url.hostname === 'thumb.wikimedia.org')
      ? url.toString()
      : null
  } catch {
    return null
  }
}

function safeLicenseUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.startsWith('//') ? `https:${value}` : value)
    return url.protocol === 'https:' && url.hostname === 'creativecommons.org' ? url.toString() : null
  } catch {
    return null
  }
}

function articleSourceUrl(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
}

function cacheGet<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key)
    return null
  }
  return entry.value
}

function cacheSet<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttl: number) {
  cache.set(key, { value, expiresAt: Date.now() + ttl })
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string)
}

async function getJson(url: string, fetchImpl: FetchLike, timeoutMs = 8000): Promise<any> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LumoraCognita/1.0 (https://github.com/fanboysfc9-netizen/lumora-backend)'
      },
      signal: controller.signal
    })
    if (!response.ok) {
      const error = new Error(response.status === 404 ? 'Wikipedia article not found' : 'Wikipedia is temporarily unavailable') as Error & { status?: number }
      error.status = response.status
      throw error
    }
    return response.json()
  } finally {
    clearTimeout(timeout)
  }
}

async function getText(url: string, fetchImpl: FetchLike, timeoutMs = 12000): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      headers: {
        Accept: 'text/html',
        'User-Agent': 'LumoraCognita/1.0 (https://github.com/fanboysfc9-netizen/lumora-backend)'
      },
      signal: controller.signal
    })
    if (!response.ok) {
      const error = new Error(response.status === 404 ? 'Wikipedia article not found' : 'Wikipedia is temporarily unavailable') as Error & { status?: number }
      error.status = response.status
      throw error
    }
    return response.text()
  } finally {
    clearTimeout(timeout)
  }
}

function decodeHtmlEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
    rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', copy: '©'
  }
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const hex = entity[1]?.toLowerCase() === 'x'
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10)
      return Number.isFinite(code) ? String.fromCodePoint(Math.min(code, 0x10ffff)) : match
    }
    return named[entity.toLowerCase()] ?? match
  })
}

function htmlToSections(html: string): { sections: ArticleSection[]; truncated: boolean } {
  const safeHtml = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template|noscript|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(?:nav|header|footer|aside)\b[^>]*>[\s\S]*?<\/(?:nav|header|footer|aside)\s*>/gi, '')
  const sections: ArticleSection[] = []
  let heading = 'Introduction'
  let paragraphs: string[] = []
  let totalLength = 0
  let truncated = false
  const flush = () => {
    if (paragraphs.length) sections.push({ heading, paragraphs })
    paragraphs = []
  }
  const blocks = /<(h[2-6])\b[^>]*>([\s\S]*?)<\/\1\s*>|<(p|li)\b[^>]*>([\s\S]*?)<\/\3\s*>/gi
  let match: RegExpExecArray | null
  while ((match = blocks.exec(safeHtml))) {
    if (totalLength >= MAX_ARTICLE_TEXT_LENGTH) {
      truncated = true
      break
    }
    if (match[1]) {
      flush()
      heading = cleanText(decodeHtmlEntities(match[2]), 180) || 'Section'
    } else {
      const text = cleanText(decodeHtmlEntities(match[4]), Math.min(5000, MAX_ARTICLE_TEXT_LENGTH - totalLength))
      if (text.length > 30 && paragraphs.length < 60) {
        paragraphs.push(text)
        totalLength += text.length
        if (text.length < cleanText(decodeHtmlEntities(match[4]), 5000).length) truncated = true
      }
    }
  }
  flush()
  return { sections: sections.slice(0, 40), truncated }
}

function safeSearchResult(page: any): ArticleSearchResult | null {
  const title = cleanText(page?.title, 240)
  const key = cleanText(page?.key, 240)
  if (!title || !key) return null
  return {
    key,
    title,
    description: cleanText(page?.description, 500),
    excerpt: cleanText(page?.excerpt, 700),
    thumbnailUrl: safeWikipediaUrl(page?.thumbnail?.url),
    sourceUrl: articleSourceUrl(title)
  }
}

export function normalizeArticleQuery(value: unknown): string {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
}

export async function searchWikipedia(value: unknown, options: { fetchImpl?: FetchLike; timeoutMs?: number } = {}): Promise<ArticleSearchResult[]> {
  const query = normalizeArticleQuery(value)
  if (!query) return []
  const key = query.toLowerCase()
  const cached = cacheGet(searchCache, key)
  if (cached) return cached
  const fetchImpl = options.fetchImpl || fetch
  const url = new URL(`${WIKIMEDIA_API}/search/page`)
  url.searchParams.set('q', query)
  url.searchParams.set('limit', '10')
  const payload = await getJson(url.toString(), fetchImpl, options.timeoutMs ?? 8000)
  const results = Array.isArray(payload?.pages)
    ? payload.pages.map(safeSearchResult).filter(Boolean) as ArticleSearchResult[]
    : []
  cacheSet(searchCache, key, results, SEARCH_TTL_MS)
  return results
}

export async function getWikipediaArticle(value: unknown, options: { fetchImpl?: FetchLike } = {}): Promise<WikipediaArticle> {
  const title = normalizeArticleQuery(value)
  if (!title) throw new Error('Article title is required')
  const cacheKey = title.toLowerCase()
  const cached = cacheGet(articleCache, cacheKey)
  if (cached) return cached
  const fetchImpl = options.fetchImpl || fetch
  const encodedTitle = encodeURIComponent(title.replace(/ /g, '_'))
  const [page, html, searchResults] = await Promise.all([
    getJson(`${WIKIMEDIA_API}/page/${encodedTitle}/bare`, fetchImpl),
    getText(`${WIKIMEDIA_API}/page/${encodedTitle}/html`, fetchImpl),
    searchWikipedia(title, { fetchImpl })
  ])
  const parsedContent = htmlToSections(html)
  const sections = parsedContent.sections
  if (!sections.length) {
    throw new Error('Wikipedia did not return readable article text')
  }
  const fullText = sections.flatMap((section) => [section.heading, ...section.paragraphs]).join(' ')
  const sourceTitle = cleanText(page?.title || title, 240)
  const matchingSearchResult = searchResults.find((result) =>
    result.key.toLowerCase() === String(page?.key || '').toLowerCase() ||
    result.title.toLowerCase() === sourceTitle.toLowerCase()
  )
  const thumbnailUrl = matchingSearchResult?.thumbnailUrl || null
  const imageUrl = thumbnailUrl ? new URL(thumbnailUrl) : null
  const pathParts = imageUrl?.pathname.split('/') || []
  const thumbIndex = pathParts.indexOf('thumb')
  const imageFile = imageUrl
    ? decodeURIComponent(pathParts[thumbIndex >= 0 ? thumbIndex + 3 : pathParts.length - 1] || '')
    : ''
  const related = searchResults
    .filter((result) => result.key.toLowerCase() !== String(page?.key || '').toLowerCase() && result.title.toLowerCase() !== sourceTitle.toLowerCase())
    .slice(0, 6)
  const licenseUrl = safeLicenseUrl(page?.license?.url) || 'https://creativecommons.org/licenses/by-sa/4.0/'
  const article: WikipediaArticle = {
    key: cleanText(page?.key || title.replace(/ /g, '_'), 240),
    title: sourceTitle,
    description: cleanText(matchingSearchResult?.description, 500),
    thumbnailUrl,
    imageSourceUrl: imageFile ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(imageFile.replace(/ /g, '_'))}` : null,
    sourceUrl: articleSourceUrl(sourceTitle),
    historyUrl: `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(sourceTitle)}&action=history`,
    language: 'en',
    lastModified: typeof page?.latest?.timestamp === 'string' ? page.latest.timestamp : null,
    licenseName: cleanText(page?.license?.title || 'Creative Commons Attribution-ShareAlike', 160),
    licenseUrl,
    wordCount: fullText.split(/\s+/).filter(Boolean).length,
    readingMinutes: Math.max(1, Math.ceil(fullText.split(/\s+/).filter(Boolean).length / 220)),
    contentTruncated: parsedContent.truncated,
    sections,
    related
  }
  cacheSet(articleCache, cacheKey, article, ARTICLE_TTL_MS)
  return article
}

export function clearWikipediaCache() {
  searchCache.clear()
  articleCache.clear()
}

export default { searchWikipedia, getWikipediaArticle, normalizeArticleQuery, clearWikipediaCache }
