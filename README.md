# Kompass: German master's admissions

Students upload their documents (IELTS, transcripts and so on). Kompass works out their ECTS and German grade, matches them against German master's programmes, shows the gaps, and answers questions through an AI assistant.

```
Kompass/
├── backend/     Hono + Drizzle API (port 4000): auth, uploads, parsing, matching, AI, Notion sync
├── frontend/    Next.js 15 UI (port 3000): proxies /api/* to the backend
├── data-agent/  Agent prompt + tools that collect and verify admission requirements (see its README)
└── docs/        Flowcharts of the current app and the deployment/data plan (open docs/diagrams/index.html)
```

## Flowcharts

Click any diagram to open its interactive version (zoom, hover for details, click through between diagrams). The interactive pages are served by GitHub Pages from `docs/`.

### Target deployment (plan)
<a href="https://saisandeep2003.github.io/Kompass/diagrams/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/images/deployment-plan-dark.svg">
    <img alt="Kompass target deployment: Vercel frontend and Hono API, Supabase Postgres and Storage, data agent, Claude and Notion" src="docs/diagrams/images/deployment-plan-light.svg" width="100%">
  </picture>
</a>

### Current app flow
<a href="https://saisandeep2003.github.io/Kompass/diagrams/app-flow.html">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/images/app-flow-dark.svg">
    <img alt="Kompass app flow: sign up, upload documents, extract, review, profile, match engine, insights, dashboard, shortlist and AI assistant" src="docs/diagrams/images/app-flow-light.svg" width="100%">
  </picture>
</a>

### Admissions data pipeline (plan)
<a href="https://saisandeep2003.github.io/Kompass/diagrams/data-pipeline.html">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/images/data-pipeline-dark.svg">
    <img alt="Admissions data pipeline: discovery, work queue, fetch official sources, two extraction passes, automated checks, adjudication, human review, verified requirements, app tables" src="docs/diagrams/images/data-pipeline-light.svg" width="100%">
  </picture>
</a>

## Database tables

Both databases run on Postgres: the app tables (`backend/src/db/schema.ts`) and the data agent's `ingest` schema (`data-agent/supabase/0001_ingest.sql`).

### How data moves through the tables
<a href="https://saisandeep2003.github.io/Kompass/diagrams/tables-flow.html">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/images/tables-flow-dark.svg">
    <img alt="Which tables each student action and each data-agent step writes or reads, and the planned promotion from ingest.requirements into programs" src="docs/diagrams/images/tables-flow-light.svg" width="100%">
  </picture>
</a>

### App database (every column)
<a href="https://saisandeep2003.github.io/Kompass/diagrams/app-erd.html">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/images/app-erd-dark.svg">
    <img alt="App database ERD: users, sessions, profiles, courses, documents, applications, chat_messages, universities, programs" src="docs/diagrams/images/app-erd-light.svg" width="100%">
  </picture>
</a>

### Data agent ingest database (every column)
<a href="https://saisandeep2003.github.io/Kompass/diagrams/ingest-erd.html">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/images/ingest-erd-dark.svg">
    <img alt="Ingest schema ERD: runs, institutions, programmes, sources, evidence, extractions, requirements, fields, review_queue" src="docs/diagrams/images/ingest-erd-light.svg" width="100%">
  </picture>
</a>

`backend/FILES.md` and `frontend/FILES.md` give a one-line purpose for every file.

## Run locally

```bash
# 1. Backend (uses embedded PGlite, so no database install is needed)
cd backend
cp .env.example .env          # set SESSION_SECRET to any long random string
npm install
npm run dev                   # http://localhost:4000

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env.local    # BACKEND_URL=http://localhost:4000
npm install
npm run dev                   # http://localhost:3000
```

## Run with Docker (Postgres included)

```bash
echo "SESSION_SECRET=$(openssl rand -hex 32)" > .env
docker compose up --build     # open http://localhost:3000
```

## Optional features
| Variable (backend) | Enables |
|---|---|
| `ANTHROPIC_API_KEY` | Claude-powered document extraction and assistant. Rule-based fallbacks run without it. |
| `NOTION_TOKEN`, `NOTION_DATA_SOURCE_ID` | Two-way sync with the Notion university table. |
| `ADMIN_EMAILS` | Comma-separated emails that can open `/admin`. |

## Checks
```bash
cd backend  && npm test && npm run build
cd frontend && npm run lint && npm run build
```

## Working together
- Branch from `main`, open a pull request, and ask a collaborator to review before merging.
- Never commit `.env` files or keys; only `.env.example` files belong in the repo.
- After changing `backend/src/domain/`, run `npm run sync:domain` in `frontend/` so both copies stay in step.
