-- Lightweight review queue: schedule a topic from a finished session and
-- reschedule it with a self-rating (again/hard/good/easy), SRS-style.

CREATE TABLE reviews (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  subject_id        TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  subject_label     TEXT,
  topic             TEXT NOT NULL,
  due_at            TEXT NOT NULL,
  interval_days     INTEGER NOT NULL DEFAULT 1 CHECK (interval_days >= 1),
  repetitions       INTEGER NOT NULL DEFAULT 0,
  source_session_id TEXT REFERENCES focus_sessions(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX idx_reviews_user_due ON reviews (user_id, due_at);
CREATE UNIQUE INDEX idx_reviews_source_session
  ON reviews (source_session_id) WHERE source_session_id IS NOT NULL;
