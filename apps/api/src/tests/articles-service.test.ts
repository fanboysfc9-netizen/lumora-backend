import assert from 'assert'
import {
  clearWikipediaCache,
  getWikipediaArticle,
  normalizeArticleQuery,
  searchWikipedia
} from '../services/articles.service'

function response(payload: unknown, contentType = 'application/json') {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': contentType }),
    json: async () => payload,
    text: async () => String(payload)
  } as Response
}

export async function run() {
  clearWikipediaCache()
  assert.strictEqual(normalizeArticleQuery('  Newton\u0000 Laws  '), 'Newton Laws')

  const searchCalls: string[] = []
  const searchFetch = async (input: string) => {
    searchCalls.push(input)
    return response({ pages: [
      { key: 'Newton%27s_laws', title: "Newton's laws", description: 'Motion', excerpt: '<b>Motion</b> principles', thumbnail: { url: '//thumb.wikimedia.org/example.jpg' } },
      { key: 'unsafe', title: 'Unsafe', description: 'Bad image', thumbnail: { url: 'https://example.com/image.jpg' } }
    ] })
  }
  const results = await searchWikipedia('Newton laws', { fetchImpl: searchFetch })
  assert.strictEqual(results.length, 2)
  assert.strictEqual(results[0].excerpt, 'Motion principles')
  assert.strictEqual(results[0].thumbnailUrl, null, 'Article cards must not expose unreviewed images')
  assert.strictEqual(results[1].thumbnailUrl, null)
  assert.ok(searchCalls[0].includes('/search/page?q=Newton+laws'))
  await searchWikipedia('Newton laws', { fetchImpl: searchFetch })
  assert.strictEqual(searchCalls.length, 1, 'Search results should use the in-memory cache')

  clearWikipediaCache()
  const articleCalls: string[] = []
  const articleFetch = async (input: string) => {
    articleCalls.push(input)
    if (input.includes('/bare')) {
      return response({ title: 'Newtonian mechanics', key: 'Newtonian_mechanics', description: 'Classical mechanics', latest: { timestamp: '2026-01-01T00:00:00Z' }, license: { title: 'Creative Commons Attribution-ShareAlike 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' } })
    }
    if (input.endsWith('/html')) {
      return response('<h2>Overview</h2><p>Newtonian mechanics studies the motion of bodies under forces.</p><script>do not expose</script>', 'text/html')
    }
    return response({ pages: [
      { key: 'Newtonian_mechanics', title: 'Newtonian mechanics', description: 'Classical mechanics', excerpt: 'Motion of bodies.', thumbnail: { url: '//thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Mechanics.jpg/60px-Mechanics.jpg' } },
      { key: 'Force', title: 'Force', description: 'An interaction', excerpt: 'A push or pull.' }
    ] })
  }
  const article = await getWikipediaArticle('Newtonian mechanics', { fetchImpl: articleFetch })
  assert.strictEqual(article.title, 'Newtonian mechanics')
  assert.strictEqual(article.sections[0].heading, 'Overview')
  assert.ok(article.sections[0].paragraphs[0].includes('motion of bodies'))
  assert.ok(!JSON.stringify(article).includes('do not expose'))
  assert.strictEqual(article.related[0].title, 'Force')
  assert.strictEqual(article.licenseName, 'Creative Commons Attribution-ShareAlike 4.0')
  assert.strictEqual(article.thumbnailUrl, null, 'Article reader must not expose unreviewed images')
  assert.strictEqual(article.imageSourceUrl, null)
  assert.strictEqual(article.licenseUrl, 'https://creativecommons.org/licenses/by-sa/4.0/')
  assert.ok(article.historyUrl.endsWith('&action=history'))
  assert.ok(article.wordCount > 0)
  assert.ok(article.readingMinutes >= 1)
  assert.strictEqual(articleCalls.length, 3)
  await getWikipediaArticle('Newtonian mechanics', { fetchImpl: articleFetch })
  assert.strictEqual(articleCalls.length, 3, 'Retrieved article data should use the in-memory cache')

  console.log('[PASS] Wikipedia article search, retrieval, sanitization, and caching')
}

if (require.main === module) run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
