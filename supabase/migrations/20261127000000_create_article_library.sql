create table if not exists public.saved_articles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  page_key text not null,
  title text not null,
  source_url text not null,
  description text not null default '',
  thumbnail_url text,
  category text,
  summary text,
  created_at timestamptz not null default now(),
  unique (user_id, page_key)
);

create table if not exists public.article_reading_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  page_key text not null,
  title text not null,
  source_url text not null,
  description text not null default '',
  thumbnail_url text,
  category text,
  summary text,
  read_at timestamptz not null default now(),
  unique (user_id, page_key)
);

create index if not exists saved_articles_user_created_idx
  on public.saved_articles(user_id, created_at desc);
create index if not exists article_reading_history_user_read_idx
  on public.article_reading_history(user_id, read_at desc);

alter table public.saved_articles enable row level security;
alter table public.article_reading_history enable row level security;

grant select, insert, update, delete on public.saved_articles to authenticated;
grant select, insert, update, delete on public.article_reading_history to authenticated;

drop policy if exists saved_articles_owner on public.saved_articles;
create policy saved_articles_owner on public.saved_articles for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists article_reading_history_owner on public.article_reading_history;
create policy article_reading_history_owner on public.article_reading_history for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
