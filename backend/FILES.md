# Backend: what each file does

Hono API on Node, with Drizzle ORM over PGlite (embedded) or Postgres. It listens on port 4000.

## Root
| File | Purpose |
|---|---|
| `package.json` | Dependencies and scripts: dev, build, start, test, database, portal and Notion jobs. |
| `tsconfig.json` | TypeScript compiler settings (ESM, strict). |
| `drizzle.config.ts` | Drizzle Kit config: where the schema lives and where migrations go. |
| `vitest.config.ts` | Test runner config. Runs serially with a 60 s timeout. |
| `Dockerfile` | Production image: builds, prunes dev dependencies, serves on port 4000 with a healthcheck. |
| `.env.example` | Every environment variable the server reads, with safe defaults. |
| `.gitignore` | Keeps node_modules, build output, local DB and uploads out of git. |

## drizzle/
| File | Purpose |
|---|---|
| `0000_init.sql` | First SQL migration: creates all tables and indexes. |
| `0001_promote_ingest.sql` | Adds `source`, `ingest_programme_id` and `verified_at` to programs, and turns on row-level security for every table (Supabase Data API safety). |
| `meta/_journal.json` | Drizzle's ordered list of applied migrations. |
| `meta/0000_snapshot.json` | Schema snapshot Drizzle diffs against to generate the next migration. |

## data/
| File | Purpose |
|---|---|
| `build_universities.py` | Generates `universities.json` (213 German universities with admission-page links). |
| `universities.json` | The university catalogue that is seeded into the database. |
| `programs.ts` | Curated master's programmes with ECTS, grade, language and area requirements. |

## src/
| File | Purpose |
|---|---|
| `index.ts` | Entry point: connects the DB, runs migrations and the seed, starts the HTTP server, handles shutdown. |
| `app.ts` | Builds the Hono app: security headers, logging, origin check, and every `/api/*` route. |
| `config.ts` | Reads and validates environment variables into one typed `config` object. |

### src/db/
| File | Purpose |
|---|---|
| `schema.ts` | Drizzle table definitions: users, sessions, profiles, courses, documents, applications, chats, universities, programmes. |
| `client.ts` | Lazily opens one DB connection: PGlite by default, Postgres when `DATABASE_URL` is set. |
| `migrate.ts` | Applies pending migrations at boot and seeds the catalogue if it is empty. |
| `seed.ts` | Upserts universities and programmes from `data/` into the database. |

### src/domain/ (pure logic with no I/O; shared with the frontend)
| File | Purpose |
|---|---|
| `academics.ts` | Converts credits to ECTS and grades to the German scale (modified Bavarian formula). |
| `areas.ts` | Regex classifier that sorts course titles into 14 subject areas. |
| `facts.ts` | Fixed admission facts: blocked-account amount, APS countries, tuition rules, test thresholds. |
| `matching.ts` | `evaluate()` scores an applicant against a programme as strong, eligible, gaps or unlikely. |
| `insights.ts` | Combines all matches into the gap summary and a ranked list of next actions. |
| `parsers.ts` | Pulls scores and courses out of IELTS, TOEFL, GRE, APS, German certificates and transcripts. |

### src/http/
| File | Purpose |
|---|---|
| `errors.ts` | `HttpError` type, global error handler (Zod errors become 422), JSON body parser. |
| `middleware.ts` | Same-origin check, `requireUser` and `requireAdmin` guards, rate limiter, client IP helper. |

### src/routes/
| File | Purpose |
|---|---|
| `health.ts` | `GET /api/health` liveness and DB check. |
| `auth.ts` | Register, log in, log out and `GET /me`. |
| `workspace.ts` | `GET /api/workspace` returns the user's whole dashboard state in one call. |
| `profile.ts` | `PUT /api/profile` updates academic background, scores and preferences. |
| `documents.ts` | Upload, download, re-extract, delete, and apply a document's extracted data to the profile. |
| `applications.ts` | Shortlist programmes and track application status and notes. |
| `assistant.ts` | AI assistant: chat history, streaming replies, clear history. |
| `account.ts` | GDPR data export and account deletion. |
| `universities.ts` | Public catalogue: list, stats and per-university detail. |
| `admin.ts` | Admin only: portal-change report, trigger a portal check, Notion sync or promotion of agent-verified programmes. |

### src/services/
| File | Purpose |
|---|---|
| `auth.ts` | bcrypt password hashing, JWT sessions backed by the `sessions` table, revocation. |
| `storage.ts` | Saves, reads and deletes uploaded files on disk under `UPLOAD_DIR`. |
| `extract.ts` | Reads PDF or image text and runs the parsers (or Claude) to extract structured data. |
| `ai.ts` | Thin Anthropic client wrapper. It is turned off when `ANTHROPIC_API_KEY` is missing. |
| `assistant.ts` | Builds the assistant prompt from the workspace; gives rule-based answers when offline. |
| `workspace.ts` | Loads the profile, courses, documents and matches, with a cached catalogue. |
| `portals.ts` | Fetches admission pages, hashes their visible text and flags changes. |
| `notion.ts` | Two-way sync between the university table and the Notion database. |
| `promote.ts` | Copies programmes the data agent verified (`ingest.v_verified_programmes`) into `programs`, mapping each field onto the matching model. |

## scripts/
| File | Purpose |
|---|---|
| `migrate.ts` | CLI: apply migrations (`npm run db:migrate`). |
| `seed.ts` | CLI: re-seed the catalogue (`npm run db:seed`). |
| `check-portals.ts` | CLI and cron: check every admission page for changes (`npm run portals:check`). |
| `notion-sync.ts` | CLI and cron: push or pull universities to and from Notion (`npm run notion:sync`). |
| `promote-ingest.ts` | CLI: promote agent-verified programmes into the app catalogue (`npm run ingest:promote`). |

## tests/
| File | Purpose |
|---|---|
| `domain.test.ts` | Unit tests for ECTS, grade conversion, classifier, parsers and matching. |
| `promote.test.ts` | Mapping of agent data onto the matching model, and the promotion upsert on an in-memory DB. |
| `api.test.ts` | End-to-end API flow on an in-memory DB: register, upload, apply, match, shortlist, chat, log out. |
| `fixtures/sample-ielts.pdf` | Sample IELTS report used by the tests. |
| `fixtures/sample-transcript.pdf` | Sample bachelor's transcript used by the tests. |
