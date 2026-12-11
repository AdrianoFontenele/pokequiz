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

alter table questions add column if not exists theme text not null default 'pokemon';

create table if not exists games (
  id bigserial primary key,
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

create table if not exists rooms (
  code text primary key,
  host_hash text not null,
  phase text not null default 'lobby',
  round int not null default 0,
  total int not null check (total between 4 and 100),
  items jsonb not null,
  phase_started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists room_players (
  room text not null references rooms(code) on delete cascade,
  id text not null,
  nick text not null,
  score int not null default 0,
  prev_score int not null default 0,
  hits int not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room, id)
);

create unique index if not exists room_players_nick on room_players (room, lower(nick));

alter table rooms add column if not exists started_at timestamptz;

alter table rooms add column if not exists theme text not null default 'pokemon';

alter table rooms add column if not exists candidates text;

alter table rooms add column if not exists vote_round int not null default 0;

alter table rooms add column if not exists picked_theme text;

alter table rooms add column if not exists picked_tie boolean not null default false;

alter table room_players add column if not exists again boolean;

alter table room_players add column if not exists vote text;

-- id público (aparece no estado da sala) separado do id secreto do jogador (que age em nome dele)
alter table room_players add column if not exists pub text not null default substr(md5(random()::text || clock_timestamp()::text), 1, 10);

alter table room_players add column if not exists is_host boolean not null default false;

-- apelidos expulsos (em minúsculas) não entram de novo na mesma sala
alter table rooms add column if not exists banned text[] not null default '{}';

alter table room_players add column if not exists avatar text not null default '';

create table if not exists room_answers (
  room text not null,
  player text not null,
  round int not null,
  choice int not null check (choice between 0 and 3),
  correct boolean not null,
  points int not null,
  at timestamptz not null default now(),
  primary key (room, player, round),
  foreign key (room, player) references room_players(room, id) on delete cascade
);
