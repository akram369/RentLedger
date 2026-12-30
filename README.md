# RentLedger

Smart rent management system for tracking residential houses, monthly rent obligations, explicit multi-month and partial payment allocations, PDF receipts, statements, and manual WhatsApp reminders.

## Features
- **Single unified mobile-number login** — automatically routes Admins (password-protected) and Renters (read-only Tenant Portal).
- **Admin Portal** — Dashboard with KPI cards and Recharts visualizations, Houses, Tenants (including additional contact numbers per house), Payments with explicit month-by-month allocations and immutable reversals, Pending Rents, 1-tap manual WhatsApp reminders (`wa.me`), Reports (PDF & CSV exports), and Audit Trail.
- **Tenant Portal** — Strictly scoped read-only view of the renter's own house, monthly payment history, outstanding balance, and PDF receipt/statement downloads.
- **Exact decimal arithmetic** — Integer-paise calculations on the frontend and `NUMERIC(12,2)` in PostgreSQL.

## Tech Stack
- **Frontend:** React, Vite, TypeScript, Tailwind CSS, Lucide React, Recharts, jsPDF
- **Backend:** Supabase (PostgreSQL, Row Level Security, scoped RPC functions)

## Local Setup
```bash
npm install
cp .env.example .env.local
# Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local
npm run dev
```

See [SETUP_GUIDE.md](./SETUP_GUIDE.md) for full database and deployment instructions.

## Build
```bash
npm run typecheck
npm run build
```
