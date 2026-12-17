create schema if not exists extensions;
create extension if not exists vector with schema extensions;

set search_path = public, extensions;

create table if not exists public.meetings (
    id uuid primary key default gen_random_uuid(),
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

create table if not exists public.transcript_chunks (
    id uuid primary key default gen_random_uuid(),
    meeting_id uuid not null references public.meetings(id) on delete cascade,
    chunk_index integer not null,
    start_time double precision not null,
    end_time double precision not null,
    speakers text[] not null default '{}',
    content text not null,
    embedding vector(768) not null,
    unique (meeting_id, chunk_index)
);

create index if not exists transcript_chunks_meeting_id_idx
    on public.transcript_chunks (meeting_id);

create index if not exists transcript_chunks_embedding_hnsw_idx
    on public.transcript_chunks
    using hnsw (embedding vector_cosine_ops);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('transcripts', 'transcripts', false, 52428800, array['text/plain'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.match_transcript_chunks(
    query_embedding vector(768),
    match_threshold float,
    match_count int,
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
    select
        chunk.id,
        chunk.meeting_id,
        chunk.chunk_index,
        chunk.start_time,
        chunk.end_time,
        chunk.speakers,
        chunk.content,
        (1.0 - (chunk.embedding <=> query_embedding))::real as similarity
    from public.transcript_chunks as chunk
    where
        (filter_meeting_id is null or chunk.meeting_id = filter_meeting_id)
        and (1.0 - (chunk.embedding <=> query_embedding)) >= match_threshold
    order by chunk.embedding <=> query_embedding
    limit greatest(match_count, 0);
$$;

alter table public.meetings enable row level security;
alter table public.transcript_chunks enable row level security;

revoke all on public.meetings, public.transcript_chunks from anon, authenticated;
grant all on public.meetings, public.transcript_chunks to service_role;
revoke all on function public.match_transcript_chunks(vector, float, int, uuid)
    from public, anon, authenticated;
grant execute on function public.match_transcript_chunks(vector, float, int, uuid)
    to service_role;
