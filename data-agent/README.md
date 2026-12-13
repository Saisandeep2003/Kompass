# Kompass admissions data agent

An LLM agent collects master's admission requirements from official university sources. Small local tools do the parts an LLM must not be trusted with: polite fetching, file storage, database writes and the evidence checks.

```
data-agent/
├── AGENT_PROMPT.md            system prompt for the agent
├── supabase/0001_ingest.sql   ingest schema, DB guard trigger, private "sources" bucket
├── tools/
│   ├── fetch-store.mjs        robots.txt, 1 req/s per host, contact User-Agent, sha256, Storage upload, PDF/HTML → text
│   ├── ingest.mjs             validated writes: institution, programme, pass, final, review
│   ├── verify.mjs             quote-found check, range checks, pass-1 vs pass-2 agreement
│   ├── work-unit.mjs          creates work units (minimal orchestrator) and files run reports
│   ├── queue.mjs              file queue shared by the agent terminals (work/queue/)
│   ├── agent-worker.mjs       one agent role per terminal: main, collector or verifier
│   ├── migrate.mjs            brings the app tables and the ingest schema up to date (run by agents.sh)
│   ├── seed-institutions.mjs  checks the app's university list (Postgres) or loads universities.json (local mode)
│   └── lib.mjs                shared helpers
├── .env.example
└── package.json
```

## Three ways to store the data

| | Local trial | Your own Postgres | Supabase |
|---|---|---|---|
| Turned on by | `DATABASE_URL` empty | `DATABASE_URL` set | `DATABASE_URL` + `SUPABASE_URL` + `SUPABASE_SECRET_KEY` set |
| Rows | JSON files in `local-ingest/` (same shape as the tables) | `ingest` schema | `ingest` schema |
| Source files | `local-ingest/sources/` | on disk in `~/.kompass-agent/sources/` | Storage bucket `sources`, plus that local copy |
| Verified guard | same rule, applied by `ingest.mjs final` | the same rule, also enforced by a database trigger | the same rule, also enforced by a database trigger |

`supabase/0001_ingest.sql` installs on any Postgres 14+. The Supabase-only parts (client-role grants and the Storage bucket) are skipped automatically where those don't exist. Verified programmes, with all their requirements, are in the view `ingest.v_verified_programmes`.

**One university list.** The agent does not keep its own copy of the universities: `ingest.programmes`, `ingest.sources` and `ingest.review_queue` point at the app's `public.universities`. `ingest.institutions` is a read-only view over that table, with the column names the tools use. The only agent-owned university data, its listing status (`no_masters`, `needs_review`) and Hochschulkompass link, is in `ingest.institution_status`. `ingest.mjs institution` never adds or edits a university: one the app does not know becomes a review item (`unknown_institution`), and a name or website that differs from the app's becomes `institution_details_differ`.

## Setup

1. Install Node 20+, then run `cd data-agent && npm install`.
2. If you have no `.env` yet, run `cp .env.example .env`. If you already have one, add the variables from `.env.example` that it lacks. `KOMPASS_CONTACT` is optional.
3. **For a local trial, stop here.** For your own Postgres:
   1. Put `DATABASE_URL` in `.env`, plus `PGSSLMODE=disable` for a local server without TLS. Run `npm install` in `../backend` too.
   2. Run `node tools/migrate.mjs` (or `./agents.sh migrate`). It brings the app's tables up to date first, because the agent uses the app's university list, then applies every `supabase/NNNN_*.sql` not yet recorded in `ingest.schema_migrations`, each in one transaction. Run it any time: it only applies what is missing. `--status` shows what is pending without changing anything. `./agents.sh start` and `./agents.sh windows` run it automatically and refuse to start if it fails.
   3. Schema changes go in a **new** numbered file (`0004_….sql`). A file that was already applied is never run again; if it is edited afterwards, the runner warns.
   4. Later, for Supabase, also set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, so source files are uploaded to Storage too.

## First run (the Kompass app does not need to be running)

The agent collects the data itself from university websites. You only give it a starting list and one work unit at a time.

```bash
# 1. Starting list. Postgres: confirms the app's 213 universities are there (nothing is copied).
#    Local mode: loads backend/data/universities.json.
node tools/seed-institutions.mjs

# 2. Ask the agent to list one university's English-taught master's programmes
node tools/work-unit.mjs new programmes --institution technical-university-of-munich --language en
#    → paste the printed JSON into the agent, together with AGENT_PROMPT.md

# 3. Then collect the requirements, one programme per run
node tools/work-unit.mjs next requirements --institution technical-university-of-munich
```

The agent then runs `fetch-store` → `ingest pass` (×2, the second in a fresh sub-agent) → `verify` → (`ingest pass` 3) → `ingest final` → `work-unit finish`.

## Promote verified programmes to the app

Programmes reach the Kompass app only once they are `verified`. Run the backend against the same Postgres database the agent writes to (`DATABASE_URL` in `backend/.env`, Supabase or plain Postgres), then:

```bash
cd backend && npm run ingest:promote
```

This reads `ingest.v_verified_programmes` and upserts each programme into the app's `programs` table (`source = 'agent'`). If a curated seed programme has the same university and name, the agent row replaces it. Only `stated` values are used, and nothing is deleted. Admins can also run it from `/admin` (action `promote`).

## Input files for `ingest.mjs`

| Command | Shape |
|---|---|
| `institution` | `{slug, name_de, name_en?, type, sponsorship, federal_state, city?, website, hochschulkompass_url?, status?, run_id?}` or an array |
| `programme` | `{institution_slug, slug, name_original, name_en?, degree, kind?, languages[], duration_semesters?, programme_ects?, programme_url?, status?, run_id?}` or an array |
| `pass` | `{programme_id, run_id, pass: 1\|2\|3, fields:[{field, status, value, note?, evidence:[{source_sha256, quote, locator?, quote_translation_en?}]}]}`. Passes 1 and 2 must contain all 19 fields. |
| `final` | `{programme_id, run_id, confidence, next_check_at?, fields:[{field, status, value, note?}]}`. The tool sets `verified` or `needs_review`. |
| `review` | `{programme_id?, institution_slug?, field?, reason, details?}` |

## What was tested

The tools were run end to end against a fake university site, a fake Storage server and an embedded Postgres loaded with `0001_ingest.sql`, in both modes. The tests confirmed:
- A robots.txt-disallowed URL was refused.
- Requests to the same host were spaced about a second apart.
- The User-Agent carried the contact address.
- PDF text was kept with page markers.
- A made-up quote was dropped by the quote check.
- A disagreement between passes and an impossible IELTS 6.3 were flagged.
- The programme reached `verified` only after adjudication.
- The database trigger refused a direct `verified` insert.
- A `conflict` field kept the programme in `needs_review`.

## Run it with Claude Code (main agent + subagents)

`data-agent/.claude/` sets this folder up as a Claude Code project:

| File | Role |
|---|---|
| `.claude/commands/kompass-run.md` | The main agent: runs one work unit through the steps below and lets the code checks decide |
| `.claude/agents/kompass-collector.md` | Finds and saves official sources, records pass 1 (Sonnet) |
| `.claude/agents/kompass-verifier.md` | Blind pass 2 from the same saved sources, plus the missing-source check (Opus) |
| `.claude/agents/kompass-adjudicator.md` | Settles disputed fields as pass 3 (Opus) |
| `.claude/settings.json` | Allows only the `node tools/...` commands, web search and the `work/` folder; blocks WebFetch, `.env` and the pass tables |

**Interactive (good for the pilot):**

```bash
cd data-agent                      # open Claude Code in THIS folder so .claude/ and .env are found
node tools/seed-institutions.mjs
claude
> /kompass-run <paste the JSON from: node tools/work-unit.mjs new programmes --institution technical-university-of-munich --language en>
> /kompass-run <paste the JSON from: node tools/work-unit.mjs next requirements --institution technical-university-of-munich>
```

**Unattended (one `claude -p` session per unit, nothing prompts):**

```bash
./run-claude-code.sh programmes   technical-university-of-munich
BUDGET=5 MAX_UNITS=20 ./run-claude-code.sh requirements technical-university-of-munich
```

Each unit's JSON result, including `total_cost_usd`, is appended to `work/claude-runs.jsonl`.

### All universities, in the background

```bash
./agents.sh windows        # macOS: three Terminal windows (main --all, collector, verifier), each showing its agent live
./agents.sh start          # or: the same three as hidden background processes, restarted if they crash, logs in work/logs/
./agents.sh status         # workers alive? + universities/programmes by status, open review items, queue
./agents.sh stop           # graceful: jobs in progress go back to their queues
```

`main --all` keeps `QUEUE_TARGET` jobs (default 6) waiting: programmes of already-listed universities first, then the next university's listing. Universities with no agreed programmes are marked `no_masters` or `needs_review`. A Claude usage limit puts the job back and pauses the worker for `LIMIT_PAUSE_MINUTES` (default 30) instead of failing it. `COLLECTORS=2 ./agents.sh start` runs two Collectors.

The app should read only `ingest.v_verified_programmes`. Anything uncertain stays out of it.

### One agent per terminal

Run each agent in its own terminal. They hand jobs to each other through a queue of JSON files in `work/queue/`: `collect/` → `verify/` → `check/` → `done/`, `needs_review/` or `failed/`. Each step is a headless Claude Code session (`claude -p --agent <name>`) that gets only its own role's tools.

| Terminal | Command | What it does |
|---|---|---|
| 1 · main | `node tools/agent-worker.mjs main --institution technical-university-of-munich --language en` | Queues the university, then takes jobs from `check/`: runs `verify.mjs`, calls the Adjudicator for disputed fields, writes the final result (code decides) |
| 2 · collector | `node tools/agent-worker.mjs collector` | Takes jobs from `collect/`: saves sources and records pass 1 → `verify/` |
| 3 · verifier | `node tools/agent-worker.mjs verifier` | Takes jobs from `verify/`: blind pass 2 → `check/`, or back to `collect/` once if it found a missing official source |
| any | `node tools/queue.mjs status` | Jobs per stage |

- A university with no programmes yet starts with a listing job. Both agents list its programmes; the ones both found are recorded and queued automatically, and the rest go to the review queue.
- **Ctrl-C** stops a terminal and puts its current job back in the queue. A job that fails 3 times moves to `failed/`. `node tools/queue.mjs recover` puts jobs back from a terminal that crashed.
- Settings come from environment variables: `BUDGET_USD` (per agent run, default 5), `POLL_SECONDS` (default 10), `AGENT_TIMEOUT_MINUTES` (default 45) and `CLAUDE_BIN` (default `claude`).
- The workers pass each agent its allowed and denied tools on the command line, so they work even before you trust the folder in Claude Code. The interactive `/kompass-run` relies on `.claude/settings.json`, which Claude Code applies only after you accept the folder-trust prompt the first time you run `claude` in `data-agent/`.

**Limits compared with a code orchestrator:** here the main agent is Claude following `/kompass-run`, and the Verifier's blindness is enforced by its instructions plus the deny rules, not by the tools themselves. The final word still belongs to code: `verify.mjs`, `ingest.mjs final` and the database guard. Use this for the pilot and small batches. For all 213 universities with parallel workers, use a code orchestrator over the same tools.

## Known limits

- Pages that render their content with JavaScript, and scanned PDFs, produce little text. The tool warns, and the agent must find another official source.
- The throttle works per machine, not across several machines.
- Local-mode JSON is not imported into Supabase automatically yet.
