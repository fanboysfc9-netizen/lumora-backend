"use client"

import React, { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Session } from '@supabase/supabase-js'
import {
  ArticleInsights, ArticleLibraryItem, ArticleSearchItem, getArticle, getArticleInsights,
  getArticleLibrary, recordArticleRead, removeSavedArticle, saveArticle, searchArticles,
  WikipediaArticle, askAboutArticle
} from '../lib/articles-api'

const CATEGORIES = [
  'Technology', 'Artificial Intelligence', 'Science', 'Mathematics', 'History',
  'Business', 'Education', 'Health', 'Engineering', 'Philosophy'
]

type Props = {
  apiUrl: string
  session: Session | null
  onRequireAuth: () => void
}

function libraryItemToSearchItem(item: ArticleLibraryItem): ArticleSearchItem {
  return {
    key: item.page_key,
    title: item.title,
    description: item.description,
    excerpt: item.summary || item.description,
    thumbnailUrl: item.thumbnail_url,
    sourceUrl: item.source_url
  }
}

function formatReadDate(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export default function ArticlesWorkspace({ apiUrl, session, onRequireAuth }: Props) {
  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState<ArticleSearchItem[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [activeArticle, setActiveArticle] = useState<WikipediaArticle | null>(null)
  const [articleLoading, setArticleLoading] = useState(false)
  const [articleError, setArticleError] = useState<string | null>(null)
  const [insights, setInsights] = useState<ArticleInsights | null>(null)
  const [insightsLoading, setInsightsLoading] = useState(false)
  const [insightsError, setInsightsError] = useState<string | null>(null)
  const [savedArticles, setSavedArticles] = useState<ArticleLibraryItem[]>([])
  const [readingHistory, setReadingHistory] = useState<ArticleLibraryItem[]>([])
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [libraryView, setLibraryView] = useState<'discover' | 'saved' | 'history'>('discover')
  const [categoryFilter, setCategoryFilter] = useState('All topics')
  const [saveBusy, setSaveBusy] = useState(false)
  const [articleNotice, setArticleNotice] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState<string | null>(null)
  const [askError, setAskError] = useState<string | null>(null)
  const searchRequestId = useRef(0)
  const articleRequestId = useRef(0)

  const isSaved = useMemo(
    () => Boolean(activeArticle && savedArticles.some((item) => item.page_key === activeArticle.key)),
    [activeArticle, savedArticles]
  )

  const loadLibrary = useCallback(async () => {
    if (!session) {
      setSavedArticles([])
      setReadingHistory([])
      return
    }
    setLibraryLoading(true)
    setLibraryError(null)
    try {
      const [saved, history] = await Promise.all([
        getArticleLibrary(apiUrl, session, 'saved'),
        getArticleLibrary(apiUrl, session, 'history')
      ])
      setSavedArticles(saved)
      setReadingHistory(history)
    } catch (error) {
      setLibraryError(error instanceof Error ? error.message : 'Your article library could not be loaded.')
    } finally {
      setLibraryLoading(false)
    }
  }, [apiUrl, session])

  useEffect(() => { void loadLibrary() }, [loadLibrary])

  async function runSearch(searchTerm: string) {
    const term = searchTerm.trim()
    if (!term) {
      setSearchError('Enter a topic or keyword to search.')
      return
    }
    setQuery(term)
    const requestId = ++searchRequestId.current
    setLibraryView('discover')
    setSearchLoading(true)
    setSearchError(null)
    setSearchResults([])
    try {
      const results = await searchArticles(apiUrl, term)
      if (requestId !== searchRequestId.current) return
      setSearchResults(results)
      if (!results.length) setSearchError('No matching Wikipedia articles. Try a broader topic.')
    } catch (error) {
      if (requestId !== searchRequestId.current) return
      setSearchError(error instanceof Error ? error.message : 'Wikipedia search is temporarily unavailable.')
    } finally {
      if (requestId === searchRequestId.current) setSearchLoading(false)
    }
  }

  async function openArticle(title: string) {
    const requestId = ++articleRequestId.current
    setLibraryView('discover')
    setActiveArticle(null)
    setInsights(null)
    setInsightsError(null)
    setInsightsLoading(Boolean(session))
    setArticleError(null)
    setArticleNotice(null)
    setAnswer(null)
    setAskError(null)
    setQuestion('')
    setArticleLoading(true)
    try {
      const article = await getArticle(apiUrl, title)
      if (requestId !== articleRequestId.current) return
      setActiveArticle(article)
      setArticleLoading(false)
      if (session) {
        const [generated] = await Promise.all([
          getArticleInsights(apiUrl, session, article.title).catch((error) => {
            setInsightsError(error instanceof Error ? error.message : 'AI processing is temporarily unavailable.')
            return null
          }),
          recordArticleRead(apiUrl, session, article).catch(() => undefined)
        ])
        if (requestId !== articleRequestId.current) return
        if (generated) {
          setInsights(generated)
          void recordArticleRead(apiUrl, session, article, generated).catch(() => undefined)
        }
        await loadLibrary()
      }
    } catch (error) {
      if (requestId !== articleRequestId.current) return
      setArticleError(error instanceof Error ? error.message : 'Wikipedia article is temporarily unavailable.')
    } finally {
      if (requestId === articleRequestId.current) {
        setArticleLoading(false)
        setInsightsLoading(false)
      }
    }
  }

  async function toggleSaved() {
    if (!session) {
      onRequireAuth()
      return
    }
    if (!activeArticle) return
    setSaveBusy(true)
    setArticleNotice(null)
    try {
      if (isSaved) {
        await removeSavedArticle(apiUrl, session, activeArticle.key)
        setSavedArticles((items) => items.filter((item) => item.page_key !== activeArticle.key))
        setArticleNotice('Removed from your saved articles.')
      } else {
        await saveArticle(apiUrl, session, activeArticle, insights)
        setSavedArticles((items) => [{
          page_key: activeArticle.key,
          title: activeArticle.title,
          source_url: activeArticle.sourceUrl,
          description: activeArticle.description,
          thumbnail_url: activeArticle.thumbnailUrl,
          category: insights?.category || null,
          summary: insights?.summary || null
        }, ...items.filter((item) => item.page_key !== activeArticle.key)])
        setArticleNotice('Saved to your article library.')
      }
    } catch (error) {
      setArticleNotice(error instanceof Error ? error.message : 'This article could not be saved.')
    } finally {
      setSaveBusy(false)
    }
  }

  async function askQuestion(event: FormEvent) {
    event.preventDefault()
    if (!session) {
      onRequireAuth()
      return
    }
    if (!activeArticle || !question.trim()) return
    setAsking(true)
    setAskError(null)
    setAnswer(null)
    try {
      setAnswer(await askAboutArticle(apiUrl, session, activeArticle.title, question.trim()))
    } catch (error) {
      setAskError(error instanceof Error ? error.message : 'The article assistant is temporarily unavailable.')
    } finally {
      setAsking(false)
    }
  }

  function showLibrary(view: 'saved' | 'history') {
    if (!session) {
      onRequireAuth()
      return
    }
    setActiveArticle(null)
    setLibraryView(view)
    setLibraryError(null)
    void loadLibrary()
  }

  function renderArticleCard(article: ArticleSearchItem, date?: string) {
    return (
      <button className="article-card" type="button" key={`${article.key}-${date || ''}`} onClick={() => void openArticle(article.title)}>
        {article.thumbnailUrl
          ? <img className="article-card-image" src={article.thumbnailUrl} alt="" loading="lazy" />
          : <span className="article-card-placeholder" aria-hidden="true">L</span>}
        <span className="article-card-copy">
          <strong>{article.title}</strong>
          {article.description && <span className="article-card-description">{article.description}</span>}
          {article.excerpt && <span className="article-card-excerpt">{article.excerpt}</span>}
          {date && <span className="article-card-date">{date}</span>}
        </span>
        <span className="article-card-arrow" aria-hidden="true">↗</span>
      </button>
    )
  }

  const libraryArticles = libraryView === 'saved' ? savedArticles : readingHistory
  const libraryTitle = libraryView === 'saved' ? 'Saved articles' : 'Reading history'

  return (
    <section className="workspace-content articles-workspace" aria-labelledby="articles-title">
      <div className="workspace-heading articles-heading">
        <div>
          <span className="articles-eyebrow">Knowledge library</span>
          <h1 id="articles-title">Articles</h1>
          <p className="workspace-muted">Explore reliable source material, with a little help understanding it.</p>
        </div>
        <div className="article-library-actions">
          <button type="button" className={libraryView === 'saved' ? 'text-button article-tab active' : 'text-button article-tab'} onClick={() => showLibrary('saved')}>Saved</button>
          <button type="button" className={libraryView === 'history' ? 'text-button article-tab active' : 'text-button article-tab'} onClick={() => showLibrary('history')}>History</button>
        </div>
      </div>

      {activeArticle ? (
        <div className="article-reader">
          <button type="button" className="back-link article-back" onClick={() => { setActiveArticle(null); setArticleError(null) }}>← Back to articles</button>
          {articleLoading && <div className="article-reader-skeleton" aria-label="Loading article"><span /><span /><span /><span /></div>}
          {articleError && <p className="article-error" role="alert">{articleError}</p>}
          {!articleLoading && activeArticle && <>
            <header className="article-reader-header">
              <div className="article-reader-meta">
                <span className="article-category">{insights?.category || 'Wikipedia article'}</span>
                <span>{activeArticle.readingMinutes} min read</span>
                <span>{activeArticle.wordCount.toLocaleString()} words</span>
              </div>
              <h2>{activeArticle.title}</h2>
              {activeArticle.description && <p className="article-description">{activeArticle.description}</p>}
              <div className="article-actions">
                <button type="button" className="primary-button" onClick={() => void toggleSaved()} disabled={saveBusy}>
                  {saveBusy ? 'Saving…' : isSaved ? 'Saved · remove' : 'Save article'}
                </button>
                {!session && <button type="button" className="text-button" onClick={onRequireAuth}>Sign in to save</button>}
                {articleNotice && <span className="article-notice" role="status">{articleNotice}</span>}
              </div>
              {activeArticle.thumbnailUrl && <figure className="article-feature-image">
                <img src={activeArticle.thumbnailUrl} alt={`Featured image for ${activeArticle.title}`} />
                <figcaption>
                  Image from Wikimedia. <a href={activeArticle.imageSourceUrl || activeArticle.sourceUrl} target="_blank" rel="noreferrer">View image attribution and license</a>
                </figcaption>
              </figure>}
            </header>

            <div className="article-reading-layout">
              <main className="article-main-column">
                <section className="article-ai-panel" aria-labelledby="article-summary-title">
                  <div className="article-panel-label"><span aria-hidden="true">✦</span> AI reading guide</div>
                  <h3 id="article-summary-title">A useful place to start</h3>
                  {insightsLoading && <div className="article-summary-skeleton" aria-label="Generating source-grounded summary"><span /><span /><span /></div>}
                  {insightsError && <p className="article-inline-error" role="status">{insightsError}{!session && ' Sign in to generate a reading guide.'}</p>}
                  {insights && <>
                    <p className="article-summary">{insights.summary}</p>
                    <div className="article-simple-explanation"><strong>In simpler terms</strong><p>{insights.simpleExplanation}</p></div>
                    {insights.keyTakeaways.length > 0 && <div className="article-takeaways"><strong>Key takeaways</strong><ul>{insights.keyTakeaways.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></div>}
                    <small className="article-ai-disclaimer">AI-generated from the retrieved article. It may simplify details; check the cited source for the full text.</small>
                  </>}
                  {!session && !insightsLoading && <button type="button" className="text-button" onClick={onRequireAuth}>Sign in for an AI reading guide</button>}
                </section>

                <div className="article-source-notice">
                  <strong>Original source text</strong>
                  <span>{activeArticle.contentTruncated ? 'This long article is partially displayed here. ' : ''}The sections below are retrieved from Wikipedia. AI-generated material is labeled separately above.</span>
                </div>
                <div className="article-body">
                  {activeArticle.sections.map((section, index) => (
                    <section className="article-content-section" key={`${index}-${section.heading}`}>
                      <h3>{section.heading}</h3>
                      {section.paragraphs.map((paragraph, paragraphIndex) => <p key={`${paragraphIndex}-${paragraph.slice(0, 24)}`}>{paragraph}</p>)}
                    </section>
                  ))}
                </div>
                <section className="article-license">
                  <strong>Source and license</strong>
                  <p>This article is based on Wikipedia content and has been reformatted for reading. Content is available under the <a href={activeArticle.licenseUrl} target="_blank" rel="noreferrer">{activeArticle.licenseName}</a>; it may have been modified. See the <a href={activeArticle.sourceUrl} target="_blank" rel="noreferrer">original Wikipedia article</a> and <a href={activeArticle.historyUrl} target="_blank" rel="noreferrer">Wikipedia contributors and revision history</a> for attribution. Image licenses may differ; see the image's file page.</p>
                  {activeArticle.lastModified && <small>Source revision timestamp: {new Date(activeArticle.lastModified).toLocaleString()}</small>}
                </section>
              </main>

              <aside className="article-aside">
                <section className="article-ask-panel">
                  <div className="article-panel-label"><span aria-hidden="true">✦</span> Ask about this article</div>
                  <p>Get an explanation grounded in the article text.</p>
                  <div className="article-question-suggestions">
                    {['Explain this simply', 'What are the main points?', 'Explain a difficult concept'].map((suggestion) => (
                      <button key={suggestion} type="button" onClick={() => setQuestion(suggestion)}>{suggestion}</button>
                    ))}
                  </div>
                  <form onSubmit={askQuestion}>
                    <label className="sr-only" htmlFor="article-question">Ask a question about this article</label>
                    <textarea id="article-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={1000} placeholder="Ask a question…" />
                    <button className="primary-button" type="submit" disabled={asking || !question.trim()}>{asking ? 'Thinking…' : 'Ask AI'}</button>
                  </form>
                  {askError && <p className="article-inline-error" role="alert">{askError}</p>}
                  {answer && <div className="article-answer" aria-live="polite"><strong>AI answer</strong><p>{answer}</p><small>Based on the retrieved article · <a href={activeArticle.sourceUrl} target="_blank" rel="noreferrer">View source</a></small></div>}
                  {!session && <button type="button" className="text-button" onClick={onRequireAuth}>Sign in to ask questions</button>}
                </section>

                {activeArticle.related.length > 0 && <section className="article-related">
                  <h3>Related articles</h3>
                  {activeArticle.related.map((related) => <button key={related.key} type="button" onClick={() => void openArticle(related.title)}>
                    <strong>{related.title}</strong>{related.description && <span>{related.description}</span>}
                  </button>)}
                </section>}
                {insights?.relatedTopics?.length ? <section className="article-related-topics"><h3>Explore related topics</h3><div>{insights.relatedTopics.map((topic) => <button key={topic} type="button" onClick={() => { setActiveArticle(null); void runSearch(topic) }}>{topic}</button>)}</div></section> : null}
                <a className="article-source-link" href={activeArticle.sourceUrl} target="_blank" rel="noreferrer">Read on Wikipedia ↗</a>
              </aside>
            </div>
          </>}
        </div>
      ) : <>
        <form className="article-search-form" onSubmit={(event) => { event.preventDefault(); void runSearch(query) }}>
          <label htmlFor="articles-search">What would you like to learn about?</label>
          <div className="article-search-row">
            <span aria-hidden="true">⌕</span>
            <input id="articles-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a topic, person, or idea…" autoComplete="off" />
            <button type="submit" className="primary-button" disabled={searchLoading}>{searchLoading ? 'Searching…' : 'Search articles'}</button>
          </div>
        </form>
        <div className="article-category-explorer" aria-label="Explore categories">
          <span>Explore a topic</span>
          {CATEGORIES.map((category) => <button type="button" key={category} className={categoryFilter === category ? 'active' : ''} onClick={() => { setCategoryFilter(category); void runSearch(category) }}>{category}</button>)}
        </div>

        {libraryView !== 'discover' ? <section className="article-library-view">
          <div className="article-section-heading"><div><h2>{libraryTitle}</h2><p>{libraryView === 'saved' ? 'Articles you have bookmarked.' : 'Pick up where you left off.'}</p></div><button type="button" className="text-button" onClick={() => setLibraryView('discover')}>Discover articles</button></div>
          {libraryLoading && <div className="article-loading-state" role="status">Loading your library…</div>}
          {libraryError && <p className="article-inline-error" role="alert">{libraryError}</p>}
          {!libraryLoading && !libraryArticles.length && <div className="article-empty-state">{libraryView === 'saved' ? 'Your saved articles will appear here.' : 'Articles you open will appear here.'}</div>}
          <div className="article-results-list">{libraryArticles.map((item) => renderArticleCard(libraryItemToSearchItem(item), formatReadDate(item.read_at || item.created_at)))}</div>
        </section> : <>
          {searchLoading && <div className="article-results-list" aria-label="Searching Wikipedia">{[1, 2, 3].map((item) => <div className="article-card-skeleton" key={item}><span /><div><span /><span /><span /></div></div>)}</div>}
          {searchError && !searchLoading && <p className="article-inline-error article-search-status" role="status">{searchError}</p>}
          {!searchLoading && searchResults.length > 0 && <section className="article-search-results">
            <div className="article-section-heading"><div><h2>Search results</h2><p>Results from Wikipedia for “{query}”</p></div><span>{searchResults.length} articles</span></div>
            <div className="article-results-list">{searchResults.map((article) => renderArticleCard(article))}</div>
          </section>}
          {!query && !searchResults.length && <section className="article-welcome">
            <div className="article-welcome-mark" aria-hidden="true">L</div>
            <h2>A more thoughtful way to explore</h2>
            <p>Search Wikipedia, then use Cognita's source-grounded reading guide to make sense of what you find.</p>
            <div className="article-value-points"><span>Trusted sources</span><span>Clearly labeled AI help</span><span>Your library, in one place</span></div>
          </section>}
        </>}
      </>}
    </section>
  )
}
