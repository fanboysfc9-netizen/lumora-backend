import '../registerCoreAlias'
import test from 'node:test'
import * as assert from 'assert'
import { GroqService } from '../services/groq.service'

const systemMessage = 'You are the core reasoning engine of Lumora. Preserve the assistant personality.'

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

function fakeGemini(run: (request: any) => any | Promise<any>) {
  const requests: any[] = []
  return {
    requests,
    client: {
      models: {
        generateContent: async (request: any) => {
          requests.push(request)
          return await run(request)
        }
      }
    }
  }
}

function completion(text: string) {
  return { choices: [{ message: { content: text } }] }
}

const contextMessages = [
  { role: 'system' as const, content: systemMessage },
  { role: 'user' as const, content: 'Remember this first question.' },
  { role: 'assistant' as const, content: 'I will retain that context.' },
  { role: 'user' as const, content: 'Continue from our conversation.' }
]

test('Franky shares Elara GPT-OSS-120B through Groq and preserves Franky identity', async () => {
  const gemini = fakeGemini(async () => ({ text: 'Gemini must not run.' }))
  const groq = fakeGroq(async () => completion('Franky response.'))
  const service = new GroqService({
    geminiApiKey: 'test-gemini-secret',
    geminiClient: gemini.client,
    groqApiKey: 'test-groq-secret',
    groqClient: groq.client
  })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })

  assert.equal(result.success, true)
  assert.equal(result.text, 'Franky response.')
  assert.equal(result.identity, 'solara')
  assert.equal(result.providerUsed, 'groq')
  assert.equal(result.modelUsed, 'openai/gpt-oss-120b')
  assert.equal(result.fallbackUsed, false)
  assert.ok(groq.requests[0].messages[0].content.includes(systemMessage))
  assert.match(groq.requests[0].messages[0].content, /You are Franky/)
  assert.match(groq.requests[0].messages[0].content, /powered by Groq/)
  assert.deepEqual(groq.requests[0].messages.slice(1), contextMessages.slice(1))
  assert.equal(gemini.requests.length, 0)
  assert.equal(JSON.stringify(result).includes('test-gemini-secret'), false)
})

test('Franky falls back once on a Groq timeout and preserves conversation context', async () => {
  let attempts = 0
  const gemini = fakeGemini(async () => ({ text: 'Gemini must not run.' }))
  const groq = fakeGroq(async () => {
    attempts += 1
    if (attempts === 1) throw Object.assign(new Error('request timeout'), { code: 'ETIMEDOUT' })
    return completion('Fallback response.')
  })
  const service = new GroqService({
    geminiApiKey: 'gemini-secret',
    geminiClient: gemini.client,
    groqApiKey: 'groq-secret',
    groqClient: groq.client
  })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })

  assert.equal(result.success, true)
  assert.equal(result.providerUsed, 'groq')
  assert.equal(result.modelUsed, 'openai/gpt-oss-20b')
  assert.equal(result.fallbackUsed, true)
  assert.equal(groq.requests.length, 2)
  assert.equal(groq.requests[0].model, 'openai/gpt-oss-120b')
  assert.equal(groq.requests[1].model, 'openai/gpt-oss-20b')
  assert.ok(groq.requests[0].messages[0].content.includes(systemMessage))
  assert.match(groq.requests[0].messages[0].content, /You are Franky/)
  assert.match(groq.requests[0].messages[0].content, /powered by Groq/)
  assert.deepEqual(groq.requests[0].messages.slice(1), contextMessages.slice(1))
})

test('Franky falls back once on a Groq rate limit', async () => {
  let attempts = 0
  const gemini = fakeGemini(async () => ({ text: 'Gemini must not run.' }))
  const groq = fakeGroq(async () => {
    attempts += 1
    if (attempts === 1) throw Object.assign(new Error('rate limited'), { status: 429 })
    return completion('Fallback response.')
  })
  const service = new GroqService({
    geminiApiKey: 'gemini-secret',
    geminiClient: gemini.client,
    groqApiKey: 'groq-secret',
    groqClient: groq.client
  })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
  assert.equal(result.success, true)
  assert.equal(groq.requests.length, 2)
  assert.equal(groq.requests[1].model, 'openai/gpt-oss-20b')
  assert.equal(result.fallbackUsed, true)
})

test('Franky uses the shared Groq model without Gemini credentials', async () => {
  const gemini = fakeGemini(async () => ({ text: 'Gemini must not run.' }))
  const groq = fakeGroq(async () => completion('Franky response.'))
  const service = new GroqService({ geminiApiKey: 'gemini-secret', geminiClient: gemini.client, groqApiKey: 'groq-secret', groqClient: groq.client })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
  assert.equal(result.success, true)
  assert.equal(result.providerUsed, 'groq')
  assert.equal(result.modelUsed, 'openai/gpt-oss-120b')
  assert.equal(result.fallbackUsed, false)
  assert.equal(groq.requests.length, 1)
  assert.equal(gemini.requests.length, 0)
})

test('Franky provider failure returns safe failure after the single Groq fallback', async () => {
  const gemini = fakeGemini(async () => ({ text: 'Gemini must not run.' }))
  let attempts = 0
  const groq = fakeGroq(async () => {
    attempts += 1
    throw Object.assign(new Error('upstream unavailable'), { status: 503 })
  })
  const service = new GroqService({
    geminiApiKey: 'gemini-secret',
    geminiClient: gemini.client,
    groqApiKey: 'groq-secret',
    groqClient: groq.client
  })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
  assert.equal(result.success, false)
  assert.equal(gemini.requests.length, 0)
  assert.equal(groq.requests.length, 2)
  assert.equal(JSON.stringify(result).includes('secret'), false)
})

test('Franky, Elara, LumoraX and Nira use configured Groq models', async (t) => {
  await t.test('Elara', async () => {
    const groq = fakeGroq(async () => completion('Elara response.'))
    const service = new GroqService({ groqApiKey: 'groq-secret', groqClient: groq.client })
    const result = await service.createChatCompletion(contextMessages, { mode: 'research' })
    assert.equal(result.identity, 'elara')
    assert.equal(result.modelUsed, 'openai/gpt-oss-120b')
    assert.equal(groq.requests.length, 1)
  })

  await t.test('Franky shares Elara model configuration', async () => {
    const groq = fakeGroq(async () => completion('Franky response.'))
    const service = new GroqService({ groqApiKey: 'groq-secret', groqClient: groq.client })
    const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
    assert.equal(result.identity, 'solara')
    assert.equal(result.modelUsed, 'openai/gpt-oss-120b')
    assert.equal(groq.requests.length, 1)
  })

  test('LumoraX uses GPT-OSS-120B through Groq and identifies its adaptive role accurately', async () => {
    const groq = fakeGroq(async () => completion('LumoraX response.'))
    const service = new GroqService({ groqApiKey: 'groq-secret', groqClient: groq.client })
    const result = await service.createChatCompletion(contextMessages, { mode: 'research', lumoraModel: 'lumorax' })

    assert.equal(result.success, true)
    assert.equal(result.identity, 'lumorax')
    assert.equal(result.providerUsed, 'groq')
    assert.equal(result.modelUsed, 'openai/gpt-oss-120b')
    assert.match(groq.requests[0].messages[0].content, /You are LumoraX/)
    assert.match(groq.requests[0].messages[0].content, /do not claim feedback fine-tunes or changes the base model weights/)
  })

  await t.test('Nira', async () => {
    const groq = fakeGroq(async () => completion('Nira response.'))
    const service = new GroqService({ groqApiKey: 'groq-secret', groqClient: groq.client })
    const result = await service.createChatCompletion(contextMessages, { mode: 'standard' })
    assert.equal(result.identity, 'nira')
    assert.equal(result.modelUsed, 'qwen/qwen3.8-27b')
    assert.equal(groq.requests.length, 1)
  })
})

test('provider events contain operational metadata but no prompts or keys', async () => {
  const events: any[] = []
  const groq = fakeGroq(async () => completion('Safe response.'))
  const service = new GroqService({
    groqApiKey: 'groq-secret',
    groqClient: groq.client,
    recordRequest: (event) => events.push(event)
  })

  await service.createChatCompletion(contextMessages, { mode: 'creative' })
  assert.equal(events.length, 1)
  assert.equal(events[0].provider, 'groq')
  assert.equal(events[0].outcome, 'success')
  assert.equal(JSON.stringify(events).includes('reasoning engine'), false)
  assert.equal(JSON.stringify(events).includes('secret'), false)
})
