export type LumoraModel = 'nira' | 'elara' | 'solara' | 'lumorax'
export type ModelProvider = 'gemini' | 'groq'

export type ModelResolution = {
  identity: LumoraModel
  provider: ModelProvider
  model: string
  fallback: { provider: 'groq'; model: string } | null
}

const MODEL_DEFAULTS: Record<LumoraModel, string> = {
  nira: 'qwen/qwen3.8-27b',
  elara: 'openai/gpt-oss-120b',
  solara: 'gemini-3.6-flash',
  lumorax: 'openai/gpt-oss-120b'
}

const MODEL_ENV_KEYS: Record<LumoraModel, string> = {
  nira: 'LUMORA_NIRA_MODEL',
  elara: 'LUMORA_ELARA_MODEL',
  solara: 'LUMORA_SOLARA_MODEL',
  lumorax: 'LUMORA_LUMORAX_MODEL'
}

export const DEFAULT_FALLBACK_MODEL = 'openai/gpt-oss-20b'

function configuredModel(identity: LumoraModel) {
  return process.env[MODEL_ENV_KEYS[identity]]?.trim() || MODEL_DEFAULTS[identity]
}

function configuredFallbackModel() {
  return process.env.LUMORA_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL
}

export function modelForMode(mode: string): LumoraModel {
  switch (mode) {
    case 'elara':
    case 'coding':
    case 'research':
      return 'elara'
    case 'solara':
    case 'creative':
      return 'solara'
    case 'lumorax':
      return 'lumorax'
    case 'nira':
    case 'standard':
    case 'fast':
    default:
      return 'nira'
  }
}

export function resolveLumoraModel(identity: string = 'nira'): ModelResolution {
  const normalized = identity.trim().toLowerCase()
  if (normalized !== 'nira' && normalized !== 'elara' && normalized !== 'solara' && normalized !== 'lumorax') {
    throw new RangeError(`Unsupported Lumora model: ${identity}`)
  }

  const selectedIdentity = normalized as LumoraModel
  const provider: ModelProvider = selectedIdentity === 'solara' ? 'gemini' : 'groq'
  const fallbackModel = configuredFallbackModel()
  return {
    identity: selectedIdentity,
    provider,
    model: configuredModel(selectedIdentity),
    fallback: provider === 'gemini' || fallbackModel !== configuredModel(selectedIdentity)
      ? { provider: 'groq', model: fallbackModel }
      : null
  }
}
