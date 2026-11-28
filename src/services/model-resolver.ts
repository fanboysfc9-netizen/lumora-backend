export type CognitaMode = 'standard' | 'coding' | 'creative' | 'research';
export type AssistantName = 'Nira' | 'Elara' | 'Solara';
export type ProviderName = 'groq' | 'google';

export interface ModelRoute {
  assistant: AssistantName;
  provider: ProviderName;
  model: string;
}

export const FALLBACK_MODEL = process.env.LUMORA_FALLBACK_MODEL || 'openai/gpt-oss-20b';

export function resolveModelRoute(mode: CognitaMode, modelOverride?: string): ModelRoute {
  if (mode === 'creative') {
    return {
      assistant: 'Solara',
      provider: 'google',
      model: modelOverride || process.env.LUMORA_SOLARA_MODEL || 'gemini-3.5-flash'
    };
  }

  if (mode === 'coding' || mode === 'research') {
    return {
      assistant: 'Elara',
      provider: 'groq',
      model: modelOverride || process.env.LUMORA_ELARA_MODEL || 'openai/gpt-oss-120b'
    };
  }

  return {
    assistant: 'Nira',
    provider: 'groq',
    // Groq's current supported Qwen 27B production model.
    model: modelOverride || process.env.LUMORA_NIRA_MODEL || 'qwen/qwen3.8-27b'
  };
}
