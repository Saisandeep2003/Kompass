-- Kompass data agent, migration 2: link runs to the sources they used.
-- A source page (e.g. one admission regulation covering many programmes) is stored once, but several
-- runs can use it. This table records every (run, source) pair, so each programme keeps all its sources.
-- Safe to run more than once.  psql "$DATABASE_URL" -f supabase/0002_run_sources.sql

create table if not exists ingest.run_sources (
  run_id     uuid not null references ingest.runs(id),
  source_id  uuid not null references ingest.sources(id),
  linked_at  timestamptz not null default now(),
  primary key (run_id, source_id)
);
create index if not exists run_sources_source_idx on ingest.run_sources (source_id);

-- Backfill from the run that first saved each source.
insert into ingest.run_sources (run_id, source_id, linked_at)
select run_id, id, fetched_at from ingest.sources where run_id is not null
on conflict do nothing;

alter table ingest.run_sources enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table ingest.run_sources from anon, authenticated';
  end if;
end $$;
