# Lumora API

Run the backend API for Lumora Cognita.

Environment variables (.env):

- `GROQ_API_KEY` — Groq API key used by the existing AI provider integration
- `GEMINI_API_KEY` — Google Gemini key (used only by legacy/other integrations, not this Articles feature)
- `FIREBASE_PROJECT_ID` — Firebase project id (optional if using default credentials)
- `FIREBASE_CLIENT_EMAIL` — Firebase service account client email (optional)
- `FIREBASE_PRIVATE_KEY` — Firebase service account private key (optional; newlines must be escaped as `\\n`)
- `FRONTEND_URL` — production frontend origin for CORS, such as a Vercel deployment origin
- `ALLOWED_ORIGINS` — optional comma-separated list of additional trusted origins for CORS
- `SUPABASE_URL` — server-side Supabase project URL
- `SUPABASE_ANON_KEY` — server-side Supabase anon/publishable key used with the verified bearer token
- `SERP_API_KEY` — optional SerpAPI key used first by the Article section to find Wikipedia pages (`SERPAPI_KEY` is also accepted); the Wikipedia API is used if SerpAPI is unavailable or has no usable Wikipedia links
- `PORT` — port to run the API (default 4000)

Dev commands:

```
cd apps/api
npm install
npm run dev
```

API endpoints:

- `POST /api/chat` — authenticated body: `{ message, conversationId? }` — sends message to Cognita
- `POST /api/chat/multimodal` — multipart `attachment` plus optional `message`; supports images, PDF, TXT, and DOCX
- `GET /api/chat/history?conversationId=...` — authenticated conversation history
- `GET /api/articles/search?q=...` — search Wikipedia through Wikimedia's REST API
- `GET /api/articles/article/:title` — retrieve article text, metadata, thumbnails, and related articles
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

Article search and retrieval use the public English Wikipedia REST API. Article text is converted to plain text before it reaches the browser; it is never rendered as retrieved HTML. AI summaries and article Q&A use the existing Groq integration and require an authenticated Supabase session. Saved articles and reading history require the `20261127000000_create_article_library.sql` migration to be applied. Wikipedia content is attributed and marked as reformatted/AI-transformed in the reader; image-specific license information links to its Wikimedia Commons file page.
