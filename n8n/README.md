# Dawa — n8n WhatsApp dose reminders

`dawa-whatsapp-reminders.json` is an importable n8n workflow that closes the loop the app
already stores: Settings → Reminders → **WhatsApp** + phone number
(`notification_settings` table, written by the app through `api.ts`).

**Flow (every 5 minutes):**

1. **Get due doses** — queries Supabase Postgres for `upcoming` doses whose time has come
   (≤5 min early, ≤10 min late), `notified_at is null`, and only when the app's setting is
   `channel = 'whatsapp'` with a number saved. The app's own schedule drives it — nothing
   is duplicated in n8n.
2. **Send WhatsApp** — WhatsApp Business Cloud API (Meta Graph): free-form text with the
   dose time, medication name and strength (EN + AR line).
3. **Mark notified** — sets `doses.notified_at` so a dose is never messaged twice
   (idempotent; the column was added 2026-07-17, migration `add_doses_notified_at`).

## Setup (~20 minutes)

1. **n8n**: cloud trial or self-host. Import the JSON (Workflows → Import from file).
2. **Supabase credential** (both Postgres nodes): create a Postgres credential using the
   **session pooler** connection info from the Supabase dashboard → Project Settings →
   Database (host `*.pooler.supabase.com`, port 5432, database `postgres`, user
   `postgres.<project-ref>`, your DB password, SSL required).
3. **WhatsApp Cloud API** (Meta):
   - developers.facebook.com → create an app → add the **WhatsApp** product. The free test
     number works for the demo (up to 5 recipient numbers).
   - Copy the **Phone number ID** → replace `YOUR_PHONE_NUMBER_ID` in the *Send WhatsApp*
     node URL.
   - Copy a token (temporary 24h token is fine for the demo; a System User token for
     longer) → create an n8n **Header Auth** credential: name `Authorization`, value
     `Bearer <token>` → select it on the *Send WhatsApp* node.
   - Add the patient's number as a recipient of the test number, and **send any WhatsApp
     message TO the test number from that phone first** — that opens the 24-hour customer
     session that permits free-form (non-template) replies.
4. **In the app**: Settings → Reminders → WhatsApp → enter the number in international
   format without `+` (e.g. `9613XXXXXXX` — the Graph API wants it bare).
5. Activate the workflow.

## Test procedure

```sql
-- create a dose due right now for an existing confirmed med:
insert into doses (medication_id, scheduled_at, status)
select id, now() + interval '1 minute', 'upcoming' from medications
 where status = 'confirmed' and setting = 'home' limit 1;
```

Run the workflow once manually (Execute workflow) or wait ≤5 min. Expected: one WhatsApp
message on the phone, and `notified_at` set on that dose. Delete the test dose afterwards.

## ⚠️ Honesty gate (per docs/GRADING.md and CLAUDE.md)

**Do not claim WhatsApp delivery in any submission material until a real message has been
received on a real phone via this workflow.** Until that test passes, the demo may show
the Settings toggle and say "reminders in the app — or on WhatsApp" (a statement about the
setting), but must not assert delivery. After the test passes, screenshot the received
message — that screenshot is the claim.
