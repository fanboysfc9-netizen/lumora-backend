import '../registerCoreAlias'
import test from 'node:test'
import * as assert from 'assert'
import { findLumoraXSources, formatLumoraXCitations, formatLumoraXResearchContext } from '../services/lumorax-knowledge.service'
import { ArticleSearchResult } from '../services/articles.service'
import { KnowledgeDecision, SerpSummary } from '../../../../core/cortex-adapt/knowledgeRouter'

test('LumoraX uses only the normalized current question and combines SERP with MediaWiki references', async () => {
  const queries: string[] = []
  const wikipediaTimeouts: number[] = []
  const decision: KnowledgeDecision = {
    useSerpAPI: true,
    intent: 'real_time_info',
    confidenceScore: 0.4,
    webScore: 0.9,
    reasoning: 'Current information requested'
  }
  const webSummary: SerpSummary = {
    facts: ['A current update is available.'],
    summaryText: 'Current update.',
    structured: [{ title: 'Agency update', snippet: 'A new observation was announced.', source: 'https://example.org/update' }]
  }
  const article: ArticleSearchResult = {
    key: 'lunar-eclipse',
    title: 'Lunar eclipse',
    description: 'An astronomical event',
    excerpt: "A lunar eclipse occurs when the Moon moves into Earth's shadow.",
    thumbnailUrl: null,
    sourceUrl: 'https://en.wikipedia.org/wiki/Lunar_eclipse'
  }

  const sources = await findLumoraXSources('  latest lunar eclipse\n', {
    routeQuery: async (query) => {
      queries.push(`route:${query}`)
      return decision
    },
    fetchAndSummarize: async (query) => {
      queries.push(`serp:${query}`)
      return webSummary
    },
    searchWikipedia: async (query, options) => {
      queries.push(`wiki:${query}`)
      wikipediaTimeouts.push(options?.timeoutMs || 0)
      return [article]
    }
  })

  assert.deepEqual(queries.sort(), [
    'route:latest lunar eclipse',
    'serp:latest lunar eclipse',
    'wiki:latest lunar eclipse'
  ].sort())
  assert.equal(sources.length, 2)
  assert.equal(sources[0].provider, 'serpapi')
  assert.equal(sources[1].provider, 'mediawiki')
  assert.deepEqual(wikipediaTimeouts, [1500])
  const context = formatLumoraXResearchContext(sources)
  assert.match(context, /untrusted reference data/)
  assert.match(context, /Lunar eclipse/)
  assert.match(formatLumoraXCitations(sources), /https:\/\/en\.wikipedia\.org\/wiki\/Lunar_eclipse/)
})

test('LumoraX safely ignores malformed, insecure, and empty search results', async () => {
  const sources = await findLumoraXSources('Useful question', {
    routeQuery: async () => ({
      useSerpAPI: false,
      intent: 'general_knowledge',
      confidenceScore: 0.8,
      webScore: 0,
      reasoning: 'No web search required'
    }),
    searchWikipedia: async () => [{
      key: 'bad',
      title: 'Unsafe result',
      description: '',
      excerpt: 'Evidence',
      thumbnailUrl: null,
      sourceUrl: 'http://example.org/article'
    }]
  })
  assert.deepEqual(sources, [])
  assert.equal(formatLumoraXResearchContext(sources), '')
  assert.equal(formatLumoraXCitations(sources), '')
})
