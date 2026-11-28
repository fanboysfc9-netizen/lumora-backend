# Lumora API

Run the backend API for Lumora Cognita.

## AI providers and model routing

- Solara (creative mode): Google Gemini API, `gemini-3.5-flash`.
- Elara (coding and research modes): Groq, `openai/gpt-oss-120b`.
- Nira (standard mode): Groq, `qwen/qwen3.8-27b`. This is the successor to the retired Qwen 3.6 27B model.
- Solara emergency text fallback: Groq, `openai/gpt-oss-20b`.

Gemini failures (including missing credentials, timeout, rate limit, and provider errors) trigger the fixed Groq fallback for Solara. The response includes `assistant`, `provider`, `model`, and `fallbackUsed` metadata. API keys are read only by the backend.

## Environment variables

- `GEMINI_API_KEY` — Google Gemini API key (required for Solara's primary route).
- `GROQ_API_KEY` — Groq API key (required for Elara, Nira, and Solara fallback).
- `LUMORA_SOLARA_MODEL` — defaults to `gemini-3.5-flash`.
- `LUMORA_ELARA_MODEL` — defaults to `openai/gpt-oss-120b`.
- `LUMORA_NIRA_MODEL` — defaults to `qwen/qwen3.8-27b`.
- `LUMORA_FALLBACK_MODEL` — defaults to `openai/gpt-oss-20b`.
- `FIREBASE_PROJECT_ID` — Firebase project id (optional if using default credentials).
- `FIREBASE_CLIENT_EMAIL` — Firebase service account client email (optional).
- `FIREBASE_PRIVATE_KEY` — Firebase service account private key (optional; newlines must be escaped as `\\n`).
- `PORT` — port to run the API (default 4000).

## Development

```bash
npm install
npm run dev
```

## API endpoints

- `POST /api/chat` — body: `{ userId, message, conversationId?, mode? }`.
- `GET /api/chat/history?userId=...&conversationId=...` — fetch conversation history.
