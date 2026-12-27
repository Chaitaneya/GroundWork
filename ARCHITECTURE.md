# GroundWork — Architecture

A file-by-file walkthrough of the whole codebase, written for someone who has
never used FastAPI. Read it with the code open beside you.

Roughly 10,000 lines across ~80 files: a FastAPI + PostgreSQL backend and a
React + TypeScript frontend. Nothing here is generated scaffolding — every
file is explained, including why it exists and what would break without it.

**How to use this:** Part 1 gives you the shape of the system. Part 2 is a
FastAPI/SQLAlchemy crash course — skip it if you know both. Parts 3 and 4 go
file by file. Part 5 collects the decisions worth being able to defend.

---

## Contents

1. [The big picture](#1-the-big-picture)
2. [Concepts you need first](#2-concepts-you-need-first)
3. [Backend, file by file](#3-backend-file-by-file)
4. [Frontend, file by file](#4-frontend-file-by-file)
5. [Decisions worth defending](#5-decisions-worth-defending)

---

## 1. The big picture

### What the app does

You upload your own course material. GroundWork turns it into flashcards,
notes, and quizzes — and every generated item cites the exact passage it came
from. Click a citation, land on that page of the PDF.

The point isn't "AI makes flashcards." It's that the AI is **structurally
prevented** from making things up, and you can check its work in one click.

### The hierarchy

```
User
 └── Subject          "Operating Systems"
      └── Topic       "Process Scheduling"
           ├── Document      a PDF you uploaded
           │    └── DocumentChunk   ~650-token passage + embedding vector
           ├── Note           written by you or by the AI
           ├── Flashcard      + Review history (SM-2 scheduling)
           └── Quiz
                └── Question → QuestionOption
                     └── QuizAttempt → AttemptAnswer
```

Every ownership check walks *up* this tree to `Subject.user_id`. There is no
`user_id` column on flashcards — a flashcard belongs to you because its topic's
subject does. One join, enforced in one query, on every single request.

### The grounding pipeline — the actual product

This is the part worth understanding properly:

```
1. Upload PDF
      ↓  ingestion.py — pure functions, no DB, no network
2. Extract pages → strip repeating headers/footers → chunk to ~650 tokens
      ↓  each chunk remembers the page it started on
3. Embed each chunk (Gemini, 768 dims) → store in pgvector
      ↓
4. On "generate": embed the request, retrieve top-12 chunks by cosine distance
      ↓  the model sees ONLY these chunks — never the wider internet
5. Ask Gemini for structured JSON where every item MUST list source_chunk_ids
      ↓
6. valid_citations(): reject any item citing a chunk we didn't retrieve
      ↓  this is a set-containment check, not a vibe check
7. Surviving items are saved with rows linking them to their source chunks
      ↓
8. UI reads those links back → "p. 7" → click → document opens on page 7
```

Step 6 is the whole thesis. An LLM asked to cite its sources will sometimes
invent citations too — so the backend mechanically discards anything citing a
chunk that wasn't in the retrieval context. That check is four lines
(`ai.py:valid_citations`) and it's the reason the product claim holds.

### Request lifecycle

A logged-in user clicking "Subjects":

```
Browser
  → GET /api/subjects  with  Authorization: Bearer <jwt>
    → CORSMiddleware       is this origin allowed?
    → overall_limit        is this caller over their rate limit?
    → get_current_user()   decode JWT → load User → 401 if bad
    → list_subjects()      SELECT ... WHERE user_id = :me
    → SubjectOut           ORM rows serialized to JSON by Pydantic
  ← 200 [{...}]
```

Frontend side, the same click:

```
SubjectsPage
  → getCached("subjects", listSubjects)     30s in-memory cache
    → hit?  return immediately, no network
    → miss? request() attaches the JWT, fetches, stores
```

---

## 2. Concepts you need first

Skip if you already know FastAPI and SQLAlchemy 2.0.

### FastAPI in five minutes

**A route is a decorated function.**

```python
@router.get("/topics/{topic_id}", response_model=TopicOut)
def get_topic(topic_id: int, user: CurrentUser, db: DbSession):
    return get_owned_topic(db, user.id, topic_id)
```

Four things happen automatically:
- `topic_id: int` — pulled from the URL and **validated**. `/topics/abc` returns
  422 before your code runs.
- `user: CurrentUser` and `db: DbSession` — **dependency injection**. FastAPI
  sees the annotation and supplies the value.
- `response_model=TopicOut` — the returned ORM object is filtered and
  serialized through that schema. Fields not in `TopicOut` never reach the
  client, which is how you avoid leaking `password_hash` by accident.
- Errors are raised, not returned: `raise HTTPException(404, "Topic not found")`.

**Dependency injection is the idea to actually grasp.** In `deps.py`:

```python
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]
```

`Annotated[X, Depends(f)]` means "this parameter is of type `X`, and FastAPI
should call `f()` to produce it." Because `get_current_user` raises 401 on a
bad token, **any endpoint that declares `user: CurrentUser` is automatically
login-only.** There is no `@login_required` decorator anywhere in this codebase
— the type annotation *is* the auth requirement.

**Pydantic schemas** (`schemas.py`) do two different jobs:
- *Request* schemas validate incoming JSON. `TopicCreate` rejects a 300-char
  name before it reaches the database.
- *Response* schemas control what goes out. `from_attributes=True` lets Pydantic
  read a SQLAlchemy ORM object directly instead of a dict.

They are deliberately separate from the ORM models. `models.py` is the shape of
the *database*; `schemas.py` is the shape of the *API*. Conflating them is how
you end up shipping internal columns to clients.

### SQLAlchemy 2.0 in three minutes

Modern typed style:

```python
class Topic(Base):
    __tablename__ = "topics"
    id: Mapped[int] = mapped_column(primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None]        # the `| None` makes it NULLable
```

The **Python type annotation drives the column definition**. `Mapped[str]` is
`NOT NULL`; `Mapped[str | None]` is nullable. Queries are built as objects:

```python
db.scalar(select(Topic).join(Subject).where(Topic.id == tid, Subject.user_id == uid))
```

`select()` builds a statement, `.scalar()` returns one object or `None`,
`.scalars().all()` returns a list. `ondelete="CASCADE"` means deleting a subject
deletes its topics, documents, chunks, and everything below — enforced by
Postgres, not by application code.

### Alembic

Your models are Python; your database is a real thing with existing data. When
you add a column, something has to run `ALTER TABLE`. Alembic keeps an ordered
chain of migration files, each knowing its parent, and a table in your database
recording which one has been applied. `alembic upgrade head` runs whatever's
missing.

Every migration here is hand-written rather than autogenerated, and always
inspected with `alembic upgrade head --sql` (which prints the SQL without
executing it) before touching a real database.

---

## 3. Backend, file by file

### Foundation

#### `app/config.py` (108 lines)
Every setting the app has, as one typed class.

```python
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = ""
    enable_docs: bool = False
```

pydantic-settings matches env vars to fields case-insensitively — `DATABASE_URL`
fills `database_url`. Values are **typed and coerced**: `smtp_port: int = 587`
means the string `"587"` from the environment arrives as an integer.

The pattern that repeats throughout: **an empty credential disables its feature
rather than crashing.** No `GEMINI_API_KEY` → AI features cleanly off, the rest
of the app works. No `SMTP_PASSWORD` → the password-reset link is logged instead
of emailed, so the flow is still testable locally. That is what makes the app
runnable by a stranger with a fresh clone and almost no setup.

`enable_docs` defaults to **False** — a deploy that forgets to set it stays
closed rather than publishing the entire API surface.

#### `app/db.py` (67 lines)
Engine, session factory, and the `get_db` dependency.

The interesting part is tuning for **Neon**, a serverless Postgres that lives a
few hundred milliseconds away and closes idle connections:

```python
create_engine(url, pool_recycle=180, pool_size=8, max_overflow=4)
```

- `pool_recycle=180` retires connections before Neon's idle timeout kills them.
  The obvious alternative, `pool_pre_ping`, costs a full network round trip on
  *every* checkout — it was quietly doubling request latency.
- `pool_size=8` because the dashboard fires ~7 queries concurrently (see
  `concurrency.py`); without that headroom they'd queue instead of parallelize.
- `warm_pool()` opens all 8 connections at startup, so the first user doesn't
  pay TCP+TLS setup to a possibly-suspended Neon compute.

`get_db()` is a generator dependency — FastAPI runs it, hands your endpoint the
session, then closes it when the response is sent. One session per request,
always closed, even on exceptions.

#### `app/deps.py` (45 lines)
The two dependencies every endpoint uses, plus `get_current_user`, which turns
an `Authorization: Bearer` header into a `User` row or raises 401.

#### `app/security.py` (60 lines)
Password hashing (argon2 via `pwdlib`) and JWTs (HS256 via PyJWT).

Each token carries a **mark of the password it was issued under** (an HMAC of
the password hash). `get_current_user` compares it with the current one, so
changing or resetting a password signs out every other device. Before this, a
stolen login survived a password reset for up to seven days.

Notably it raises **PyJWT's own errors**, not `HTTPException` — so this module
has no FastAPI imports, is independently testable, and can be reused by
`ratelimit.py` to identify users without dragging HTTP concepts along.

#### `app/ratelimit.py` (73 lines)
slowapi configuration. Two key functions:

- `rate_limit_key` counts a signed-in person by user id, so a limit on AI
  generation follows them across devices.
- `client_ip` counts a network. Sign-in, sign-up and password routes use it even
  when a token is attached, or a spare account would buy more login attempts.

`key_style="endpoint"` makes slowapi count calls to a function. By default it
counts calls to a URL, and `/topics/1`, `/topics/01` and `/topics/001` are three
URLs for one topic. `overall_limit` is a dependency on the whole app: slowapi's
own default limits don't see routes from an included router.

`client_ip` reads `CF-Connecting-IP` on Render and nothing else there. uvicorn
believes the first entry of `X-Forwarded-For`, which the caller can write, so a
new made-up address per request used to mean no limit at all. Cloudflare sets
`CF-Connecting-IP` and refuses requests that bring their own.

#### `app/concurrency.py` (27 lines)
Five lines that run independent read-only queries on a thread pool:

```python
def run_parallel(*fns: Callable[[], T]) -> list[T]:
```

Used by the dashboard, which needs ~7 unrelated aggregates. Serially against
Neon that's ~7 × 200ms. In parallel it's roughly one round trip. This is the
file that makes the dashboard feel instant, and it's why `pool_size=8` exists.

#### `app/main.py` (130 lines)
Wires everything: logging, rate limiting, routers, CORS, startup warmup, and
two unauthenticated health endpoints (`/api/health`, `/api/db-check`) that the
frontend's status page reads.

Two non-obvious pieces:

**Logging is configured here** because uvicorn only configures *its own*
loggers, never the root logger — and Python's last-resort handler starts at
WARNING. Without this line, every `logger.info()` in the app silently
disappears. That bug once hid the dev password-reset link completely.

**CORS allows any localhost port in development:**
```python
_dev_localhost_origins = None if os.getenv("CORS_ORIGINS") else r"http://(localhost|127\.0\.0\.1):\d+"
```
Vite walks 5173 → 5174 → 5175 whenever a port is occupied, and a rejected
preflight surfaces in the UI as "Could not reach the server" — which reads as a
dead backend and sends you debugging the wrong layer. Setting `CORS_ORIGINS`
(as production does) is treated as configuring origins deliberately and drops
the wildcard.

#### `app/models.py` (379 lines) — 18 tables

| Group | Tables |
|---|---|
| Identity | `users`, `password_reset_tokens` |
| Hierarchy | `subjects`, `topics` |
| Material | `documents`, `document_chunks` |
| Study content | `notes`, `flashcards`, `quizzes`, `questions`, `question_options` |
| History | `reviews`, `quiz_attempts`, `attempt_answers` |
| Provenance | `note_sources`, `flashcard_sources`, `question_sources` |
| Audit | `generation_jobs` |

Three things to notice:

**The `*_sources` join tables are the citation system.** `flashcard_sources` is
just `(flashcard_id, chunk_id)`. That row is what lets the UI say "p. 7" and
link to it. Many-to-many, because one flashcard can legitimately draw on
several passages.

**`reviews` is append-only.** Rating a card writes a new row rather than
overwriting state. That's what makes the "forgot 40% of reviews" analytics
possible, and it's what would let the scheduler be upgraded from SM-2 to FSRS
later without a data migration — the raw history is all still there.

**`DocumentChunk.source_type` is a Python `@property`, not a column** — it reads
through to the parent `Document`. Convenient, but it means any code calling it
on a lazily-loaded chunk triggers an N+1 query. `card_sources` in `topics.py`
asks for the columns it needs in one query to avoid exactly that.

#### `app/schemas.py` (370 lines)
Request/response schemas grouped by resource. Mostly mechanical; the two worth
knowing are `ChunkOut` and `ChatSource`, which both carry `document_id` — that
field is what makes citations clickable, and adding it was the blocker that had
to be cleared before the whole Phase 2 feature could exist.

### The interesting logic

#### `app/ingestion.py` (283 lines)
PDF/text/YouTube → cleaned pages → chunks. **No database access anywhere**,
which means the entire chunking pipeline is unit-testable without
infrastructure.

- `extract_pdf_pages()` — pypdf text extraction, with a guard that detects
  scanned PDFs (< 20 chars/page average) and fails with a message saying so,
  rather than producing an empty document.
- `clean_pages()` — drops lines appearing on ≥ 60% of pages (running headers,
  footers) and bare page numbers. Furniture, not content.
- `chunk_pages()` — accumulates blocks to ~650 tokens with ~100 tokens of
  overlap, tracking which page each chunk starts on. That page number is what
  eventually becomes "p. 7" in the UI.
- `ingest_youtube()` — fetches a transcript, treating each caption's start-second
  as its "page" so video citations become timestamps through the same code path
  as PDF pages.

Token counts are estimated as `len(text) / 4` — approximate on purpose, since
the exact tokenizer doesn't change chunk quality much and this avoids a
dependency.

#### `app/ai.py` (386 lines)
All Gemini integration. The module docstring names the grounding layers, and
the code follows them:

**Embeddings** — batched (50 at a time) through `gemini-embedding-001`, 768
dimensions, stored in a pgvector column.

**Retrieval** — cosine distance in the database, not in Python:
```python
.order_by(DocumentChunk.embedding.cosine_distance(query_vector)).limit(12)
```
Postgres does the vector math; the app never loads all chunks into memory.

**Structured generation** — Gemini is given a JSON schema requiring
`source_chunk_ids` on every item, so citations aren't a request, they're part
of the response contract.

**Validation** — the four lines the product rests on:
```python
def valid_citations(source_chunk_ids, allowed_ids) -> bool:
    """An item passes only if it cites at least one chunk and every cited
    chunk was actually in the retrieved context."""
    return bool(source_chunk_ids) and set(source_chunk_ids) <= allowed_ids
```

**`ask_google()`** finds somebody who answers, and tells failures apart that look
similar and aren't:
- `429` — *your key* is out of quota. The second key helps.
- `503`, a timeout, a missing model or half an answer — *Gemini's* trouble. Every
  key queues for the same model, so it goes to the backup model instead.
- anything else is our own mistake, and it isn't repeated.

Each try has a time limit, because Google's library waits forever by default. A
busy Google gets three short rounds, a slow one gets one. After that it raises
`AIOverloadedError`, which endpoints turn into a 503 with a message that says what
to do. Decision 37 in `decisions.md`.

`locator()` formats a chunk's position for whatever it came from: `page 7` for
files, `timestamp 6:12` for video. Without it, the model gets told a video
passage is on "page 372" and dutifully cites pages that don't exist.

#### `app/generation.py` (175 lines)
Runs one generation job end to end in a FastAPI background task: backfill any
missing embeddings → retrieve → prompt → validate citations → insert survivors
with their `*_sources` rows → mark the job done or failed.

Every run is recorded in `generation_jobs` with the model, items created, and
items rejected. The feature is debuggable rather than magical, and the rejection
count is surfaced in the UI — the user sees the guardrail working.

The invariant: **a row never gets stuck in "processing."** Every exit path,
including exceptions, writes a terminal status.

#### `app/sm2.py` (79 lines)
The SM-2 spaced repetition algorithm. Pure functions, no I/O, fully tested.

Rating a new card "Good" four times in a row gives **1 day → 6 days → 15 days →
37.5 days**. "Again" resets the interval, returns the card in 10 minutes and
drops its ease factor, so it grows more slowly in future.

#### `app/analytics.py` (229 lines)
Per-topic weakness scoring, computed in SQL at read time:

```
weakness = 0.5·(1 − recent quiz accuracy)
         + weights on forgotten-review rate and average card ease
```

**Nothing is stored.** No denormalized counters, therefore nothing to keep in
sync and no staleness bugs. The cost is a slightly heavier read, which is why
the dashboard uses `run_parallel`.

The subtle correctness detail: a topic with no data gets `weakness = None`, not
`0`. Zero would rank it "strong" and hide it; `None` gets it listed separately
as "not enough data yet." Absence of signal is rendered as absence.

#### `app/marking.py` (40 lines)
Decides whether a typed quiz answer is the right one. It ignores capitals,
punctuation and opening words, and takes a list in any order. Typos stay wrong,
because one letter can change the meaning. Decision 39 in `decisions.md`.

#### `app/stuck.py` (55 lines)
Background work lives inside the web server, so a restart cuts it off and its row
would say "running" for good. This calls such rows failed after a while.

#### `app/guard.py` (137 lines)
Checks everything a visitor sends before the rest of the server sees it. It cuts
off requests that are too big, removes characters Postgres can't store, and turns
validation errors into a sentence the page can show. All request models build on
its `Body` class. Decision 42 in `decisions.md`.

#### `app/pdfreader.py` (97 lines)
Reads a PDF in a process of its own, with limits on time and memory. The file is
both sides: the server calls `read_apart()`, which runs this same file as a
script. The script gets the PDF on stdin, no environment, and answers in JSON.
Decision 41 in `decisions.md`.

#### `app/crash.py` (34 lines)
Turns an unhandled exception into a JSON reply *inside* the CORS layer. Without
it, the browser throws the reply away and the page says the server is down.

#### `app/email.py` (131 lines)
Transactional email, through Resend's HTTPS API or over SMTP, with the same
graceful-degradation pattern: no credentials → the message is logged (at WARNING, with the link extracted from
the HTML so it's directly clickable) instead of sent.

`_IPv4SMTP` forces IPv4 because `smtp.gmail.com` publishes AAAA records and many
hosts are IPv4-only; Python tries IPv6 first, fails with `ENETUNREACH`, and
`socket.create_connection` re-raises the *first* exception — so the IPv6 error
surfaces even when IPv4 was never the problem. Resolving A records directly
makes the real error visible.

Also sends a `text/plain` alternative alongside the HTML: HTML-only mail scores
worse with spam filters, and a reset email in the spam folder is the same as one
never sent.

### Routers

Each router owns one resource and defines its own `get_owned_*` helper — the
ownership check, expressed once, reused by every endpoint in the file:

```python
def get_owned_topic(db, user_id, topic_id) -> Topic:
    topic = db.scalar(select(Topic).join(Subject)
                      .where(Topic.id == topic_id, Subject.user_id == user_id))
    if topic is None:
        raise HTTPException(404, "Topic not found")
    return topic
```

**It returns 404, not 403.** Telling a stranger "403 Forbidden" confirms the
resource exists. 404 reveals nothing.

| Router | What it owns |
|---|---|
| `auth.py` (289) | register, login, Google sign-in, `/me`, password add/change/reset |
| `subjects.py` (83) | subject CRUD |
| `topics.py` (164) | topic CRUD, where each card came from, and a CSV for Anki |
| `documents.py` (415) | upload, YouTube ingest, file serving, chunks, document & topic chat |
| `notes.py` (56) | note CRUD |
| `flashcards.py` (150) | flashcard CRUD, SM-2 review, the review queue |
| `quizzes.py` (254) | quiz/question CRUD and **server-side grading** |
| `generate.py` (111) | start generation jobs, poll status, serve source chunks |
| `analytics.py` (73) | the dashboard, assembled with `run_parallel` |

Details worth knowing:

**`auth.py`** — `/forgot-password` always returns 204 whether or not the account
exists, and email sends are wrapped so a provider outage can't turn that into a
500. (Starlette drops CORS headers on unhandled exceptions, so such a 500 would
reach the browser disguised as a CORS error.) `/register` *does* return 409 for
a taken address — a deliberate trade, since hiding it would mean the signup form
can't say "that email is taken." The leak is rate-limited to 3/hour instead,
with the reasoning written at the call site.

**`flashcards.py`** — the review queue orders by weakness first, then due date,
so the topics you're failing come back before the ones you're comfortable with.

**`quizzes.py`** — grading is entirely server-side. For MCQ, `given_answer` is
the option **id**, not its text; typed answers go through `marking.py`, and
`/accept` lets you count your own wording as right. True/false is stored as an MCQ with two fixed options,
so no code path has to branch on it.

**`topics.py`** — `card_sources` gives each AI card its label, such as "Cell
biology, page 7". The browser builds the Anki deck from that. The older CSV export
is still here for the first version of the site. It writes `<br>`, not `\n`,
because Anki renders fields as HTML and a bare newline would collapse.

### Tests (`backend/tests/`, 275 passing)

Two kinds. **Pure functions**, and **requests** against the real app on an
in-memory SQLite database. None of them needs the network, a real database or a
key:

| File | Covers |
|---|---|
| `test_sm2.py` | the scheduling algorithm across all four ratings |
| `test_ai_validation.py` | `valid_citations` — the grounding guarantee |
| `test_youtube.py` | URL parsing and `locator()` page-vs-timestamp formatting |
| `test_export.py` | where each card came from, CSV shape and escaping |
| `test_accounts.py` | who gets into an account, passwords next to Google, limits, uploads |
| `test_quizzes.py` | marking typed answers, and counting one as right |
| `test_stuck.py` | work a restart cut off, and days that start at your midnight |
| `test_live_faults.py` | Google's real package against a stand-in server, and crash replies |
| `test_email.py` | what Resend receives |
| `test_guard.py` | every address as a stranger, without a login and with broken input |
| `test_pdfreader.py` | PDFs built to hurt, and what the reader may use |
| `test_ai_retry.py` | slow, busy, missing and broken replies, through Google's real library |

This is the payoff for keeping `sm2.py`, `ingestion.py`, and the validation
logic free of I/O: the most important logic in the app is testable in
milliseconds.

### Migrations (`backend/alembic/`, 9 in order)

```
4889e46f13cf  baseline
dc946e245a4d  users, subjects, topics
b23cf528e324  documents and document_chunks
fd8273c401e4  study tools: notes, flashcards, reviews, quizzes
59bbe8dc5885  pgvector, sources, pending flags, generation_jobs
735c934fad08  document file_data for viewer
a1c7e93b40d2  document source_type + source_url
e2c4f81b9a3d  google oauth: nullable password_hash + auth_provider
2f66e357d47e  password reset tokens
```

Read top to bottom, this is the project's history: a study-notes app that grew
retrieval, then video sources, then OAuth, then password reset.

---

## 4. Frontend, file by file

### Core

The site has two halves that share one design. The **open tool** (`src/tool/`,
served at `/`) runs in the browser with no account, and `decisions.md` explains
it. The **library** is the React app described here. `main.tsx` looks at the
address and loads one of them, so a visitor to the tool never downloads the
library.

#### `src/main.tsx` (36)
Picks the half to load. Public pages arrive as finished HTML and get hydrated.
The library mounts in `<StrictMode>`, which double-invokes effects in
development to surface impure code. It stays **on**, with the async layers made
idempotent instead (see `cache.ts`). That's the right answer to "why does my
fetch fire twice."

#### `src/api.ts` (499)
Every backend call, typed. One `request()` helper attaches the JWT, normalizes
errors into `ApiError`, and handles one important case:

```ts
// A 401 while we HOLD a token means it expired — drop it and go to login,
// instead of every action silently failing.
```

`API_BASE` defaults to `http://127.0.0.1:8000`, **not** `localhost`, because
`localhost` resolves to both `::1` and `127.0.0.1`, uvicorn binds IPv4 only, and
Chrome tries IPv6 first — producing a hang that looks exactly like a dead
backend. Pinning IPv4 makes it deterministic.

`fetchDocumentFile` (the original file, for the viewer) bypasses `request()`
because its response isn't JSON.

#### `src/auth.tsx` (127)
Auth context, plus the `RequireAuth` gate.

The ordering matters: `RequireAuth` checks `initializing` **before** `user`.
While a stored token is being validated against `/me` it shows the loader;
only once that resolves and `user` is still null does it redirect. Without that
order, every hard refresh on a protected page would flash the login screen.
`initializing` is seeded from `hasToken()`, so users with no token skip the wait
entirely.

`signOut()` calls `invalidate("")` — clearing the entire cache so one user's
data can't surface for the next person on a shared browser. Non-optional.

#### `src/cache.ts` (50) + `cache.test.ts` (74)
A ~50-line in-memory cache. Two maps: values with timestamps, and **in-flight
promises**.

```ts
inFlight.set(key, promise);   // set BEFORE returning — closes the StrictMode race
```

That ordering is the whole trick. If the in-flight slot were registered after
the fetch resolved, StrictMode's two synchronous effect invocations would both
sail past the miss-check and fire two requests. The test suite has a specific
regression case for exactly this.

Cached: `dashboard`, `subjects`, `subject:{id}`, `topics:{id}`, `topic:{id}` —
navigational data that's slow-changing and expensive. **Not** cached: notes,
flashcards, quizzes, quiz state, which change too often to serve stale.

Invalidation is prefix-based, so `invalidate("topics:")` clears every subject's
topic list while `invalidate("topics:3")` clears one. Writers explicitly name
every derived view they dirty — adding a topic invalidates `topics:{id}`,
`subjects` (the `topic_count` changed) and `dashboard` (the tile changed).

#### `src/App.tsx` (180)
Routing and the app shell. Every page is `React.lazy()`, so visiting `/login`
doesn't download the quiz engine.

`/login`, `/register`, `/forgot-password`, `/reset-password` and `/status` are
open to anyone. The rest sits under one pathless layout route:

```tsx
<Route element={<RequireAuth><QuickAddProvider><Layout /></QuickAddProvider></RequireAuth>}>
```

so auth-gating, the QuickAdd context, and the header/nav are declared exactly
once. `/documents/:id` is the exception: it's behind `RequireAuth` but outside
`Layout`, because a document fills the screen.

#### `src/index.css` (1228)
Tailwind v4, configured **entirely in CSS**. There is no `tailwind.config.js`.

The comment at the top holds the four design rules. `@theme` defines the
tokens, named by **role**: `desk`, `sheet` and `well` are surfaces, `ink`,
`soft` and `quiet` are text from loudest to calmest, `pen` is what you press
and `marker` is the highlighter. Each color is a `light-dark()` pair, so dark mode follows the
device with no second stylesheet and no script.

`@layer components` defines the shared pieces: `.sheet`, `.card`, `.page`,
`.btn`, `.field`, `.segments`, `.chip`, `.mark`, `.panel`, `.dialog`. Being in a
layer means utilities win, which is why call sites can override with `!h-9`.

The springs (`--ease-spring`, `--ease-quick`) are sampled from a real spring
with `linear()`. Things you can drag use the live version in
`tool/lib/spring.ts`, because a CSS animation can't be caught halfway.

### Pages

| File | Notes |
|---|---|
| `DashboardPage.tsx` (158) | Cards due, weakness ranking, 7-day chart. Topics with no data are listed separately rather than shown as zero. Bars encode magnitude by **length only**, in one color, so they read the same for colorblind people. |
| `SubjectsPage.tsx` (157) / `SubjectPage.tsx` (203) | Near-identical CRUD. `T[] \| null` state distinguishes "not loaded" (skeleton) from "genuinely empty" (empty state). Deletes are optimistic with rollback. |
| `TopicPage.tsx` (299) | The workspace: five tabs. The tab lives in the address (`?tab=quizzes`), so Back from a quiz returns to the quizzes. A tab loads the first time you open it and then **stays mounted**, so it fetches once per visit. |
| `DocumentPage.tsx` (205) | The open tool's PDF view and panel, fed from the library. A source from the server is a passage, so `QuoteChecker` finds it in the open document and `PdfPane` marks it. Text files get the same treatment, and videos jump to the second. |
| `QuizPage.tsx` (406) | A four-mode state machine (`overview \| edit \| take \| result`) replacing a pile of booleans. Grading is server-side; the client only renders the result. |
| `ReviewPage.tsx` (179) | The SM-2 loop. Space flips, 1–4 rate, a swipe means Good or Again. The card leaves at once and comes back if the server didn't save the rating. |
| `SettingsPage.tsx` (137) | Profile, password, and deleting the account, which asks you to type your email. |
| `StatusPage.tsx` (52) | Public health page. |
| Auth pages (4) | All share `AuthShell`, so none of them is a dead end. |

### Components

| File | Notes |
|---|---|
| `QuickAdd.tsx` (311) | Global "add material" dialog using native `<dialog>`: free focus trap, Escape handling, top-layer stacking, no dependency. Chains create-subject → create-topic → upload in one flow. |
| `ComboBox.tsx` (173) | Generic `<T>` type-to-filter-or-create picker with full ARIA combobox semantics. The list is a `popover`, so the dialog around it can't clip it. Blur is handled on the wrapper with a `relatedTarget` containment check, the standard fix for "clicking an option closes the list first." The create row is a virtual last index, so keyboard nav is one flat index space. |
| `GenerateBar.tsx` (121) | Generation progress. No real percentage exists, so it names the stages of the actual pipeline rather than inventing a number. |
| `SourcesView.tsx` (40) | "Where does this come from?" Each passage links to `/documents/{id}?page={n}` in a new tab, so checking one never discards a quiz. `find.ts` hands the words to the new tab through local storage, which keeps them out of the address bar. |
| `ChatPanel.tsx` (185) | Shared by document chat and topic chat. The caller decides what a source link does: mark the page, seek the video, or open another file. |
| `Toast.tsx` (70) | Context + hook. The hook throws if the provider is missing, which is what makes the returned type non-nullable so call sites never write `toast?.success()`. The value is memoized: pages list it as an effect dependency, and a fresh object per toast made them load again. |
| `AuthShell.tsx` (35) | Shared frame for signed-out pages. |
| `icons.tsx` (167) | Hand-rolled inline SVG, `stroke="currentColor"` so icons inherit text colour. Zero third-party JS. |
| `Button`, `Field`, `EmptyState`, `Skeleton`, `PasswordInput` | Thin wrappers over the CSS component classes. |

---

## 5. Decisions worth defending

Things an interviewer might reasonably push on, and the actual reasoning.

**Why not store the weakness score?**
Because then it can be wrong. Computing at read time means no denormalized
counter to keep in sync and no staleness bug class. The cost is a heavier read,
paid down with `run_parallel`. If it ever stopped being fast enough, a
materialized view is the next step — but not before it's measured.

**Why 404 instead of 403 for someone else's resource?**
403 confirms the resource exists, which is itself a leak. 404 says nothing.

**Why is the citation check a set-containment test rather than asking the model
to behave?**
Because a model asked to cite its sources will sometimes invent citations too.
`set(cited) <= set(retrieved)` cannot be talked out of. It's the difference
between a prompt asking for grounding and a system enforcing it.

**Why was the AI approval queue removed?**
It shipped, then got measured: it was one click of friction on top of a pipeline
that already discarded ungrounded output. The gate moved from the human to the
pipeline, and what replaced it is evidence-after — `origin === "ai"` plus
clickable sources, and an honest "N rejected" count in the UI. Gate-before to
evidence-after is the more defensible design.

**Why hand-roll a 50-line cache instead of using TanStack Query?**
The app needed exactly two behaviours: serve fresh values, and invalidate on
write. TanStack Query is excellent and would be the right call at more surface
area, but this codebase deliberately hand-rolls small primitives (Toast,
ComboBox, the icon set) rather than adding dependencies. The line is drawn where
a library would replace more code than it adds.

**Why is registration enumerable when login and password reset aren't?**
Deliberate trade, documented at the call site. Hiding it means the signup form
can't say "that email is taken," which costs every honest user more than it
costs an attacker. So the leak is rate-limited to 3/hour rather than removed.
Removing it properly needs verified signup — a feature, not a patch.

**Why does an empty API key disable a feature instead of failing loudly?**
So a stranger can clone the repo and have a working app in two minutes. The AI
is the headline feature but not the whole product — without a Gemini key,
GroundWork is still a complete manual study tool with spaced repetition.

**Why does signing in with Google turn off an existing password?**
Signing up doesn't prove you own an address. Someone could register yours, wait
for you to arrive through Google, and read what you upload with the password they
picked. Google does prove it, for Gmail and Workspace addresses. So the owner
keeps the account, and the old password and its sessions end. For any other
address Google can't vouch for the mailbox, and we ask for the password.

### Known limitations, stated plainly

- **Scanned PDFs are unsupported.** No OCR — detected and rejected with a clear
  message rather than producing an empty document.
- **YouTube ingestion fails on cloud hosting.** YouTube blocks cloud-provider IP
  ranges. It works when self-hosted; the deployed app says so instead of failing
  mysteriously.
- **Password reset email needs a Resend key in production.** Render blocks
  outbound SMTP (ports 25/465/587), so the server sends over HTTPS once
  `RESEND_API_KEY` and `MAIL_FROM` are set.
- **Render's free tier cold-starts** after ~15 minutes idle — the first request
  can take 30–60 seconds.
- **Gemini's free tier returns 503 under load.** Handled with backoff and an
  honest message rather than a generic error.
- **`.txt` and `.md` files have no real pages** — everything is page 1, so their
  citations are less precise than PDF ones.
