import '../registerCoreAlias'
import test from 'node:test'
import * as assert from 'assert'
import { GroqService } from '../services/groq.service'
import { reviewArticle, reviewArticleSearchResults } from '../services/article-safety.service'
import { ArticleSearchResult, WikipediaArticle } from '../services/articles.service'

function fakeGroq(run: (request: any) => unknown | Promise<unknown>) {
  const requests: any[] = []
  return {
    requests,
    client: {
      chat: {
        completions: {
          create: async (request: any) => {
            requests.push(request)
            return await run(request)
          }
        }
      }
    }
  }
}

function completion(text: string) {
  return { choices: [{ message: { content: text } }] }
}

test('image review blocks explicit material before vision analysis is called', async () => {
  const groq = fakeGroq(async () => completion('{"decision":"BLOCK"}'))
  const service = new GroqService({ groqApiKey: 'test-key', groqClient: groq.client })
  const result = await service.createVisionCompletion('data:image/png;base64,AAAA', 'Explain this')
  assert.equal(result.success, false)
  assert.equal(result.safetyBlocked, true)
  assert.equal(groq.requests.length, 1)
  assert.equal(groq.requests[0].model, 'qwen/qwen3.8-27b')
  assert.deepEqual(groq.requests[0].response_format, { type: 'json_object' })
  assert.ok(groq.requests[0].messages[1].content.some((part: any) => part.type === 'image_url'))
})

test('image review permits educational images only after an explicit safe verdict', async () => {
  let requests = 0
  const groq = fakeGroq(async () => {
    requests += 1
    return completion(requests === 1 ? '{"decision":"SAFE"}' : 'A labelled diagram.')
  })
  const service = new GroqService({ groqApiKey: 'test-key', groqClient: groq.client })
  const result = await service.createVisionCompletion('data:image/png;base64,AAAA', 'Explain this')
  assert.equal(result.success, true)
  assert.equal(result.text, 'A labelled diagram.')
  assert.equal(requests, 2)
})

test('safety review fails closed when credentials or an unambiguous verdict are unavailable', async () => {
  const noCredentials = new GroqService({ groqApiKey: '', groqClient: null })
  assert.equal(await noCredentials.reviewImageSafety('data:image/png;base64,AAAA'), 'unavailable')
  const uncertain = new GroqService({
    groqApiKey: 'test-key',
    groqClient: fakeGroq(async () => completion('{"decision":"UNCLEAR"}')).client
  })
  assert.equal(await uncertain.reviewTextSafety('neutral educational text'), 'unavailable')
})

test('text reviews use the documented moderation model and fail closed on blocked content', async () => {
  const groq = fakeGroq(async () => completion('{"decision":"BLOCK"}'))
  const service = new GroqService({ groqApiKey: 'test-key', groqClient: groq.client })
  assert.equal(await service.reviewTextSafety('explicit content'), 'block')
  assert.equal(groq.requests[0].model, 'openai/gpt-oss-safeguard-20b')
  assert.deepEqual(groq.requests[0].response_format, { type: 'json_object' })
})

test('article safety reviews full text in bounded chunks and stops at the first blocked section', async () => {
  const article = {
    key: 'Topic',
    title: 'Topic',
    description: '',
    thumbnailUrl: null,
    imageSourceUrl: null,
    sourceUrl: 'https://en.wikipedia.org/wiki/Topic',
    historyUrl: 'https://en.wikipedia.org/w/index.php?title=Topic&action=history',
    language: 'en',
    lastModified: null,
    licenseName: 'CC BY-SA',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    wordCount: 4000,
    readingMinutes: 20,
    contentTruncated: false,
    sections: [{ heading: 'Part one', paragraphs: ['a'.repeat(10000), 'b'.repeat(10000)] }],
    related: []
  } as WikipediaArticle
  const chunks: string[] = []
  const result = await reviewArticle(article, async (chunk) => {
    chunks.push(chunk)
    return chunks.length === 2 ? 'block' : 'allow'
  })
  assert.deepEqual(chunks.map((chunk) => chunk.length), [10000, 10000])
  assert.equal(result, 'block')
})

test('search safety includes every result and blocks when the review service fails', async () => {
  const articles: ArticleSearchResult[] = [{
    key: 'a',
    title: 'Article',
    description: 'Description',
    excerpt: 'Excerpt',
    thumbnailUrl: null,
    sourceUrl: 'https://en.wikipedia.org/wiki/Article'
  }]
  let reviewed = ''
  assert.equal(await reviewArticleSearchResults(articles, async (text) => {
    reviewed = text
    return 'unavailable'
  }), 'unavailable')
  assert.match(reviewed, /Article/)
  assert.match(reviewed, /Excerpt/)
})
