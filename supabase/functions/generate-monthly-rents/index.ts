// ==============================================================================
// RentLedger — Supabase Edge Function: generate-monthly-rents
// Invoked on the 1st of every month via Supabase pg_cron.
// Calls public.generate_monthly_rent_records() so historical rent amounts stay
// untouched even when current house rent changes.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET') || '';
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized cron call' }), { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const now = new Date();
  const monthStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;

  const { data, error } = await adminClient.rpc('generate_monthly_rent_records', {
    p_billing_month: monthStart,
  });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  return new Response(JSON.stringify({ billing_month: monthStart, records_created: data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
