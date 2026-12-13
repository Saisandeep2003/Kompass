-- Kompass data agent, migration 3: use the app's university list instead of a copy.
-- Before: ingest.institutions duplicated public.universities (same 213 universities, same slugs).
-- After:  agent rows point at public.universities(id) directly. ingest.institutions becomes a read-only
--         VIEW over public.universities with the column names the agent tools already use, and the
--         only agent-owned university data (listing status, Hochschulkompass link) lives in
--         ingest.institution_status, one row per university that has any.
-- Needs the app tables first. Applied by: node tools/migrate.mjs (one transaction). Safe to run more than once.
-- By hand: psql "$DATABASE_URL" -1 -f supabase/0003_use_app_universities.sql

do $$ begin
  if to_regclass('public.universities') is null then
    raise exception 'public.universities not found: run the app migrations first (cd backend && npm run db:migrate)';
  end if;
end $$;

create table if not exists ingest.institution_status (
  university_id        uuid primary key references public.universities(id) on delete cascade,
  status               text not null default 'active' check (status in ('active','no_masters','closed','needs_review')),
  hochschulkompass_url text,
  verified_at          timestamptz,
  run_id               uuid references ingest.runs(id),
  updated_at           timestamptz not null default now()
);

-- Upgrade a database that still has the old ingest.institutions TABLE.
do $$
declare missing text;
begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'ingest' and c.relname = 'institutions' and c.relkind = 'r') then

    select string_agg(i.slug, ', ') into missing
    from ingest.institutions i left join public.universities u on u.slug = i.slug
    where u.id is null;
    if missing is not null then
      raise exception 'these agent institutions are not in public.universities, add them to the app first: %', missing;
    end if;

    -- Keep the agent-only data (status, Hochschulkompass link, verification) where it is not the default.
    insert into ingest.institution_status (university_id, status, hochschulkompass_url, verified_at, run_id, updated_at)
    select u.id, i.status, i.hochschulkompass_url, i.verified_at, i.run_id, i.updated_at
    from ingest.institutions i join public.universities u on u.slug = i.slug
    where i.status <> 'active' or i.hochschulkompass_url is not null or i.verified_at is not null or i.run_id is not null
    on conflict (university_id) do nothing;

    drop view if exists ingest.v_verified_programmes;
    alter table ingest.sources      drop constraint if exists sources_institution_id_fkey;
    alter table ingest.programmes   drop constraint if exists programmes_institution_id_fkey;
    alter table ingest.review_queue drop constraint if exists review_queue_institution_id_fkey;

    -- Re-point every reference from the copy's id to the app's id (matched by slug).
    update ingest.sources s      set institution_id = u.id from ingest.institutions i join public.universities u on u.slug = i.slug where s.institution_id = i.id;
    update ingest.programmes p   set institution_id = u.id from ingest.institutions i join public.universities u on u.slug = i.slug where p.institution_id = i.id;
    update ingest.review_queue r set institution_id = u.id from ingest.institutions i join public.universities u on u.slug = i.slug where r.institution_id = i.id;

    drop table ingest.institutions;
  end if;
end $$;

-- Foreign keys to the app's universities (added only if missing).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sources_institution_id_fkey') then
    alter table ingest.sources add constraint sources_institution_id_fkey foreign key (institution_id) references public.universities(id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'programmes_institution_id_fkey') then
    alter table ingest.programmes add constraint programmes_institution_id_fkey foreign key (institution_id) references public.universities(id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'review_queue_institution_id_fkey') then
    alter table ingest.review_queue add constraint review_queue_institution_id_fkey foreign key (institution_id) references public.universities(id);
  end if;
end $$;

-- Read-only view with the column names the agent tools use. Stores nothing.
create or replace view ingest.institutions as
select u.id,
       u.slug,
       u.name          as name_de,
       nullif(u.english_name, '') as name_en,
       case u.type when 'University' then 'university'
                   when 'Technical University' then 'university'
                   when 'University of Applied Sciences' then 'university_of_applied_sciences'
                   when 'Art & Music' then 'art_music'
                   else 'other' end as type,
       lower(u.sponsor) as sponsorship,
       u.state          as federal_state,
       nullif(u.city, '') as city,
       u.website,
       st.hochschulkompass_url,
       coalesce(st.status, 'active') as status,
       st.verified_at,
       st.run_id,
       greatest(u.updated_at, st.updated_at) as updated_at
from public.universities u
left join ingest.institution_status st on st.university_id = u.id;

create or replace view ingest.v_verified_programmes as
select p.*, u.slug as institution_slug, u.name as institution_name,
       jsonb_object_agg(q.field, jsonb_build_object('value', q.value, 'status', q.status)) as requirements
from ingest.programmes p
join public.universities u on u.id = p.institution_id
join ingest.requirements q on q.programme_id = p.id
where p.status = 'verified'
group by p.id, u.slug, u.name;

alter table ingest.institution_status enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table ingest.institution_status from anon, authenticated';
    execute 'revoke all on table ingest.institutions from anon, authenticated';
  end if;
end $$;
