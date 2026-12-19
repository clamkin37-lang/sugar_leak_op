-- Operation Sugar Leak database setup.
-- Paste this whole file into the Supabase SQL editor and press Run.
-- It is safe to run more than once.

-- Leaderboard: one row per device per day per tier (the best time is kept).
create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  play_date date not null,
  tier text not null,
  case_id text not null,
  nickname text not null check (char_length(nickname) between 2 and 16),
  device_id uuid not null,
  elapsed_ms integer not null check (elapsed_ms >= 0),
  penalty_sec integer not null default 0 check (penalty_sec >= 0),
  final_ms integer not null check (final_ms >= 0),
  created_at timestamptz not null default now(),
  unique (play_date, tier, device_id)
);

create index if not exists scores_board_idx
  on public.scores (play_date, tier, final_ms, created_at);

-- Custom cases from the case builder (stretch goal).
create table if not exists public.custom_cases (
  id text primary key,
  title text not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Row level security is on with no policies. That means the public
-- (anon or publishable) key cannot read or write anything. Only the
-- server, which uses the secret key, can touch these tables.
alter table public.scores enable row level security;
alter table public.custom_cases enable row level security;

-- The server's secret key runs as the service_role database role. Supabase
-- used to give that role access to every new table by itself. Newer projects
-- do not, and without it every leaderboard read and save fails with
-- "permission denied". Granting it here works on both kinds of project.
grant select, insert, update, delete on table public.scores to service_role;
grant select, insert, update, delete on table public.custom_cases to service_role;
