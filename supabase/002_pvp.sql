-- Player-vs-player matches, queue, anonymous mode. Run once, after schema.sql, in the Supabase SQL editor.
-- Existing accounts and matches are kept. Supabase warns about "destructive" statements: those are the
-- old columns (copied into match_players first) and the problem ratings, which restart with a better setup.
begin;

create table queue (
  player_id uuid primary key references profiles on delete cascade,
  rating double precision not null,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
alter table queue enable row level security;

-- one row per side of a match; a side with bot answers is the bot
create table match_players (
  match_id uuid not null references matches on delete cascade,
  side int not null check (side in (0, 1)),
  player_id uuid references profiles on delete set null,
  bot jsonb,                                  -- [{correct, elapsedMs}], hidden until the match ends
  anonymous boolean not null default false,   -- as it was when the match started
  started_at timestamptz not null default now(),
  active boolean not null default true,       -- false once the match is settled or cancelled
  current int not null default 0,             -- problem this side is on; 5 = finished
  shown_at timestamptz,                       -- when the current problem was first shown
  last_seen timestamptz not null default now(),
  rating_before double precision not null,
  rating_after double precision,
  score double precision,
  outcome double precision,                   -- 1 win, 0 loss, 0.5 draw
  forfeit boolean not null default false,
  primary key (match_id, side)
);
alter table match_players enable row level security;
create unique index one_active_match_per_player on match_players (player_id) where active;
create index match_players_history on match_players (player_id, started_at desc);

insert into match_players (match_id, side, player_id, started_at, active, current, shown_at, rating_before, rating_after, score, outcome, forfeit)
select m.id, 0, m.player_id, m.started_at, m.status = 'active', m.current, m.shown_at, coalesce(m.rating_before, p.rating), m.rating_after, m.player_score, m.outcome, m.forfeit
from matches m join profiles p on p.id = m.player_id;
insert into match_players (match_id, side, bot, started_at, active, rating_before, score, outcome)
select id, 1, bot, started_at, status = 'active', bot_rating, bot_score, 1 - outcome from matches;

alter table matches add column cancelled_by uuid references profiles on delete set null;
update matches set cancelled_by = player_id where status = 'cancelled';
alter table matches
  drop column player_id, drop column bot_rating, drop column bot, drop column current, drop column shown_at,
  drop column forfeit, drop column player_score, drop column bot_score, drop column outcome,
  drop column rating_before, drop column rating_after;

alter table answers add column side int not null default 0;
alter table answers drop constraint answers_pkey, add primary key (match_id, side, idx);

delete from template_ratings;
alter table template_ratings alter column rd set default 100;

-- Takes the player(s) out of the queue and creates their match in one step. Null if someone was already taken.
create function start_match(p_me uuid, p_opponent uuid, p_problems jsonb, p_bot_rating double precision, p_bot jsonb)
returns uuid language plpgsql as $$
declare
  v_id uuid;
  v_found int;
begin
  -- fixed lock order, so two players claiming each other at the same moment can't deadlock
  perform 1 from queue where player_id in (p_me, p_opponent) order by player_id for update;
  get diagnostics v_found = row_count;
  if v_found <> (case when p_opponent is null then 1 else 2 end) then return null; end if;
  delete from queue where player_id in (p_me, p_opponent);

  insert into matches (problems) values (p_problems) returning id into v_id;
  insert into match_players (match_id, side, player_id, anonymous, rating_before)
    select v_id, case when id = p_me then 0 else 1 end, id, anonymous, rating from profiles where id in (p_me, p_opponent);
  if p_opponent is null then
    insert into match_players (match_id, side, bot, rating_before) values (v_id, 1, p_bot, p_bot_rating);
  end if;
  return v_id;
end $$;

-- Writes a finished match and all rating changes together, exactly once. False if it was already settled.
create function settle_match(p_match uuid, p_sides jsonb, p_templates jsonb)
returns boolean language plpgsql as $$
begin
  update matches set status = 'done', finished_at = now() where id = p_match and status = 'active';
  if not found then return false; end if;

  update match_players mp set active = false, score = s.score, outcome = s.outcome, forfeit = s.forfeit, rating_after = s.rating
  from jsonb_to_recordset(p_sides) as s(side int, score double precision, outcome double precision, forfeit boolean, rating double precision)
  where mp.match_id = p_match and mp.side = s.side;

  update profiles p set rating = s.rating, rd = s.rd, vol = s.vol, games = p.games + 1
  from jsonb_to_recordset(p_sides) as s(player_id uuid, rating double precision, rd double precision, vol double precision)
  where p.id = s.player_id;

  insert into template_ratings (template_id, rating, rd, vol)
  select t.template_id, t.rating, t.rd, t.vol
  from jsonb_to_recordset(p_templates) as t(template_id text, rating double precision, rd double precision, vol double precision)
  on conflict (template_id) do update set rating = excluded.rating, rd = excluded.rd, vol = excluded.vol;
  return true;
end $$;

create function cancel_match(p_match uuid, p_by uuid)
returns void language plpgsql as $$
begin
  update matches set status = 'cancelled', cancelled_by = p_by, finished_at = now() where id = p_match and status = 'active';
  if found then update match_players set active = false where match_id = p_match; end if;
end $$;

revoke execute on function start_match, settle_match, cancel_match from public, anon, authenticated;
grant execute on function start_match, settle_match, cancel_match to service_role;
grant select, insert, update, delete on queue, match_players to service_role;

commit;
