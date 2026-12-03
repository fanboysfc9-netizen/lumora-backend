import test from 'node:test'
import * as assert from 'assert'
import { modelForMode, resolveLumoraModel } from '../services/model-resolver'

function withEnvironment(values: Record<string, string | undefined>, run: () => void) {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]))
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    run()
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('default assistant model assignments use their configured providers', () => {
  withEnvironment({
    LUMORA_SOLARA_MODEL: undefined,
    LUMORA_ELARA_MODEL: undefined,
    LUMORA_NIRA_MODEL: undefined,
    LUMORA_LUMORAX_MODEL: undefined,
    LUMORA_FALLBACK_MODEL: undefined
  }, () => {
    assert.deepEqual(resolveLumoraModel('solara'), {
      identity: 'solara',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      fallback: { provider: 'groq', model: 'openai/gpt-oss-20b' }
    })
    assert.equal(resolveLumoraModel('elara').model, 'openai/gpt-oss-120b')
    assert.equal(resolveLumoraModel('elara').provider, 'groq')
    assert.equal(resolveLumoraModel('nira').model, 'qwen/qwen3.8-27b')
    assert.equal(resolveLumoraModel('nira').provider, 'groq')
    assert.equal(resolveLumoraModel('lumorax').model, 'openai/gpt-oss-120b')
    assert.equal(resolveLumoraModel('lumorax').provider, 'groq')
  })
})

test('mode selection maps legacy modes and identities through the resolver', () => {
  assert.equal(modelForMode('standard'), 'nira')
  assert.equal(modelForMode('research'), 'elara')
  assert.equal(modelForMode('coding'), 'elara')
  assert.equal(modelForMode('creative'), 'solara')
  assert.equal(modelForMode('nira'), 'nira')
  assert.equal(modelForMode('elara'), 'elara')
  assert.equal(modelForMode('solara'), 'solara')
  assert.equal(modelForMode('lumorax'), 'lumorax')
})

test('model IDs remain configurable without silently substituting invalid values', () => {
  withEnvironment({
    LUMORA_SOLARA_MODEL: 'ignored-legacy-franky-model',
    LUMORA_ELARA_MODEL: 'custom-groq-model',
    LUMORA_NIRA_MODEL: 'another-groq-model',
    LUMORA_LUMORAX_MODEL: 'custom-lumorax-model',
    LUMORA_FALLBACK_MODEL: 'configured-fallback'
  }, () => {
    assert.equal(resolveLumoraModel('solara').model, 'custom-groq-model')
    assert.equal(resolveLumoraModel('solara').fallback?.model, 'configured-fallback')
    assert.equal(resolveLumoraModel('elara').model, 'custom-groq-model')
    assert.equal(resolveLumoraModel('nira').model, 'another-groq-model')
    assert.equal(resolveLumoraModel('lumorax').model, 'custom-lumorax-model')
  })
})

test('unknown assistant identifiers are rejected', () => {
  assert.throws(() => resolveLumoraModel('unknown'), /Unsupported Lumora model/)
})
