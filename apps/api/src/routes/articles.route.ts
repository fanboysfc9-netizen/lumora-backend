import { Router, Request, Response } from 'express'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import authenticateSupabaseRequest from '../middleware/supabase-auth.middleware'
import { getWikipediaArticle, searchWikipedia } from '../services/articles.service'
import { answerArticleQuestion, generateArticleInsights } from '../services/article-ai.service'
import groqService from '../services/groq.service'
import { reviewArticle, reviewArticleSearchResults } from '../services/article-safety.service'

const router = Router()

function storageClient(req: Request): SupabaseClient {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key || !req.auth?.accessToken) throw new Error('Article storage is unavailable')
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${req.auth.accessToken}` } }
  })
}

function safeErrorStatus(error: any) {
  return error?.status === 404 ? 404 : 502
}

router.get('/search', async (req: Request, res: Response) => {
  try {
    const articles = await searchWikipedia(req.query.q)
    const safety = await reviewArticleSearchResults(articles, (text) => groqService.reviewTextSafety(text))
    if (safety === 'block') return res.status(451).json({ ok: false, error: 'These results are not available in the learning library.' })
    if (safety === 'unavailable') return res.status(503).json({ ok: false, error: 'Article safety checks are temporarily unavailable.' })
    return res.json({ ok: true, articles })
  } catch (error: any) {
    console.error('[articles] search failed', error?.message || error)
    return res.status(safeErrorStatus(error)).json({ ok: false, error: 'Wikipedia search is temporarily unavailable.' })
  }
})

router.get('/article/:title', async (req: Request, res: Response) => {
  try {
    const article = await getWikipediaArticle(req.params.title)
    const safety = await reviewArticle(article, (text) => groqService.reviewTextSafety(text))
    if (safety === 'block') return res.status(451).json({ ok: false, error: 'This article is not available in the learning library.' })
    if (safety === 'unavailable') return res.status(503).json({ ok: false, error: 'Article safety checks are temporarily unavailable.' })
    return res.json({ ok: true, article })
  } catch (error: any) {
    console.error('[articles] article retrieval failed', error?.message || error)
    return res.status(safeErrorStatus(error)).json({ ok: false, error: error?.status === 404 ? 'Article not found.' : 'Wikipedia article is temporarily unavailable.' })
  }
})

router.post('/article/:title/insights', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    const article = await getWikipediaArticle(req.params.title)
    const safety = await reviewArticle(article, (text) => groqService.reviewTextSafety(text))
    if (safety === 'block') return res.status(451).json({ ok: false, error: 'This article is not available in the learning library.' })
    if (safety === 'unavailable') return res.status(503).json({ ok: false, error: 'Article safety checks are temporarily unavailable.' })
    const insights = await generateArticleInsights(article)
    return res.json({ ok: true, insights })
  } catch (error: any) {
    console.error('[articles] insight generation failed', error?.message || error)
    return res.status(error?.status === 404 ? 404 : 502).json({ ok: false, error: error?.message || 'Article insights are temporarily unavailable.' })
  }
})

router.post('/article/:title/ask', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 1000) : ''
  if (!question) return res.status(400).json({ ok: false, error: 'Enter a question about this article.' })
  try {
    const article = await getWikipediaArticle(req.params.title)
    const [articleSafety, questionSafety] = await Promise.all([
      reviewArticle(article, (text) => groqService.reviewTextSafety(text)),
      groqService.reviewTextSafety(question)
    ])
    if (articleSafety === 'block' || questionSafety === 'block') return res.status(451).json({ ok: false, error: 'This request is not available in the learning library.' })
    if (articleSafety === 'unavailable' || questionSafety === 'unavailable') return res.status(503).json({ ok: false, error: 'Article safety checks are temporarily unavailable.' })
    const answer = await answerArticleQuestion(article, question)
    return res.json({ ok: true, answer, sourceUrl: article.sourceUrl })
  } catch (error: any) {
    console.error('[articles] question answering failed', error?.message || error)
    return res.status(error?.status === 404 ? 404 : 502).json({ ok: false, error: error?.message || 'The article assistant is temporarily unavailable.' })
  }
})

router.get('/saved', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    const { data, error } = await storageClient(req).from('saved_articles')
      .select('page_key,title,source_url,description,thumbnail_url,category,summary,created_at')
      .eq('user_id', req.auth!.userId).order('created_at', { ascending: false }).limit(100)
    if (error) throw error
    return res.json({ ok: true, articles: data || [] })
  } catch (error: any) {
    console.error('[articles] saved list failed', error?.message || error)
    return res.status(500).json({ ok: false, error: 'Saved articles are unavailable.' })
  }
})

router.put('/saved', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  const article = req.body?.article
  if (!article || typeof article.key !== 'string' || typeof article.title !== 'string' || !/^https:\/\/en\.wikipedia\.org\//.test(String(article.sourceUrl || ''))) {
    return res.status(400).json({ ok: false, error: 'A valid Wikipedia article is required.' })
  }
  try {
    const row = {
      user_id: req.auth!.userId,
      page_key: article.key.slice(0, 240),
      title: article.title.slice(0, 240),
      source_url: article.sourceUrl,
      description: String(article.description || '').slice(0, 500),
      thumbnail_url: typeof article.thumbnailUrl === 'string' && /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(article.thumbnailUrl) ? article.thumbnailUrl : null,
      category: typeof article.category === 'string' ? article.category.slice(0, 60) : null,
      summary: typeof article.summary === 'string' ? article.summary.slice(0, 1600) : null
    }
    const { error } = await storageClient(req).from('saved_articles').upsert(row, { onConflict: 'user_id,page_key' })
    if (error) throw error
    return res.json({ ok: true })
  } catch (error: any) {
    console.error('[articles] save failed', error?.message || error)
    return res.status(500).json({ ok: false, error: 'This article could not be saved.' })
  }
})

router.delete('/saved/:key', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    const { error } = await storageClient(req).from('saved_articles')
      .delete().eq('user_id', req.auth!.userId).eq('page_key', req.params.key)
    if (error) throw error
    return res.status(204).send()
  } catch (error: any) {
    console.error('[articles] remove saved article failed', error?.message || error)
    return res.status(500).json({ ok: false, error: 'This article could not be removed.' })
  }
})

router.get('/history', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    const { data, error } = await storageClient(req).from('article_reading_history')
      .select('page_key,title,source_url,description,thumbnail_url,category,summary,read_at')
      .eq('user_id', req.auth!.userId).order('read_at', { ascending: false }).limit(50)
    if (error) throw error
    return res.json({ ok: true, articles: data || [] })
  } catch (error: any) {
    console.error('[articles] history read failed', error?.message || error)
    return res.status(500).json({ ok: false, error: 'Reading history is unavailable.' })
  }
})

router.post('/history', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  const article = req.body?.article
  if (!article || typeof article.key !== 'string' || typeof article.title !== 'string' || !/^https:\/\/en\.wikipedia\.org\//.test(String(article.sourceUrl || ''))) {
    return res.status(400).json({ ok: false, error: 'A valid Wikipedia article is required.' })
  }
  try {
    const row = {
      user_id: req.auth!.userId,
      page_key: article.key.slice(0, 240),
      title: article.title.slice(0, 240),
      source_url: article.sourceUrl,
      description: String(article.description || '').slice(0, 500),
      thumbnail_url: typeof article.thumbnailUrl === 'string' && /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(article.thumbnailUrl) ? article.thumbnailUrl : null,
      category: typeof article.category === 'string' ? article.category.slice(0, 60) : null,
      summary: typeof article.summary === 'string' ? article.summary.slice(0, 1600) : null,
      read_at: new Date().toISOString()
    }
    const { error } = await storageClient(req).from('article_reading_history').upsert(row, { onConflict: 'user_id,page_key' })
    if (error) throw error
    return res.json({ ok: true })
  } catch (error: any) {
    console.error('[articles] history write failed', error?.message || error)
    return res.status(500).json({ ok: false, error: 'Reading history could not be updated.' })
  }
})

export default router
