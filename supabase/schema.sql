create schema if not exists extensions;
create extension if not exists vector with schema extensions;
set search_path = public, extensions;

create table if not exists public.meetings (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade,
    title text not null,
    file_path text not null,
    duration_seconds double precision not null default 0,
    speakers text[] not null default '{}',
    summary text not null default '',
    decisions jsonb not null default '[]'::jsonb,
    action_items jsonb not null default '[]'::jsonb,
    topics jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.meetings
    add column if not exists user_id uuid references auth.users(id) on delete cascade;

create unique index if not exists meetings_file_path_unique_idx
    on public.meetings (file_path);

create table if not exists public.transcript_chunks (
    id uuid primary key default gen_random_uuid(),
    meeting_id uuid not null references public.meetings(id) on delete cascade,
    chunk_index integer not null,
    start_time double precision not null,
    end_time double precision not null,
    speakers text[] not null default '{}',
    content text not null,
    search_vector tsvector generated always as (
        to_tsvector('english'::regconfig, content)
    ) stored,
    embedding vector(768),
    unique (meeting_id, chunk_index)
);

alter table public.transcript_chunks
    add column if not exists search_vector tsvector generated always as (
        to_tsvector('english'::regconfig, content)
    ) stored;

alter table public.transcript_chunks
    alter column embedding drop not null;

create index if not exists transcript_chunks_meeting_id_idx
    on public.transcript_chunks (meeting_id);

create index if not exists transcript_chunks_search_vector_idx
    on public.transcript_chunks using gin (search_vector);

drop index if exists public.transcript_chunks_embedding_hnsw_idx;
drop function if exists public.match_transcript_chunks(vector, float, int, uuid);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('transcripts', 'transcripts', false, 52428800, array['text/plain'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.search_transcript_chunks(
    query_text text,
    match_count int default 8,
    filter_meeting_id uuid default null
)
returns table (
    id uuid,
    meeting_id uuid,
    chunk_index integer,
    start_time double precision,
    end_time double precision,
    speakers text[],
    content text,
    similarity real
)
language sql
stable
set search_path = public, extensions
as $$
    with query as (
        select websearch_to_tsquery('english'::regconfig, query_text) as terms
    )
    select
        chunk.id,
        chunk.meeting_id,
        chunk.chunk_index,
        chunk.start_time,
        chunk.end_time,
        chunk.speakers,
        chunk.content,
        ts_rank_cd(chunk.search_vector, query.terms)::real as similarity
    from public.transcript_chunks as chunk
    join public.meetings as meeting on meeting.id = chunk.meeting_id
    cross join query
    where
        meeting.user_id = auth.uid()
        and (filter_meeting_id is null or chunk.meeting_id = filter_meeting_id)
        and chunk.search_vector @@ query.terms
    order by similarity desc, chunk.start_time
    limit greatest(least(match_count, 20), 0);
$$;

alter table public.meetings enable row level security;
alter table public.transcript_chunks enable row level security;

revoke all on public.meetings, public.transcript_chunks from anon, authenticated;
grant select, insert, update, delete on public.meetings, public.transcript_chunks to authenticated;

drop policy if exists "Users manage their meetings" on public.meetings;
create policy "Users manage their meetings"
    on public.meetings
    for all
    to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists "Users manage chunks for their meetings" on public.transcript_chunks;
create policy "Users manage chunks for their meetings"
    on public.transcript_chunks
    for all
    to authenticated
    using (
        exists (
            select 1
            from public.meetings as meeting
            where meeting.id = transcript_chunks.meeting_id
              and meeting.user_id = auth.uid()
        )
    )
    with check (
        exists (
            select 1
            from public.meetings as meeting
            where meeting.id = transcript_chunks.meeting_id
              and meeting.user_id = auth.uid()
        )
    );

revoke all on function public.search_transcript_chunks(text, int, uuid)
    from public, anon;
grant execute on function public.search_transcript_chunks(text, int, uuid)
    to authenticated;

drop policy if exists "Users manage their transcript files" on storage.objects;
create policy "Users manage their transcript files"
    on storage.objects
    for all
    to authenticated
    using (
        bucket_id = 'transcripts'
        and exists (
            select 1
            from public.meetings as meeting
            where meeting.file_path = storage.objects.name
              and meeting.user_id = auth.uid()
        )
    )
    with check (
        bucket_id = 'transcripts'
        and exists (
            select 1
            from public.meetings as meeting
            where meeting.file_path = storage.objects.name
              and meeting.user_id = auth.uid()
        )
    );
