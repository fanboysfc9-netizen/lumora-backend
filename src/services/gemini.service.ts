import { ChatMessage } from './types';

type GeminiResult = { raw: any; text: string; modelUsed: string };

export async function generateWithGemini(
  messages: ChatMessage[],
  model: string,
  options?: { temperature?: number; maxOutputTokens?: number }
): Promise<GeminiResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const systemMessage = messages.find((message) => message.role === 'system');
  const contents = messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }]
    }));

  if (contents.length === 0) throw new Error('Gemini request requires at least one user message');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          ...(systemMessage ? { systemInstruction: { parts: [{ text: systemMessage.content }] } } : {}),
          contents,
          generationConfig: {
            temperature: options?.temperature ?? 0.7,
            maxOutputTokens: options?.maxOutputTokens ?? 1200
          }
        })
      }
    );

    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = payload?.error?.message || response.statusText || 'Gemini request failed';
      throw new Error(`Gemini API ${response.status}: ${detail}`);
    }

    const text = (payload?.candidates?.[0]?.content?.parts || [])
      .map((part: any) => typeof part.text === 'string' ? part.text : '')
      .join('')
      .trim();

    if (!text) {
      const reason = payload?.promptFeedback?.blockReason || payload?.candidates?.[0]?.finishReason || 'empty response';
      throw new Error(`Gemini returned no text: ${reason}`);
    }

    return { raw: payload, text, modelUsed: model };
  } finally {
    clearTimeout(timeout);
  }
}
