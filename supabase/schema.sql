-- Run once in the Supabase SQL editor (Dashboard → SQL → New query → paste → Run).
-- Every table is server-only: RLS is on with no policies, and only the server's secret key gets access.

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  rating double precision not null default 1200,
  rd double precision not null default 350,
  vol double precision not null default 0.06,
  games int not null default 0,
  anonymous boolean not null default false,
  created_at timestamptz not null default now()
);
alter table profiles enable row level security;

create table template_ratings (
  template_id text primary key,
  rating double precision not null,
  rd double precision not null default 350,
  vol double precision not null default 0.06
);
alter table template_ratings enable row level security;

create table matches (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references profiles on delete cascade,
  status text not null default 'active' check (status in ('active', 'done', 'cancelled')),
  problems jsonb not null,          -- [{templateId, seed, rating, timerMs}]; answers are regenerated server-side
  bot_rating double precision not null,
  bot jsonb not null,               -- [{correct, elapsedMs}], hidden until the match ends
  current int not null default 0,   -- index of the problem the player is on; 5 = finished
  shown_at timestamptz,             -- when the current problem was first shown
  started_at timestamptz not null default now(),
  forfeit boolean not null default false,
  player_score double precision,
  bot_score double precision,
  outcome double precision,         -- 1 win, 0 loss, 0.5 draw (player's view)
  rating_before double precision,
  rating_after double precision,
  finished_at timestamptz
);
alter table matches enable row level security;
create unique index one_active_match on matches (player_id) where status = 'active';
create index matches_player on matches (player_id, started_at desc);

create table answers (
  match_id uuid not null references matches on delete cascade,
  idx int not null,
  choice int,                       -- null = skip or timed out
  correct boolean,
  elapsed_ms int not null,
  points double precision not null,
  away_ms int not null default 0,   -- time spent outside the tab on this problem
  flagged boolean not null default false,
  primary key (match_id, idx)
);
alter table answers enable row level security;

-- newer Supabase projects don't grant API roles access to new tables automatically
grant select, insert, update, delete on profiles, template_ratings, matches, answers to service_role;
