-- Research hub tables. Only the two emails below can read or write, and only their own rows.
create or replace function public.rh_allowed() returns boolean language sql stable as $$
  select coalesce(lower(auth.jwt()->>'email') in ('mrinalini@dragonnotes.com','mrinaliniagarwal@gmail.com'), false)
$$;

create table public.rh_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  daily int not null default 2,
  monthly int not null default 40,
  topics text[] not null default array['Speaker recognition','Audio / speech','Memory','AI chat','MCP'],
  updated_at timestamptz not null default now()
);

create table public.rh_papers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  url text default '',
  authors text default '',
  year text default '',
  kind text not null default 'paper' check (kind in ('paper','blog')),
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  status text not null default 'To read' check (status in ('To read','Reading','Read')),
  topics text[] not null default '{}',
  read_at date,
  why text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rh_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paper_id uuid not null references public.rh_papers(id) on delete cascade,
  text text not null,
  page text default '',
  kind text not null default 'Note',
  created_at timestamptz not null default now()
);

create table public.rh_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paper_id uuid references public.rh_papers(id) on delete set null,
  text text not null,
  status text not null default 'Idea' check (status in ('Idea','Trying','Done')),
  created_at timestamptz not null default now()
);

create table public.rh_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  raw text default '',
  sorted boolean not null default false,
  title text default '',
  url text default '',
  authors text default '',
  year text default '',
  kind text default 'paper',
  priority text default 'medium',
  reason text default '',
  topics text[] not null default '{}',
  source text default 'pasted',
  created_at timestamptz not null default now()
);

create index on public.rh_papers(user_id);
create index on public.rh_notes(paper_id);
create index on public.rh_ideas(user_id);
create index on public.rh_inbox(user_id);

do $$ declare t text; begin
  foreach t in array array['rh_settings','rh_papers','rh_notes','rh_ideas','rh_inbox'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid()) and (select public.rh_allowed())) with check (user_id = (select auth.uid()) and (select public.rh_allowed()))', t);
  end loop;
end $$;
