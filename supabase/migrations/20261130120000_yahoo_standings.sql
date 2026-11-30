create table if not exists public.yahoo_credentials (
  id text primary key check (id = 'primary'),
  refresh_token_ciphertext text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.yahoo_standings (
  season integer not null,
  team_id text not null,
  team_name text not null,
  manager_name text,
  rank integer not null,
  wins integer not null,
  losses integer not null,
  ties integer not null,
  points_for numeric not null,
  points_against numeric not null,
  synced_at timestamptz not null default now(),
  primary key (season, team_id)
);

alter table public.yahoo_credentials enable row level security;
alter table public.yahoo_standings enable row level security;

revoke all on public.yahoo_credentials from anon, authenticated;
revoke all on public.yahoo_standings from anon, authenticated;
grant all on public.yahoo_credentials to service_role;
grant all on public.yahoo_standings to service_role;
