# AND AI — testing report

Date: 2026-12-06 · Environment: local compose stack (PostgreSQL 16, Node 22,
Python 3.12 + SymPy 1.13.3), preview browser at desktop and mobile widths.

## What was actually executed

| Area | Checks | Result |
| --- | --- | --- |
| Service health | `api`, `web`, `db`, `math` health checks | 4/4 healthy |
| Authentication | signup, login, session persistence, email verification, forgot/reset password, change password, wrong-password rejection, account deletion | all passed |
| Authorization | student reading/downloading the owner's file → 404; student reading owner settings/audit → 403; unauthenticated request → 401 | passed |
| File upload | text upload stored and text extracted; unsupported `.exe` → 415 | passed |
| Document generation | PDF, DOCX, XLSX, PPTX, CSV, TXT, MD generated; each downloaded and validated (`%PDF-` / ZIP magic, text content); ZIP folder archive validated | 8/8 |
| Mathematics | `x^2 - 5x + 6 = 0` → 2, 3 with `verified: true`; `(x+1)^2 = x^2 + 2x + 1` → equal | passed |
| Lesson extraction | text lesson stored with 223 characters and preview | passed |
| Lesson solving pipeline (stub provider) | stages `reading → understanding → solving → verifying → generating`; 2 questions solved; symbolic verification; study-pack PDF + solved-questions DOCX generated and downloaded | passed |
| Chat streaming (stub provider) | `meta`, `delta`, `done` events; user + assistant messages persisted | passed |
| UI — sign in | form sign-in, dashboard greeting, session cookie | passed |
| UI — dashboard | renders greeting, composer, quick actions, recent conversations, lessons, stats | passed |
| UI — math solver | solved an equation in the browser, "Verified" badge and working shown | passed |
| UI — chat guard | sending without a provider shows the configuration error, no fake answer | passed |
| UI — file manager | folder list, create folder, generate PDF, preview extracted text, delete file, cleanup | passed |
| UI — lessons | list, detail, create from pasted text, "Solve everything" correctly disabled without a provider | passed |
| UI — settings | owner-only private address edited and persisted (read back via API); audit log visible | passed |
| Responsive | 390 px mobile: no horizontal overflow on dashboard and files; desktop reset | passed |
| Console | no runtime console errors during the UI flows | passed |

Test accounts and their data were deleted afterwards; the database was left with
zero users, files, lessons, conversations and folders.

## Notes on the stub provider

The real AI provider is not configured in this environment. To verify the chat
and lesson-solving code paths without pretending an external model answered, a
local OpenAI-compatible stub was run inside the API container on port 9999 and a
second API instance pointed at it. The pipeline performed real chunking, real
SymPy verification (`1/2*5*4^2 = 40`, `20*5 = 100`), real document generation and
real database writes. **No claim is made that a real model produced these
answers.** With a real `LLM_API_KEY`, the same code calls the configured provider.

## Not automatically verified

- **Real LLM provider** — requires `LLM_API_KEY`. Without it, chat and lesson
  solving return a clear `llm_not_configured` error; the UI explains the setup.
- **Google OAuth** — requires `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and an
  authorised redirect URI. The button is present and shows a setup notice.
- **Email delivery** — without SMTP the messages are printed to the API log.
  Verification and reset tokens were exercised through that log.
- **OCR on images and scanned PDFs** — the image/OCR path was not exercised with
  a real scan. Scanned PDFs without a text layer return an explicit warning.
- **Very large documents** — chunking and the 12-part cap are implemented and
  reported in the result, but a multi-hundred-page textbook was not run.
- **Firebase** — not used. See `docs/DEPLOYMENT.md` for the equivalent
  architecture and the two seams to swap if Firebase is required.
