-- Stay Focused: uso pessoal single-user (primeira conta fecha o cadastro público),
-- passkeys como única identidade, foco sincronizado PC + celular via D1 local/remoto.

CREATE TABLE users (
  user_id     TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE credentials (
  credential_id TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  public_key    TEXT NOT NULL,
  counter       INTEGER NOT NULL DEFAULT 0,
  transports    TEXT NOT NULL DEFAULT '[]',
  device_name   TEXT NOT NULL,
  device_type   TEXT,
  backed_up     INTEGER NOT NULL DEFAULT 0,
  aaguid        TEXT,
  fmt           TEXT,
  created_at    TEXT NOT NULL,
  last_used_at  TEXT
);
CREATE INDEX idx_credentials_user ON credentials (user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  scope      TEXT NOT NULL DEFAULT 'full' CHECK (scope IN ('full', 'recovery')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user_expires ON sessions (user_id, expires_at);

CREATE TABLE challenges (
  preauth_hash TEXT PRIMARY KEY,
  challenge    TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('register', 'login')),
  user_id      TEXT,
  display_name TEXT,
  expires_at   TEXT NOT NULL,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_challenges_expires ON challenges (expires_at);

CREATE TABLE recovery_codes (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL UNIQUE,
  used_at    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_recovery_codes_user ON recovery_codes (user_id, used_at);

CREATE TABLE focus_sessions (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  intention       TEXT NOT NULL DEFAULT '',
  planned_seconds INTEGER NOT NULL CHECK (planned_seconds > 0),
  actual_seconds  INTEGER NOT NULL CHECK (actual_seconds >= 0),
  started_at      TEXT NOT NULL,
  ended_at        TEXT NOT NULL,
  completed       INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  distractions    INTEGER NOT NULL DEFAULT 0,
  note            TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL
);
CREATE INDEX idx_focus_sessions_user_ended ON focus_sessions (user_id, ended_at);
