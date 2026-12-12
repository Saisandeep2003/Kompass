# Kompass: German master's admissions

Students upload their documents (IELTS, transcripts and so on). Kompass works out their ECTS and German grade, matches them against German master's programmes, shows the gaps, and answers questions through an AI assistant.

```
Kompass/
├── backend/     Hono + Drizzle API (port 4000): auth, uploads, parsing, matching, AI, Notion sync
├── frontend/    Next.js 15 UI (port 3000): proxies /api/* to the backend
├── data-agent/  Agent prompt + tools that collect and verify admission requirements (see its README)
└── docs/        Flowcharts of the current app and the deployment/data plan (open docs/diagrams/index.html)
```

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
