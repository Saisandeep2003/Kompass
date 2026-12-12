-- Kompass admissions data agent: staging schema. Works on plain Postgres 14+ and on Supabase.
-- Apply with:  psql "$DATABASE_URL" -f supabase/0001_ingest.sql   (or paste into Supabase's SQL editor)
-- The agent writes ONLY here. Data reaches the app's public tables through a reviewed
-- promotion step, never directly.

create schema if not exists ingest;

-- On Supabase: never expose the ingest schema through the Data API (no grants to client roles).
-- On plain Postgres these roles do not exist and this block does nothing.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on schema ingest from anon, authenticated';
  end if;
end $$;

create table ingest.runs (
  id            uuid primary key default gen_random_uuid(),
  mode          text not null check (mode in ('census','programmes','requirements','reverify')),
  unit          jsonb not null,
  agent_version text not null,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  report        jsonb
);

create table ingest.institutions (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  name_de          text not null,
  name_en          text,
  type             text not null check (type in ('university','university_of_applied_sciences','art_music','theology','administrative','other')),
  sponsorship      text not null check (sponsorship in ('public','private','church')),
  federal_state    text not null,
  city             text,
  website          text not null,
  hochschulkompass_url text,
  status           text not null default 'active' check (status in ('active','no_masters','closed','needs_review')),
  verified_at      timestamptz,
  run_id           uuid references ingest.runs(id),
  updated_at       timestamptz not null default now()
);

create table ingest.sources (
  id             uuid primary key default gen_random_uuid(),
  url            text not null,
  final_url      text,
  kind           text not null check (kind in ('statute','statute_amendment','programme_page','application_page','international_office','aggregator','uni_assist','other')),
  institution_id uuid references ingest.institutions(id),
  title          text,
  language       text,
  document_date  date,
  valid_from     date,
  fetched_at     timestamptz not null default now(),
  http_status    int,
  sha256         text not null,
  storage_path   text not null,          -- sources/<sha256>.<ext>
  text_path      text not null,          -- sources/<sha256>.txt
  run_id         uuid references ingest.runs(id),
  unique (url, sha256)
);
create index on ingest.sources (sha256);

create table ingest.programmes (
  id               uuid primary key default gen_random_uuid(),
  institution_id   uuid not null references ingest.institutions(id),
  slug             text not null,
  name_original    text not null,
  name_en          text,
  degree           text not null,        -- M.Sc., M.A., M.Eng., LL.M., MBA, ...
  kind             text check (kind in ('consecutive','continuing','part_time','distance')),
  languages        text[] not null default '{}',
  duration_semesters int,
  programme_ects   int,
  programme_url    text,
  status           text not null default 'draft' check (status in ('draft','verified','needs_review','discontinued','rejected')),
  confidence       text check (confidence in ('high','medium','low')),
  verified_at      timestamptz,
  next_check_at    timestamptz,
  run_id           uuid references ingest.runs(id),
  updated_at       timestamptz not null default now(),
  unique (institution_id, slug)
);
create index on ingest.programmes (status);
create index on ingest.programmes (next_check_at);

-- The controlled list of requirement fields (matches the table in AGENT_PROMPT.md).
create table ingest.fields (name text primary key);
insert into ingest.fields(name) values
  ('language_of_instruction'),('intakes'),('degree_required'),('min_ects_total'),('ects_by_area'),
  ('min_grade'),('english_requirement'),('german_requirement'),('standardized_tests'),
  ('aptitude_procedure'),('admission_restricted'),('work_experience'),('documents_required'),
  ('application_portal'),('vpd_required'),('aps_required'),('deadlines'),('tuition_non_eu'),
  ('semester_contribution');

-- Raw output of every extraction pass (1, 2, 3 = adjudication). Append-only.
create table ingest.extractions (
  id            uuid primary key default gen_random_uuid(),
  programme_id  uuid not null references ingest.programmes(id),
  field         text not null references ingest.fields(name),
  pass          smallint not null check (pass in (1,2,3)),
  value         jsonb,
  status        text not null check (status in ('stated','not_stated','not_applicable','ambiguous','conflict')),
  note          text,
  run_id        uuid not null references ingest.runs(id),
  created_at    timestamptz not null default now()
);
create index on ingest.extractions (programme_id, field);

-- Final resolved value per programme and field.
create table ingest.requirements (
  programme_id  uuid not null references ingest.programmes(id),
  field         text not null references ingest.fields(name),
  value         jsonb,
  status        text not null check (status in ('stated','not_stated','not_applicable','ambiguous','conflict')),
  note          text,
  verified_at   timestamptz,
  run_id        uuid not null references ingest.runs(id),
  primary key (programme_id, field),
  -- a stated value must have a value; not_stated must not
  check ((status = 'stated' and value is not null) or (status = 'not_stated' and value is null) or status in ('not_applicable','ambiguous','conflict'))
);

-- Verbatim proof for each value.
create table ingest.evidence (
  id                   uuid primary key default gen_random_uuid(),
  programme_id         uuid not null references ingest.programmes(id),
  field                text not null references ingest.fields(name),
  extraction_id        uuid references ingest.extractions(id),
  source_id            uuid not null references ingest.sources(id),
  locator              text,
  quote                text not null check (length(quote) between 3 and 400),
  quote_translation_en text,
  quote_found          boolean not null default false,   -- set by the automated string-match check
  created_at           timestamptz not null default now()
);
create index on ingest.evidence (programme_id, field);

create table ingest.review_queue (
  id            uuid primary key default gen_random_uuid(),
  programme_id  uuid references ingest.programmes(id),
  institution_id uuid references ingest.institutions(id),
  field         text references ingest.fields(name),
  reason        text not null,   -- pass_disagreement, conflict, possible_amendment, value_changed, listed_only_on_aggregator, ...
  details       jsonb,
  status        text not null default 'open' check (status in ('open','resolved','wont_fix')),
  resolution    jsonb,
  resolved_by   text,
  resolved_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index on ingest.review_queue (status);

-- Guard: a programme cannot be 'verified' while any field lacks proof or has an open review item.
create or replace function ingest.assert_verifiable() returns trigger language plpgsql as $$
begin
  if new.status = 'verified' then
    if exists (select 1 from ingest.review_queue r where r.programme_id = new.id and r.status = 'open') then
      raise exception 'programme % has open review items', new.id;
    end if;
    if exists (
      select 1 from ingest.requirements q
      where q.programme_id = new.id
        and (q.status in ('ambiguous','conflict')
             or (q.status = 'stated' and not exists (
                   select 1 from ingest.evidence e
                   where e.programme_id = q.programme_id and e.field = q.field and e.quote_found)))
    ) then
      raise exception 'programme % has unproven or unresolved fields', new.id;
    end if;
    if (select count(*) from ingest.requirements q where q.programme_id = new.id)
       < (select count(*) from ingest.fields) then
      raise exception 'programme % is missing fields', new.id;
    end if;
  end if;
  return new;
end $$;

create trigger programmes_verifiable
  before insert or update of status on ingest.programmes
  for each row execute function ingest.assert_verifiable();

-- Ready-to-promote view for the app.
create or replace view ingest.v_verified_programmes as
select p.*, i.slug as institution_slug, i.name_de as institution_name,
       jsonb_object_agg(q.field, jsonb_build_object('value', q.value, 'status', q.status)) as requirements
from ingest.programmes p
join ingest.institutions i on i.id = p.institution_id
join ingest.requirements q on q.programme_id = p.id
where p.status = 'verified'
group by p.id, i.slug, i.name_de;

-- Row Level Security on, with no policies: only the service role / direct DB connection can read or write.
do $$ declare t text; supa boolean := exists (select 1 from pg_roles where rolname = 'anon')
                                     and exists (select 1 from pg_roles where rolname = 'authenticated'); begin
  for t in select tablename from pg_tables where schemaname = 'ingest' loop
    execute format('alter table ingest.%I enable row level security', t);
    if supa then execute format('revoke all on table ingest.%I from anon, authenticated', t); end if;
  end loop;
end $$;

-- Supabase only: a private bucket for source snapshots (raw files + extracted text).
-- On plain Postgres the snapshots stay on disk in ~/.kompass-agent/sources/.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    execute $q$insert into storage.buckets (id, name, public) values ('sources', 'sources', false) on conflict (id) do nothing$q$;
  end if;
end $$;
