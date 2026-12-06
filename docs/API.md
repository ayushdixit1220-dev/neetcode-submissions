# AND AI — API reference

Base URL in the workspace: `/api` (the Vite dev server proxies `/api` to the Node
service). All authenticated routes use an httpOnly session cookie named
`and_session`; send requests with credentials.

Errors always look like:

```json
{ "error": { "message": "Human readable reason", "code": "machine_code", "details": [] } }
```

## Health and configuration

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | public | Liveness + whether the AI provider is configured |
| GET | `/api/config` | public | Public config: `llmConfigured`, `googleConfigured`, `maxUploadMb`, answer modes |

## Authentication

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/auth/signup` | `{name,email,password}` | Creates the account, sends a verification email, sets the session cookie |
| POST | `/api/auth/login` | `{email,password}` | Rate limited (15 failures / 15 min per IP) |
| POST | `/api/auth/logout` | – | Clears the session cookie |
| GET | `/api/auth/me` | – | Current user |
| PATCH | `/api/auth/profile` | `{name?,prefs?}` | `prefs`: `memoryEnabled`, `language`, `studyLevel` |
| POST | `/api/auth/verify-email` | `{token}` | Marks the email verified |
| POST | `/api/auth/resend-verification` | – | Requires auth |
| POST | `/api/auth/forgot-password` | `{email}` | Always returns `{ok:true}` |
| POST | `/api/auth/reset-password` | `{token,password}` | Signs the user in on success |
| POST | `/api/auth/change-password` | `{currentPassword,newPassword}` | Requires auth |
| DELETE | `/api/auth/account` | `{password?}` | Deletes the user and all owned data |
| GET | `/api/auth/google/start` | – | Redirects to Google (503 if not configured) |
| GET | `/api/auth/google/callback` | – | OAuth callback, then redirects to `/app` |

Passwords: 8+ characters, must contain a letter and a number. Tokens are random
32-byte values stored as SHA-256 hashes with an expiry.

## Conversations and chat

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/conversations?q=` | List, pinned first, with message count and last preview |
| POST | `/api/conversations` | `{title?,mode?}` |
| GET | `/api/conversations/:id` | Conversation + up to 500 messages |
| PATCH | `/api/conversations/:id` | `{title?,pinned?,mode?}` |
| DELETE | `/api/conversations/:id` | Delete with messages |
| POST | `/api/chat` | Server-Sent Events stream |
| POST | `/api/feedback` | `{messageId,rating:"up"|"down",comment?}` |

`POST /api/chat` body: `{conversationId?, message, mode, fileIds[], regenerate?}`.
It responds with `text/event-stream`:

```
event: meta    data: {"conversationId":"…","mode":"step_by_step","userMessageId":12}
event: delta   data: {"text":"partial answer"}
event: done    data: {"messageId":13,"createdAt":"…"}
event: error   data: {"message":"…"}
```

Modes: `quick`, `step_by_step`, `beginner`, `university`, `detailed`, `practice`,
`test`, `revision`, `teacher`, `verify`.

If `LLM_API_KEY` is not set the endpoint returns `503` with code
`llm_not_configured` before any message is stored.

## Lessons

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/lessons` | List lessons |
| POST | `/api/lessons` | `multipart/form-data` with `file` (+ optional `title`), or JSON `{title,text}` |
| GET | `/api/lessons/:id` | Lesson, result and content preview |
| DELETE | `/api/lessons/:id` | Delete the lesson record |
| POST | `/api/lessons/:id/solve` | SSE: reads every chunk, solves, verifies, generates files |

Solve events: `progress` (`stage`, `message`, `questionsFound`,
`questionsSolved`), `done` (`lesson` with `result`), `error`.

Stages: `reading → understanding → solving → verifying → generating → completed`.

Extraction supports PDF (PyMuPDF-equivalent text layer via pdf-parse), DOCX,
PPTX, XLSX/CSV, TXT/MD and images (OCR via tesseract.js). Scanned PDFs with no
text layer return a clear warning asking for page images.

## Mathematics

| Method | Path | Body |
| --- | --- | --- |
| POST | `/api/math/solve` | `{expression, operation, variable?}` |
| POST | `/api/math/verify` | `{lhs,rhs}` |
| POST | `/api/math/evaluate` | `{expression}` |

Operations: `simplify`, `solve`, `derivative`, `integral`, `factor`, `expand`,
`evaluate`, `matrix`. Responses include `result`, `latex`, `steps` and a
`verified` flag computed by re-substitution, differentiation or numeric checks.

## Files and folders

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/folders` | Folder tree data with counts |
| POST | `/api/folders` | `{name,parentId?}` |
| PATCH | `/api/folders/:id` | `{name?,parentId?}` (cycle-safe) |
| DELETE | `/api/folders/:id?recursive=1` | Deletes subfolders, moves files to root |
| GET | `/api/files?folderId=all|root|<uuid>&q=` | List files |
| GET | `/api/files/search?q=` | Name search |
| GET | `/api/files/:id` | Metadata + extracted text |
| POST | `/api/files/upload` | `multipart/form-data`: `file`, optional `folderId` |
| GET | `/api/files/:id/download` | Attachment download |
| GET | `/api/files/:id/preview` | Inline PDF/image, or JSON text |
| PATCH | `/api/files/:id` | `{name?,folderId?}` |
| POST | `/api/files/:id/copy` | `{folderId?}` |
| DELETE | `/api/files/:id` | Delete file and stored bytes |
| POST | `/api/files/zip` | `{folderId?,fileIds?,name?}` → new ZIP file |

Every query is scoped by `user_id`; stored paths come from the database, never
from client input, so path traversal is not possible.

## Document generation

`POST /api/generate`

```json
{
  "format": "pdf",
  "title": "Chapter 6 — Work and Energy",
  "content": "# Notes\n\nMarkdown, tables and $equations$ supported.",
  "filename": "chapter-6-notes",
  "folderId": null
}
```

Formats: `pdf`, `docx`, `xlsx`, `pptx`, `csv`, `txt`, `md`. The server builds the
file, validates its signature (`%PDF-` / ZIP magic), stores it and returns the
file record with `downloadUrl`. Nothing is reported as created until validation
passes.

## Owner-only

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/owner/settings` | Private address and policies |
| PUT | `/api/owner/settings` | `{salonAddress?,policies?}` |
| GET | `/api/owner/audit` | Last 100 sensitive operations |

These routes require `role = 'owner'`. The private address is never returned by
any other endpoint.

## Rate limits

| Scope | Limit |
| --- | --- |
| All API traffic | 1200 requests / 15 min per IP |
| Signup, reset, verification | 40 requests / 15 min per IP |
| Login | 15 failed attempts / 15 min per IP |
