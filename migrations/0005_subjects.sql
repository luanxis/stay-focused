-- Study subjects: sessions optionally belong to a subject. The label is
-- snapshotted onto the session so history keeps its name even if the
-- subject is later renamed or deleted.

CREATE TABLE subjects (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_subjects_user_created ON subjects (user_id, created_at);

ALTER TABLE focus_sessions ADD COLUMN subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL;
ALTER TABLE focus_sessions ADD COLUMN subject_label TEXT;
