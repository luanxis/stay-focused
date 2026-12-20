-- Client-clock epoch for the last write to active_timers. Used to resolve
-- concurrent PUT/DELETE from multiple devices (last writer wins only when its
-- epoch is not older than the stored one). Nullable for existing rows.

ALTER TABLE active_timers ADD COLUMN updated_at_epoch INTEGER;
