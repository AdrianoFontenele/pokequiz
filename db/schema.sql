create table if not exists questions (
  id text primary key,
  pool text not null check (pool in ('S','M')),
  question text not null,
  options jsonb not null,
  answer_index int not null check (answer_index between 0 and 3),
  hint text not null,
  explanation text not null,
  active boolean not null default true
);

create table if not exists families (
  code text primary key,
  prize_seen boolean not null default false,
  decks jsonb not null default '{"S":[],"M":[]}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists games (
  id bigserial primary key,
  family_code text references families(code) on delete cascade,
  mode text not null,
  players_count int not null,
  hits int not null,
  total int not null,
  created_at timestamptz not null default now()
);

create table if not exists rate_limits (
  key text not null,
  bucket bigint not null,
  count int not null default 1,
  primary key (key, bucket)
);
