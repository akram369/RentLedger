# RentLedger — Production Setup Guide

This guide connects the **RentLedger** frontend to **Supabase** (PostgreSQL + Phone OTP Auth + Strict RLS + Edge Functions + Cron) and the official **WhatsApp Business Cloud API**.

> **Note:** Until `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured in `.env.local`, RentLedger runs safely in **Demo Data Mode** with 6 clearly labelled sample houses stored locally in your browser.

---

## 1. Local Development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in **only** the frontend-safe variables in `.env.local`:
```env
VITE_SUPABASE_URL=https://<YOUR_PROJECT_REF>.supabase.co
VITE_SUPABASE_ANON_KEY=<YOUR_ANON_KEY>
```

Never put `SUPABASE_SERVICE_ROLE_KEY`, `WHATSAPP_ACCESS_TOKEN`, or `CRON_SECRET` into any `VITE_*` variable.

---

## 2. Database Schema & Row Level Security (Supabase)

1. Create a new project in [Supabase Dashboard](https://supabase.com/dashboard).
2. Open **SQL Editor** and run:
   - `supabase/migrations/0001_initial_schema.sql`
   - Optional (sample 6 houses): `supabase/seed.demo.sql`

What this installs:
- All 8 required tables: `profiles`, `houses`, `tenants`, `rent_records`, `payments`, `payment_allocations`, `reminder_logs`, `audit_logs`.
- Precise `NUMERIC(12,2)` types for all financial columns (no floating point).
- Partial unique index ensuring **one active tenant per house**.
- Atomic RPC functions: `record_payment_with_allocations`, `reverse_payment`, `generate_monthly_rent_records`.
- Strict RLS policies: **zero anon access**, admins manage all, tenants can **only SELECT their own records** and cannot modify any financial rows.
- Immutable ledger: historical payments are never deleted (use reversal transactions).

---

## 3. Mobile Number & OTP Authentication

1. In Supabase Dashboard → **Authentication → Providers → Phone**:
   - Enable **Phone** provider.
   - Connect an SMS provider (e.g., Twilio, MessageBird, Vonage, or Textlocal/MSG91 via Supabase Auth Hook for India).
   - Disable public self-signup (`enable_signup = false` in `supabase/config.toml`).
2. Create your two **Admin** accounts (Father and Mother) via Supabase Auth Users (using their real mobile numbers).
3. Insert their rows into `public.profiles` with `role = 'admin'`:
   ```sql
   INSERT INTO public.profiles (id, full_name, phone, role, admin_label)
   VALUES
     ('<FATHER_AUTH_UUID>', 'Father Name', '+91XXXXXXXXXX', 'admin', 'Father'),
     ('<MOTHER_AUTH_UUID>', 'Mother Name', '+91YYYYYYYYYY', 'admin', 'Mother');
   ```
4. For each tenant:
   - Create their Auth user with their registered mobile number.
   - Add their `public.profiles` row with `role = 'tenant'`.
   - Link their `profile_id` on their `public.tenants` row.

---

## 4. WhatsApp Business Cloud API (Automated Reminders)

1. Create a Meta App in [Meta for Developers](https://developers.facebook.com) and add **WhatsApp**.
2. Create and get approval for a Utility message template named `rent_reminder_notice` (language: `en`):
   ```
   Hello {{1}},

   This is a friendly reminder regarding your house rent.

   Pending Rent Details:
   {{2}}

   Total Outstanding: {{3}}

   Kindly clear the outstanding amount at your earliest convenience. You can check your complete payment history through your RentLedger account.

   Thank you!
   ```
3. Set server-only secrets using the Supabase CLI:
   ```bash
   supabase secrets set WHATSAPP_ACCESS_TOKEN="EAAG..."
   supabase secrets set WHATSAPP_PHONE_NUMBER_ID="1234567890"
   supabase secrets set WHATSAPP_TEMPLATE_NAME="rent_reminder_notice"
   supabase secrets set WHATSAPP_TEMPLATE_LANG="en"
   supabase secrets set CRON_SECRET="a-long-random-secret-string"
   ```
4. Deploy Edge Functions:
   ```bash
   supabase functions deploy send-whatsapp-reminder
   supabase functions deploy scheduled-rent-reminders
   supabase functions deploy generate-monthly-rents
   ```
5. Run `supabase/cron_setup.sql` (after replacing `<PROJECT_REF>` and `<CRON_SECRET>`) to enable daily reminder checks (due date, +3 days, +7 days, monthly follow-up) and automatic monthly rent record generation.

If WhatsApp credentials are not configured yet, RentLedger honestly stays in **Preview & Click-to-Chat Mode** (`wa.me` links) without pretending automated messages were sent.

---

## 5. Build & Deploy Frontend

```bash
npm run typecheck
npm run build
```

Deploy the `dist/` folder to **Vercel**, **Netlify**, or **Cloudflare Pages**, and configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in your hosting environment variables.

---

## 6. Security Verification Checklist

- [ ] Anonymous requests to any `public.*` table return permission denied / 0 rows.
- [ ] Tenant A logging in cannot query Tenant B's `tenants`, `houses`, `rent_records`, `payments`, or `payment_allocations`.
- [ ] Tenant accounts cannot call `record_payment_with_allocations` or `reverse_payment` (raises `Unauthorized`).
- [ ] Tenants cannot read `reminder_logs` or `audit_logs`.
- [ ] Changing a house's `monthly_rent` does NOT alter previously generated `rent_records.expected_amount`.
- [ ] Automated reminders do not duplicate within the same `(tenant_id, reminder_cycle)`.
