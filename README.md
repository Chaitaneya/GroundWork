<div align="center">

![Groundwork Hero](https://raw.githubusercontent.com/Chaitaneya/GroundWork/main/frontend/public/hero_banner.png)

<br/>

[![Live](https://img.shields.io/badge/Live-gwvercel.vercel.app-4A7C59?style=flat-square)](https://gwvercel.vercel.app)
[![Backend](https://img.shields.io/badge/API-Render-46E3B7?style=flat-square)](https://gwvercel.vercel.app)
[![Stack](https://img.shields.io/badge/Stack-FastAPI%20%2B%20React-blue?style=flat-square)](#stack)

</div>

---

## The problem

Most AI study tools generate content from a model's training data. You do not know which edition, which syllabus, or which version of the truth they trained on. For coursework, that is a gamble.

Groundwork inverts the model: upload your own reading material, and every flashcard, note, and quiz question is generated exclusively from what you uploaded. The model is shown only the passages retrieved from your documents. Every generated item must cite the exact chunk IDs it drew from, and the backend mechanically discards anything that cites passages it never saw. Nothing invented. Everything traceable.

---

## What it does

Upload PDFs, text files, or Markdown notes into a topic. From there:

- **Clickable citations** — every AI-generated item carries the page it came from. Click it and the document opens on that exact page (or, for a video source, at that second).
- **Document chat** — ask questions about a single document and get answers pinned to the page they came from.
- **AI-generated notes** — structured Markdown revision notes written from your material, not from the internet.
- **AI-generated flashcards** — question-answer pairs ready for spaced repetition, each one traceable to its source passage.
- **AI-generated quizzes** — multiple-choice, true/false, and short-answer questions at three difficulty tiers (introductory, standard, exam-level). Subsequent quizzes bias toward the ideas you recently answered incorrectly.
- **SM-2 spaced repetition** — the algorithm Anki's classic scheduler is built on, with Again / Hard / Good / Easy ratings. Easy cards drift out for weeks; forgotten cards come back within the session.
- **Anki export** — export any topic as a CSV Anki imports natively, source locator included, so the citations survive leaving the app.
- **Weakness analytics** — a per-topic score computed at read time from quiz accuracy, flashcard fail rate, and average ease factor. No denormalization. No staleness.
- **Full manual mode** — every AI feature is optional. The app is a complete study tool without a Gemini key.

---

## How AI generation stays honest

Grounding works in layers, not as a single check.

```
Upload PDF
    │
    ▼
PDF → Pages → Chunks (ingestion.py — pure functions, fully testable)
    │
    ▼
Chunks → 768-dim Gemini embeddings → stored in pgvector
    │
    ▼
On generate: top-12 chunks retrieved by cosine similarity
    │
    ▼
Chunks passed to Gemini with a required JSON schema:
  every item MUST list source_chunk_ids
    │
    ▼
Backend validates: cited ID not in retrieval context → item rejected
    │
    ▼
Accepted items created as "pending" → you review before they enter your study flow
```

Every generation call is logged in `generation_jobs`: model, prompt version, items created, items rejected. The feature is debuggable, not magical.

---

## Stack

![Architecture](https://raw.githubusercontent.com/Chaitaneya/GroundWork/main/frontend/public/arch_diagram.png)

<br/>

**Backend**

| | Choice | Why |
|---|---|---|
| Framework | FastAPI 0.115 | Async, typed, auto-generates API docs |
| ORM | SQLAlchemy 2.0 + Alembic | Mapped columns, type-safe queries, schema migrations |
| Database | PostgreSQL via Neon + pgvector | pgvector cosine similarity for RAG retrieval |
| Auth | JWT + Argon2 (pwdlib) | Standard, no external auth dependency |
| PDF parsing | pypdf | Text extraction with page-level tracking |
| AI | Google Gemini (`gemini-flash-latest` + `gemini-embedding-001`) | Structured JSON output, 768-dim embeddings |
| Config | pydantic-settings | Type-safe env vars, same interface locally and in production |

**Frontend**

| | Choice |
|---|---|
| Framework | React 19 + TypeScript |
| Build | Vite 8 |
| Routing | React Router 7 |
| Styling | Tailwind CSS 4 |
| Motion | Our own springs, about 100 lines (`src/tool/lib/spring.ts`) |
| Linting | oxlint |

**Infrastructure**

| Piece | Platform |
|---|---|
| Frontend | Vercel — static CDN, auto-deploys on push to `main` |
| Backend | Render — free web service, auto-deploys on push |
| Database | Neon — serverless PostgreSQL |

---

## Repository structure

```
groundwork/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI app, router registration, CORS
│   │   ├── config.py        # All settings via pydantic-settings
│   │   ├── models.py        # SQLAlchemy models (13 tables)
│   │   ├── ingestion.py     # PDF/text → pages → chunks (pure, testable)
│   │   ├── ai.py            # Embeddings, RAG retrieval, generation, citation validation
│   │   ├── sm2.py           # SM-2 spaced repetition (pure logic, no I/O)
│   │   ├── analytics.py     # Weakness scoring computed in SQL at read time
│   │   ├── generation.py    # Pipeline: ingest → embed → generate → validate
│   │   └── routers/         # auth, subjects, topics, documents, notes,
│   │                        # flashcards, quizzes, generate, analytics
│   ├── alembic/             # Database migrations
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── tool/            # The open tool: PDF view, search, quote check,
    │   │                    # public pages. No account, runs in the browser
    │   ├── pages/           # The library: Dashboard, Subject, Topic,
    │   │                    # Document, Quiz, Review, Login, Register
    │   ├── components/      # Shared UI components
    │   └── api.ts           # Typed wrapper over every backend endpoint
    ├── worker/              # Cloudflare Worker for the free questions
    └── public/              # Static assets served from /
```

---

## Run it yourself

Cloning this is genuinely the best way to use it — you get your own Gemini quota
(no shared rate limits), YouTube ingestion actually works, and your study
material stays on your machine.

Takes about five minutes.

### 1. Clone and install

```bash
git clone https://github.com/Chaitaneya/GroundWork.git
cd GroundWork

cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env

cd ../frontend
npm install
```

### 2. Get a database (free, ~2 min)

1. Sign up at **[neon.tech](https://neon.tech)** — free tier, no card
2. Create a project; copy the connection string from the dashboard
3. In the Neon **SQL Editor**, run this once to enable vector search:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
4. Put the connection string in `backend/.env` as `DATABASE_URL` (keep the
   `?sslmode=require` on the end)

Any PostgreSQL 15+ with pgvector works — Neon is just the easiest free option.

### 3. Get a Gemini API key (free, ~1 min)

1. Go to **[aistudio.google.com/apikey](https://aistudio.google.com/apikey)**
2. **Create API key** → pick a Google Cloud project (or let it make one)
3. Copy it into `backend/.env` as `GEMINI_API_KEY`

The free tier is enough for real use. `GEMINI_API_KEY_FALLBACK` is optional — a
second key from a different Google account, used automatically when the first
hits its quota.

**Skipping this is fine.** Without a key the AI features switch themselves off
and everything else — documents, manual flashcards, quizzes, spaced repetition,
analytics — still works.

### 4. Generate a signing key

```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

Paste it into `backend/.env` as `SECRET_KEY`. This signs your login tokens;
anyone holding it can mint a valid session, so treat it like a password.

### 5. Create the tables and run

```bash
cd backend && .venv/bin/alembic upgrade head
```

Then two terminals:

```bash
# Terminal 1 — API on :8000
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000
```

```bash
# Terminal 2 — UI on :5173
cd frontend && npm run dev
```

Open **http://localhost:5173** and register an account.

`http://localhost:5173/status` reports API and database health without logging
in — check there first if something looks wrong. Interactive API docs are at
`http://localhost:8000/docs` (local only; disabled in production by default).

### Optional extras

| Want | Do this |
|---|---|
| "Continue with Google" | Create an OAuth client at [console.cloud.google.com](https://console.cloud.google.com/apis/credentials), add `http://localhost:5173` as an authorized JS origin, set `GOOGLE_CLIENT_ID` in both `backend/.env` and `frontend/.env` (as `VITE_GOOGLE_CLIENT_ID`) |
| Password-reset emails | Set `SMTP_USER` / `SMTP_PASSWORD` in `backend/.env`. For Gmail, that's a [Google App Password](https://myaccount.google.com/apppasswords), not your account password. Leave them empty and the reset link is printed to the server log instead — the flow still works end to end |
| Run the tests | `cd backend && .venv/bin/python -m pytest -q` (35 tests) and `cd frontend && npm run test` |

---

## Environment variables

**Backend** — `backend/.env` locally, Render environment tab in production

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string with `?sslmode=require` |
| `SECRET_KEY` | Yes | Signs JWTs — generate a fresh one, never reuse the example |
| `GEMINI_API_KEY` | No | Enables AI features; they disable themselves cleanly if absent |
| `GEMINI_API_KEY_FALLBACK` | No | Second key, used automatically when the first hits its quota |
| `GOOGLE_CLIENT_ID` | No | Enables "Continue with Google"; the button hides without it |
| `SMTP_USER` / `SMTP_PASSWORD` | No | Password-reset email. Unset = the link is logged instead of sent |
| `FRONTEND_URL` | No | Where reset links point. Defaults to `http://localhost:5173` |
| `CORS_ORIGINS` | Prod only | JSON list of allowed origins. Unset locally = any localhost port is allowed |
| `ACCOUNT_STORAGE_MB` | No | How much one account can upload. Defaults to 250 |
| `ENABLE_DOCS` | No | Serves `/docs`. **Defaults to off**, so a deploy that forgets it stays closed |

**Frontend** — `frontend/.env` locally, Vercel environment tab in production

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Prod only | Full backend URL, no trailing slash. Defaults to `http://127.0.0.1:8000` |
| `VITE_GOOGLE_CLIENT_ID` | No | Must match the backend's `GOOGLE_CLIENT_ID` |

---

## Understanding the code

**[ARCHITECTURE.md](ARCHITECTURE.md)** walks through every file in the
repository — what it does, why it exists, and the reasoning behind the
non-obvious parts. It assumes no FastAPI knowledge and is written to be read
side by side with the source.

---

## Known limitations

Stated plainly, because a demo that hides its edges wastes your time.

- **Scanned PDFs are unsupported.** There's no OCR. They're detected and
  rejected with a clear message rather than silently producing an empty document.
- **YouTube ingestion fails on the hosted demo.** YouTube blocks cloud-provider
  IP ranges, so transcript fetches from Render get refused. It works fine when
  you run GroundWork yourself — one more reason to clone it.
- **Password-reset email doesn't send on the hosted demo.** Render blocks
  outbound SMTP (ports 25/465/587). Works locally.
- **The Render free tier cold-starts** after ~15 minutes idle, so the first
  request can take 30–60 seconds.
- **Gemini's free tier returns 503 under load.** Handled with backoff and an
  honest message, but sustained generation will hit limits. Your own key helps.
- **`.txt` and `.md` files have no real pages** — everything is page 1, so their
  citations are less precise than PDF ones.
- No table extraction, no formula parsing, no embedded-image understanding.

---

## What is next

The append-only review log in `reviews` and the `generation_jobs` audit table were designed from the start for the next layer: using weakness scores to trigger adaptive quiz regeneration automatically, and upgrading the scheduling algorithm from SM-2 to FSRS (Free Spaced Repetition Scheduler) without needing a data migration.

---

<div align="center">
  <sub>Built by Chaitanya Pareek &nbsp;·&nbsp; study from your own pages</sub>
</div>
