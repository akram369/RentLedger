-- ==============================================================================
-- RentLedger — Supabase Cron (pg_cron + pg_net) Setup
-- Replace <PROJECT_REF> and <CRON_SECRET> before running in Supabase SQL Editor.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 1. Generate monthly rent obligations on the 1st of each month at 00:05 IST (18:35 UTC prev day)
SELECT cron.schedule(
  'rentledger-generate-monthly-rents',
  '35 18 28-31 * *',
  $$
  SELECT net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/generate-monthly-rents',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- 2. Check and send automated WhatsApp rent reminders daily at 09:00 IST (03:30 UTC)
SELECT cron.schedule(
  'rentledger-daily-reminders',
  '30 3 * * *',
  $$
  SELECT net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/scheduled-rent-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);
