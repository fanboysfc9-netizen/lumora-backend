# Lumora API

Run the backend API for Lumora Cognita.

Environment variables (.env):

- `GROQ_API_KEY` — server-side Groq key for Nira, Elara, LumoraX, Franky, and content-safety checks
- `GEMINI_API_KEY` — optional server-side Google Gemini key for compatible integrations
- `LUMORA_ELARA_MODEL` — Groq model ID (default: `openai/gpt-oss-120b`)
- Franky uses the same `LUMORA_ELARA_MODEL` as Elara while preserving Franky's separate tutor identity
- `LUMORA_NIRA_MODEL` — Groq model ID (default: `qwen/qwen3.8-27b`)
- `LUMORA_LUMORAX_MODEL` — Groq model ID (default: `openai/gpt-oss-120b`)
- `LUMORA_FALLBACK_MODEL` — Groq fallback model ID (default: `openai/gpt-oss-20b`)
- `LUMORA_SAFETY_MODEL` — Groq text moderation model (default: `openai/gpt-oss-safeguard-20b`)
- `LUMORA_VISION_SAFETY_MODEL` — Groq vision model for uploaded-image moderation (default: `qwen/qwen3.8-27b`)
- `LUMORA_VISION_MODEL` — Groq vision model for uploaded-image analysis (default: `qwen/qwen3.8-27b`)
- `FIREBASE_PROJECT_ID` — Firebase project id (optional if using default credentials)
- `FIREBASE_CLIENT_EMAIL` — Firebase service account client email (optional)
- `FIREBASE_PRIVATE_KEY` — Firebase service account private key (optional; newlines must be escaped as `\\n`)
- `FRONTEND_URL` — production frontend origin for CORS, such as a Vercel deployment origin
- `ALLOWED_ORIGINS` — optional comma-separated list of additional trusted origins for CORS; the production Firebase Hosting domains are allowed by default
- `SUPABASE_URL` — server-side Supabase project URL
- `SUPABASE_ANON_KEY` — server-side Supabase anon/publishable key used with the verified bearer token
- `SERP_API_KEY` — optional SerpAPI key used for LumoraX current-information lookups and Article-section search (`SERPAPI_KEY` is also accepted); LumoraX also searches Wikipedia through Wikimedia's REST API
- `PORT` — port to run the API (default 4000)

Dev commands:

```
cd apps/api
npm install
npm run dev
```

API endpoints:

- `POST /api/chat` — authenticated body: `{ message, conversationId? }` — sends message to Cognita
- `POST /api/chat/alternative` — creates an on-demand simpler or more detailed version without saving a duplicate conversation turn
- `GET /api/chat/feedback` and `POST /api/chat/feedback` — authenticated, per-user learned answer preferences. Explicit choices train a small bounded neural preference model in `learning_profiles.neuro_state`; the model only influences recommendations after enough confident feedback. Answer text is never included in the training state.
- `POST /api/chat/transcribe` — multipart `audio`; transcribes microphone recordings with Groq Whisper without storing the audio
- `POST /api/chat/multimodal` — multipart `attachment` plus optional `message`; supports images, PDF, TXT, and DOCX
- `GET /api/chat/history?conversationId=...` — authenticated conversation history
- `GET /api/articles/search?q=...` — search Wikipedia through Wikimedia's REST API
- `GET /api/articles/article/:title` — retrieve reviewed article text, metadata, and related articles
- `POST /api/articles/article/:title/insights` — authenticated, source-grounded AI reading guide
- `POST /api/articles/article/:title/ask` — authenticated article-context Q&A
- `GET /api/articles/saved`, `PUT /api/articles/saved`, and `DELETE /api/articles/saved/:key` — authenticated bookmarks
- `GET|POST /api/articles/history` — authenticated reading history
- `GET /api/account` — authenticated account, subscription, entitlement, and usage state
- `GET /api/account/subscription` — authenticated subscription state
- `GET /api/account/entitlements` — authenticated effective entitlements
- `GET /api/account/usage` — authenticated current-period usage
- `POST /api/wikipedia/search` — body: `{ query }` — finds English Wikipedia pages through SerpAPI, falling back to Wikipedia's search API, and returns readable article text

Account and entitlement authority is stored in Supabase. The TypeScript API uses the verified Supabase bearer context; Firebase/in-memory persistence remains temporary for chat data only.

Spoken replies use browser speech synthesis. Voice input records audio in the browser and sends it to the server-side Groq Whisper transcription endpoint using `GROQ_API_KEY`; recordings are processed in memory and are not persisted. Read-aloud is user-controlled, and can be enabled for automatic voice replies in the chat composer. Answer comparisons are generated only when requested, avoiding extra model work on every response. Signed-in answer preferences update explanation depth and train a compact, user-isolated neural preference model through the learner's Supabase row-level-security policy; answer text and conversation content are not stored in the model.

For response latency, model calls use bounded timeouts and do not retry automatically. Routine answers skip optional web enrichment; explicit current-information lookups use a short bounded wait. Normal chat output is capped below research/coding output to reduce generation time.

Article search and retrieval use the public English Wikipedia REST API. Text is safety-reviewed before it reaches the browser, and unreviewed article imagery is not exposed. The review fails closed if the configured classifier is unavailable. Article text is converted to plain text and is never rendered as retrieved HTML. AI summaries and article Q&A use the existing Groq integration and require an authenticated Supabase session. Saved articles and reading history require the `20261127000000_create_article_library.sql` migration to be applied.

## Cognita model routing

The API resolves assistant identity, provider, and model centrally. Franky and Elara share the configured Groq model but retain separate tutor identities. LumoraX uses GPT-OSS-120B through Groq by default, retrieves bounded, cited excerpts from MediaWiki and (when configured and relevant) SerpAPI, and adapts explanations using the signed-in learner's own feedback and learning context. This is per-user personalization and retrieval-augmented generation, not fine-tuning or changing shared model weights; answer text and conversation history are not sent to search providers. NALE `5.6-pro` uses confidence-gated feedback and learning signals rather than treating sparse activity as mastery. Provider logs record only provider/model, outcome, latency, fallback use, and error category; prompts and credentials are not logged or returned to the browser.

Set `GROQ_API_KEY` as a Render secret and keep all `LUMORA_*_MODEL` values server-side. The optional activity cookie in the web client is first-party, opt-in, and stores only coarse counters; it excludes message contents, topics, and account details. Confirm configured Groq model IDs are enabled for the provider account before deployment.
