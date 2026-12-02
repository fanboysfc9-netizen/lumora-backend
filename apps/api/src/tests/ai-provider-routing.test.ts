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

test('Franky uses Gemini with the Lumora system instruction and reports safe model metadata', async () => {
  const gemini = fakeGemini(async () => ({ text: 'Gemini response.' }))
  const groq = fakeGroq(async () => completion('Groq fallback should not run.'))
  const service = new GroqService({
    geminiApiKey: 'test-gemini-secret',
    geminiClient: gemini.client,
    groqApiKey: 'test-groq-secret',
    groqClient: groq.client
  })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })

  assert.equal(result.success, true)
  assert.equal(result.text, 'Gemini response.')
  assert.equal(result.identity, 'solara')
  assert.equal(result.providerUsed, 'gemini')
  assert.equal(result.modelUsed, 'gemini-3.6-flash')
  assert.equal(result.fallbackUsed, false)
  assert.ok(gemini.requests[0].config.systemInstruction.includes(systemMessage))
  assert.match(gemini.requests[0].config.systemInstruction, /You are Franky/)
  assert.match(gemini.requests[0].config.systemInstruction, /powered by Google Gemini/)
  assert.deepEqual(gemini.requests[0].contents.map((message: any) => message.role), ['user', 'model', 'user'])
  assert.equal(groq.requests.length, 0)
  assert.equal(JSON.stringify(result).includes('test-gemini-secret'), false)
})

test('Franky falls back once on a Gemini timeout and preserves conversation context', async () => {
  const gemini = fakeGemini(async () => {
    throw Object.assign(new Error('request timeout'), { code: 'ETIMEDOUT' })
  })
  const groq = fakeGroq(async () => completion('Fallback response.'))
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
  assert.equal(groq.requests.length, 1)
  assert.ok(groq.requests[0].messages[0].content.includes(systemMessage))
  assert.match(groq.requests[0].messages[0].content, /You are Franky/)
  assert.match(groq.requests[0].messages[0].content, /powered by Groq/)
  assert.deepEqual(groq.requests[0].messages.slice(1), contextMessages.slice(1))
})

test('Franky falls back once on a Gemini rate limit', async () => {
  const gemini = fakeGemini(async () => {
    throw Object.assign(new Error('rate limited'), { status: 429 })
  })
  const groq = fakeGroq(async () => completion('Fallback response.'))
  const service = new GroqService({
    geminiApiKey: 'gemini-secret',
    geminiClient: gemini.client,
    groqApiKey: 'groq-secret',
    groqClient: groq.client
  })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
  assert.equal(result.success, true)
  assert.equal(groq.requests.length, 1)
  assert.equal(result.fallbackUsed, true)
})

test('Franky uses Groq when the Gemini key is missing', async () => {
  const groq = fakeGroq(async () => completion('Fallback without Gemini credentials.'))
  const service = new GroqService({ groqApiKey: 'groq-secret', groqClient: groq.client })

  const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
  assert.equal(result.success, true)
  assert.equal(result.providerUsed, 'groq')
  assert.equal(result.fallbackUsed, true)
  assert.equal(groq.requests.length, 1)
})

test('both providers failing returns a safe failure without retrying either provider', async () => {
  const gemini = fakeGemini(async () => {
    throw Object.assign(new Error('upstream unavailable'), { status: 503 })
  })
  const groq = fakeGroq(async () => {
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
  assert.equal(gemini.requests.length, 1)
  assert.equal(groq.requests.length, 1)
  assert.equal(JSON.stringify(result).includes('secret'), false)
})

test('Gemini safety refusals and invalid requests do not invoke fallback', async (t) => {
  await t.test('safety refusal', async () => {
    const gemini = fakeGemini(async () => ({ candidates: [{ finishReason: 'SAFETY' }] }))
    const groq = fakeGroq(async () => completion('Must not run.'))
    const service = new GroqService({
      geminiApiKey: 'gemini-secret',
      geminiClient: gemini.client,
      groqApiKey: 'groq-secret',
      groqClient: groq.client
    })

    const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
    assert.equal(result.success, false)
    assert.equal((result as any).diagnostic.classification, 'safety_refusal')
    assert.equal(groq.requests.length, 0)
  })

  await t.test('invalid request', async () => {
    const gemini = fakeGemini(async () => {
      throw Object.assign(new Error('invalid argument'), { status: 400 })
    })
    const groq = fakeGroq(async () => completion('Must not run.'))
    const service = new GroqService({
      geminiApiKey: 'gemini-secret',
      geminiClient: gemini.client,
      groqApiKey: 'groq-secret',
      groqClient: groq.client
    })

    const result = await service.createChatCompletion(contextMessages, { mode: 'creative' })
    assert.equal(result.success, false)
    assert.equal(groq.requests.length, 0)
  })
})

test('Elara and Nira call their configured Groq models', async (t) => {
  await t.test('Elara', async () => {
    const groq = fakeGroq(async () => completion('Elara response.'))
    const service = new GroqService({ groqApiKey: 'groq-secret', groqClient: groq.client })
    const result = await service.createChatCompletion(contextMessages, { mode: 'research' })
    assert.equal(result.identity, 'elara')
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
  const gemini = fakeGemini(async () => ({ text: 'Safe response.' }))
  const service = new GroqService({
    geminiApiKey: 'gemini-secret',
    geminiClient: gemini.client,
    recordRequest: (event) => events.push(event)
  })

  await service.createChatCompletion(contextMessages, { mode: 'creative' })
  assert.equal(events.length, 1)
  assert.equal(events[0].provider, 'gemini')
  assert.equal(events[0].outcome, 'success')
  assert.equal(JSON.stringify(events).includes('reasoning engine'), false)
  assert.equal(JSON.stringify(events).includes('secret'), false)
})
