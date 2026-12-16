-- Single-use pairing codes: a logged-in device mints a code, and a new device
-- redeems it into a restricted session that can only register its own passkey.

CREATE TABLE device_enrollments (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
CREATE INDEX idx_device_enrollments_user_expires
  ON device_enrollments (user_id, expires_at);
