-- 6A7 THCS Vân Đồn – In-Folder SQLite Database Schema (data/6a7.sqlite)
-- Self-contained inside the project folder; zero fake/seed rows.

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  display_name TEXT NOT NULL,
  pronouns TEXT NOT NULL DEFAULT '',
  custom_status TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  presence TEXT NOT NULL DEFAULT 'online',
  avatar_color TEXT NOT NULL,
  badges_json TEXT NOT NULL DEFAULT '["6A7"]',
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL DEFAULT '',
  attachment_kind TEXT,
  attachment_name TEXT,
  attachment_mime TEXT,
  attachment_size INTEGER,
  attachment_duration INTEGER,
  attachment_data TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_channel_time
  ON messages(channel, created_at);

CREATE TABLE IF NOT EXISTS submissions (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  html_content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS call_participants (
  room_id TEXT NOT NULL,
  peer_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted INTEGER NOT NULL DEFAULT 0,
  video INTEGER NOT NULL DEFAULT 0,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (room_id, peer_id)
);

CREATE TABLE IF NOT EXISTS call_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL,
  from_peer_id TEXT NOT NULL,
  to_peer_id TEXT NOT NULL,
  sig_type TEXT NOT NULL,
  sig_data TEXT NOT NULL,
  created_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_call_signals_target
  ON call_signals(room_id, to_peer_id, created_ms);
