-- Device/location tracking for the active-sessions view. Existing rows get a
-- generated id; device/location fields stay null until their next login.

ALTER TABLE sessions ADD COLUMN id TEXT;
ALTER TABLE sessions ADD COLUMN device_label TEXT;
ALTER TABLE sessions ADD COLUMN country TEXT;
ALTER TABLE sessions ADD COLUMN city TEXT;
ALTER TABLE sessions ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'login';

UPDATE sessions SET id = lower(hex(randomblob(16))) WHERE id IS NULL;

CREATE UNIQUE INDEX idx_sessions_id ON sessions (id);
