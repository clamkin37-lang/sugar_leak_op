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

-- Descriptions shown in the Supabase dashboard.
comment on table public.scores is 'Operation Sugar Leak daily leaderboard. One row per device per day per tier, best time kept. Written only by the game server after it verifies a solved run. Row level security is on with no policies, so the public key cannot read or write it.';
comment on column public.scores.play_date is 'Game day in America/New_York.';
comment on column public.scores.tier is 'quick, chewy or hard.';
comment on column public.scores.nickname is 'Player-chosen name, 2 to 16 characters. No login, nothing personal stored.';
comment on column public.scores.device_id is 'Random id made in the browser. Used only to keep one row per device.';
comment on column public.scores.elapsed_ms is 'Time on the clock, measured by the server.';
comment on column public.scores.penalty_sec is 'Seconds added for wrong guesses and hints.';
comment on column public.scores.final_ms is 'Elapsed time plus penalties. The leaderboard sorts by this.';
comment on table public.custom_cases is 'Reserved for share links to cases made in the case builder. Not used by the live site yet.';
