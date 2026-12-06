# AND AI — deployment notes

## What runs

| Piece | Tech | Local URL |
| --- | --- | --- |
| `web` | React 18 + TypeScript + Vite + Tailwind | http://localhost:3000 |
| `api` | Node 22 + Express, PostgreSQL, JWT sessions | http://localhost:8000 |
| `math` | Python 3.12 + FastAPI + SymPy | http://localhost:8100 |
| `db` | PostgreSQL 16 | internal |

The Vite dev server proxies `/api` to the API, so the browser talks to one
origin and the httpOnly session cookie works without CORS complications.

## Environment variables

Copy `server/.env.example`. Required in production:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Signs session cookies — long random value |
| `APP_URL` | Public origin used in email links and OAuth redirects |
| `WEB_ORIGINS` | Comma-separated allowed origins |
| `LLM_API_KEY` | OpenAI-compatible key for chat and lesson solving |
| `LLM_BASE_URL` / `LLM_MODEL` | Provider endpoint and model |
| `MATH_ENGINE_URL` | SymPy service base URL |

Optional: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`,
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`,
`COOKIE_SECURE=1` (set behind HTTPS).

## AI provider

Any OpenAI-compatible chat-completions endpoint works:

- OpenAI: `LLM_BASE_URL=https://api.openai.com/v1`, `LLM_MODEL=gpt-4o-mini`
- Groq: `https://api.groq.com/openai/v1`, `llama-3.3-70b-versatile`
- Ollama on your own host: `http://host:11434/v1`, `llama3.1`

Without a key, chat and lesson solving return an explicit
`llm_not_configured` error. Uploads, OCR, document generation, folder
management and the mathematics engine do not depend on it.

## Google sign-in

1. Create an OAuth 2.0 Web client in Google Cloud Console.
2. Add `<APP_URL>/api/auth/google/callback` as an authorised redirect URI.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Restart the API. The button on the login page becomes active.

## Firebase

The product brief names Firebase Authentication, Firestore and Firebase
Storage. This build ships a self-contained equivalent so it runs without a
cloud project:

- Authentication: bcrypt password hashes + signed httpOnly session cookies,
  Google OAuth 2.0, email verification and reset tokens. Backend verifies every
  session; roles and ownership are checked server-side.
- Database: PostgreSQL (users, conversations, messages, folders, files,
  lessons, feedback, audit log, settings) with `user_id` scoping.
- Storage: per-user directories behind a storage service with ownership checks
  on every read and write.

To move to Firebase, replace the two seams rather than the app:

1. **Auth** — verify Firebase ID tokens in `server/src/middleware/auth.js`
   instead of the local JWT, and map the decoded `uid`/email to the `users`
   row. The frontend would use the Firebase client SDK and send
   `Authorization: Bearer <idToken>`.
2. **Storage** — swap `server/src/services/storage.js` for Firebase Storage
   (upload with a per-user prefix, sign download URLs) and keep the `files`
   table as metadata. Ownership checks stay in the routes.

Firestore is optional: the SQL schema already models the same documents and is
safer for relational ownership queries. If you need Firestore, mirror the same
collections and keep the API surface unchanged.

## Production checklist

- [ ] `COOKIE_SECURE=1` and HTTPS everywhere
- [ ] Strong `JWT_SECRET` (32+ random bytes) stored as a secret
- [ ] `NODE_ENV=production`
- [ ] `WEB_ORIGINS` and `APP_URL` set to the real domain
- [ ] SMTP configured so verification and reset emails are delivered
- `MAX_UPLOAD_MB` sized to your storage and memory limits
- `LLM_MAX_CHUNKS` tuned to your provider's rate limits
- Database backups and object-storage backups scheduled
- Reverse proxy with request-size limits in front of `/api`
- `COOKIE_SECURE=1` and HTTPS everywhere

## Build and run without Docker

```bash
# API
cd server
npm install
npm run dev                     # needs PostgreSQL and the math service

# Math engine
cd math
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8100

# Web
cd web
npm install
npm run dev                     # proxies /api to localhost:8080
```

`npm run build` in `web/` produces a static bundle that can be served by any
CDN or static host, with `/api` proxied to the API service.

## Security checklist

- Helmet security headers, explicit CORS allow-list, credentialed requests.
- Input validation with Zod on every mutating route.
- Rate limits on all traffic and stricter limits on auth.
- Upload extension allow-list and size cap; files are never executed.
- Ownership checks on every file, folder, lesson and conversation query.
- File names sanitised; stored paths are server-generated.
- Tokens stored hashed, single use, with expiry.
- Audit log for uploads, downloads, deletes, generation and owner settings.
- Passwords hashed with bcrypt (cost 10).
- No secrets in source: environment variables only.
