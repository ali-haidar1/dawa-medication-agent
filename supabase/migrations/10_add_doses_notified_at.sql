-- WhatsApp/n8n delivery bookkeeping: when a reminder for this dose was sent.
-- Additive + nullable: the app never reads it; only the n8n workflow writes it,
-- which keeps the reminder loop idempotent (each dose is notified at most once).
alter table doses add column if not exists notified_at timestamptz;