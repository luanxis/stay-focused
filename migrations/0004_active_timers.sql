-- Ephemeral live timer state shared between a user's devices.
-- state_json NULL is a tombstone: the timer was finished/cleared elsewhere.

CREATE TABLE active_timers (
  user_id         TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  state_json      TEXT,
  origin_device_id TEXT,
  updated_at      TEXT NOT NULL,
  expires_at      TEXT NOT NULL
);
