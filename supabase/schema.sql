-- 6A7 — Supabase (PostgreSQL) schema
-- Run once: Supabase Dashboard → SQL Editor → New query → paste everything → Run.
-- Safe to run again: every statement is "if not exists".
-- Access is only through the server (service-role key), so Row Level Security is
-- enabled with NO policies: the public anon key cannot read or write any table.

create table if not exists app_meta (
  key text primary key,
  value text not null
);

create table if not exists users (
  id text primary key,
  username text not null,
  username_lc text not null unique,
  display_name text not null,
  pronouns text not null default '',
  custom_status text not null default '',
  bio text not null default '',
  presence text not null default 'online',
  avatar_color text not null default '#2f9bf0',
  badges_json text not null default '["6A7"]',
  role text not null default 'student',
  stars integer not null default 0,
  salt text not null,
  password_hash text not null,
  last_seen bigint not null default 0,
  created_at text not null
);
alter table users add column if not exists last_seen bigint not null default 0;

create table if not exists messages (
  id text primary key,
  channel text not null,
  author_id text not null references users(id) on delete cascade,
  text text not null default '',
  attachment jsonb,
  reactions jsonb not null default '{}'::jsonb,
  pinned boolean not null default false,
  created_at text not null
);
create index if not exists idx_messages_channel_time on messages (channel, created_at desc);
create index if not exists idx_messages_time on messages (created_at desc);

create table if not exists submissions (
  slug text primary key,
  title text not null,
  file_name text not null,
  author_id text not null references users(id) on delete cascade,
  html_content text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists friendships (
  id text primary key,
  requester_id text not null references users(id) on delete cascade,
  addressee_id text not null references users(id) on delete cascade,
  status text not null default 'pending',
  created_at text not null
);
create index if not exists idx_friend_req on friendships (requester_id);
create index if not exists idx_friend_addr on friendships (addressee_id);

create table if not exists chat_groups (
  id text primary key,
  name text not null,
  owner_id text not null,
  members jsonb not null default '[]'::jsonb,
  created_at text not null
);
create index if not exists idx_groups_members on chat_groups using gin (members);

create table if not exists projects (
  id text primary key,
  slug text,
  title text not null,
  description text not null default '',
  category text not null default 'web',
  author_id text not null,
  author_role text not null default 'student',
  thumbnail_data text,
  payload_data text not null,
  likes jsonb not null default '[]'::jsonb,
  comments jsonb not null default '[]'::jsonb,
  created_at text not null
);

create table if not exists classroom_items (
  id text primary key,
  kind text not null,
  title text not null,
  data jsonb not null default '{}'::jsonb,
  author_id text not null,
  created_at text not null
);

create table if not exists docs (
  coll text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  created_at text not null,
  updated_at text not null,
  primary key (coll, id)
);
create index if not exists idx_docs_coll_time on docs (coll, created_at desc);

create table if not exists media (
  id text primary key,
  mime text not null,
  size integer not null default 0,
  kind text not null default 'image',
  name text not null default '',
  owner_id text not null default '',
  width integer not null default 0,
  height integer not null default 0,
  data text not null,
  created_at text not null
);

create table if not exists call_participants (
  room_id text not null,
  peer_id text not null,
  user_id text not null references users(id) on delete cascade,
  muted boolean not null default false,
  video boolean not null default false,
  last_seen bigint not null,
  primary key (room_id, peer_id)
);

create table if not exists call_signals (
  id bigserial primary key,
  room_id text not null,
  from_peer_id text not null,
  to_peer_id text not null,
  sig_type text not null,
  sig_data jsonb,
  created_ms bigint not null
);
create index if not exists idx_signals_target on call_signals (room_id, to_peer_id, created_ms);

-- Lock every table to the server's service-role key only.
alter table app_meta enable row level security;
alter table users enable row level security;
alter table messages enable row level security;
alter table submissions enable row level security;
alter table friendships enable row level security;
alter table chat_groups enable row level security;
alter table projects enable row level security;
alter table classroom_items enable row level security;
alter table docs enable row level security;
alter table media enable row level security;
alter table call_participants enable row level security;
alter table call_signals enable row level security;
