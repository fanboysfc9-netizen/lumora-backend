import { ModelProvider } from './model-resolver'

export type ProviderErrorCategory =
  | 'missing_credentials'
  | 'auth'
  | 'invalid_request'
  | 'rate_limit'
  | 'timeout'
  | 'provider_unavailable'
  | 'network'
  | 'empty_response'
  | 'safety_refusal'
  | 'unknown'

export type ProviderRequestEvent = {
  provider: ModelProvider
  model: string
  outcome: 'success' | 'failure'
  latencyMs: number
  fallback: boolean
  errorCategory?: ProviderErrorCategory
}

type ProviderStats = {
  requests: number
  successes: number
  failures: number
  fallbackRequests: number
  totalLatencyMs: number
  availability: 'unknown' | 'available' | 'unavailable'
  lastOutcome?: 'success' | 'failure'
  lastModel?: string
  lastErrorCategory?: ProviderErrorCategory
}

const stats: Record<ModelProvider, ProviderStats> = {
  gemini: { requests: 0, successes: 0, failures: 0, fallbackRequests: 0, totalLatencyMs: 0, availability: 'unknown' },
  groq: { requests: 0, successes: 0, failures: 0, fallbackRequests: 0, totalLatencyMs: 0, availability: 'unknown' }
}

export function recordProviderRequest(event: ProviderRequestEvent) {
  const providerStats = stats[event.provider]
  providerStats.requests += 1
  providerStats.totalLatencyMs += event.latencyMs
  providerStats.lastOutcome = event.outcome
  providerStats.availability = event.outcome === 'success' ? 'available' : 'unavailable'
  providerStats.lastModel = event.model
  if (event.outcome === 'success') providerStats.successes += 1
  else {
    providerStats.failures += 1
    providerStats.lastErrorCategory = event.errorCategory
  }
  if (event.fallback) providerStats.fallbackRequests += 1

  console.info('[ai.provider]', {
    provider: event.provider,
    model: event.model,
    outcome: event.outcome,
    latencyMs: event.latencyMs,
    fallback: event.fallback,
    ...(event.errorCategory ? { errorCategory: event.errorCategory } : {})
  })
}

export function getProviderMonitoringSnapshot() {
  return Object.fromEntries(
    Object.entries(stats).map(([provider, providerStats]) => [
      provider,
      {
        ...providerStats,
        averageLatencyMs: providerStats.requests
          ? Math.round(providerStats.totalLatencyMs / providerStats.requests)
          : 0
      }
    ])
  ) as Record<ModelProvider, ProviderStats & { averageLatencyMs: number }>
}
