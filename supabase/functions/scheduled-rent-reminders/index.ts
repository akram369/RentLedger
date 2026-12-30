// ==============================================================================
// RentLedger — Supabase Edge Function: scheduled-rent-reminders
// Invoked daily by Supabase pg_cron.
// Schedule rules:
//   - On due date (offset = 0)
//   - 3 days after due date (offset = 3)
//   - 7 days after due date (offset = 7)
//   - Monthly follow-up on the 1st of subsequent months while balance remains
// Prevents duplicate messages per (tenant_id, reminder_cycle).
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

  const today = new Date();
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const yyyyMm = `${todayUtc.getUTCFullYear()}-${String(todayUtc.getUTCMonth() + 1).padStart(2, '0')}`;

  const { data: tenants, error } = await adminClient
    .from('tenants')
    .select('id, full_name, due_day, whatsapp_reminders_enabled')
    .eq('status', 'active')
    .eq('whatsapp_reminders_enabled', true);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  const results: Array<{ tenant_id: string; cycle: string; status: string }> = [];

  for (const tenant of tenants || []) {
    const { data: records } = await adminClient
      .from('rent_records')
      .select('id, due_date, expected_amount, paid_amount, status')
      .eq('tenant_id', tenant.id)
      .neq('status', 'paid');

    const unpaid = (records || []).filter((r) => Number(r.expected_amount) - Number(r.paid_amount) > 0);
    if (unpaid.length === 0) continue;

    let cycle: string | null = null;
    const dueDateThisMonth = new Date(
      Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), tenant.due_day)
    );
    const diffDays = Math.floor((todayUtc.getTime() - dueDateThisMonth.getTime()) / 86400000);

    if (diffDays === 0) {
      cycle = `${yyyyMm}:due_day`;
    } else if (diffDays === 3) {
      cycle = `${yyyyMm}:plus_3`;
    } else if (diffDays === 7) {
      cycle = `${yyyyMm}:plus_7`;
    } else if (todayUtc.getUTCDate() === 1) {
      const hasOlderUnpaid = unpaid.some((r) => new Date(`${r.due_date}T00:00:00Z`) < todayUtc);
      if (hasOlderUnpaid) {
        cycle = `${yyyyMm}:monthly_followup`;
      }
    }

    if (!cycle) continue;

    const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp-reminder`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cron-secret': cronSecret,
      },
      body: JSON.stringify({
        tenant_id: tenant.id,
        trigger_type: 'automated',
        reminder_cycle: cycle,
      }),
    });

    const json = await res.json();
    results.push({ tenant_id: tenant.id, cycle, status: json.status || 'unknown' });
  }

  return new Response(JSON.stringify({ processed: results.length, results }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
