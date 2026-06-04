-- Partial unique index: one unread notification per (user_id, dedupe_key).
-- Matches src/db/schema.sql idx_notifications_dedupe (not expressible in Prisma schema).
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL AND is_read = FALSE;
