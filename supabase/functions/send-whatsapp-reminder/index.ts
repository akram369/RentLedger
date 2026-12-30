// ==============================================================================
// RentLedger — Supabase Edge Function: send-whatsapp-reminder
// Uses official WhatsApp Business Cloud API with approved message templates.
// Verifies the caller is an active admin (or internal cron secret).
// Never exposes WHATSAPP_ACCESS_TOKEN to the browser.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

interface SendRequest {
  tenant_id: string;
  trigger_type?: 'manual' | 'automated';
  reminder_cycle?: string;
}

function formatINR(amount: number): string {
  return `₹${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatMonth(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const cronSecret = Deno.env.get('CRON_SECRET') || '';

    const whatsappToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN') || '';
    const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID') || '';
    const templateName = Deno.env.get('WHATSAPP_TEMPLATE_NAME') || 'rent_reminder_notice';
    const templateLang = Deno.env.get('WHATSAPP_TEMPLATE_LANG') || 'en';

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Authorize either internal cron secret or authenticated active admin
    const reqCronSecret = req.headers.get('x-cron-secret') || '';
    let sentBy: string | null = null;
    const isCron = cronSecret.length > 0 && reqCronSecret === cronSecret;

    if (!isCron) {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) {
        return new Response(JSON.stringify({ error: 'Invalid session' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { data: profile } = await adminClient
        .from('profiles')
        .select('id, role, is_active')
        .eq('id', userData.user.id)
        .single();

      if (!profile || profile.role !== 'admin' || !profile.is_active) {
        return new Response(JSON.stringify({ error: 'Forbidden: admin access required' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      sentBy = profile.id;
    }

    const body = (await req.json()) as SendRequest;
    const triggerType = isCron ? (body.trigger_type || 'automated') : 'manual';
    const reminderCycle = body.reminder_cycle || `manual:${new Date().toISOString().slice(0, 16)}`;

    // Load tenant + house
    const { data: tenant, error: tenantErr } = await adminClient
      .from('tenants')
      .select('id, house_id, full_name, phone, status, whatsapp_reminders_enabled')
      .eq('id', body.tenant_id)
      .single();

    if (tenantErr || !tenant) {
      return new Response(JSON.stringify({ error: 'Tenant not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (triggerType === 'automated' && !tenant.whatsapp_reminders_enabled) {
      return new Response(JSON.stringify({ status: 'skipped', reason: 'Reminders disabled for tenant' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Load unpaid / partially paid rent records
    const { data: pendingRecords, error: rrErr } = await adminClient
      .from('rent_records')
      .select('id, billing_month, expected_amount, paid_amount, due_date, status')
      .eq('tenant_id', tenant.id)
      .neq('status', 'paid')
      .order('billing_month', { ascending: true });

    if (rrErr) throw rrErr;

    const outstandingList = (pendingRecords || []).filter(
      (r) => Number(r.expected_amount) - Number(r.paid_amount) > 0
    );

    if (outstandingList.length === 0) {
      return new Response(JSON.stringify({ status: 'skipped', reason: 'No outstanding balance' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const totalOutstanding = outstandingList.reduce(
      (sum, r) => sum + (Number(r.expected_amount) - Number(r.paid_amount)),
      0
    );

    const breakdownLines = outstandingList
      .map((r) => `${formatMonth(r.billing_month)}: ${formatINR(Number(r.expected_amount) - Number(r.paid_amount))}`)
      .join('\n');

    const messagePreview =
      `Hello ${tenant.full_name},\n\n` +
      `This is a friendly reminder regarding your house rent.\n\n` +
      `Pending Rent Details:\n\n` +
      `${breakdownLines}\n\n` +
      `Total Outstanding: ${formatINR(totalOutstanding)}\n\n` +
      `Kindly clear the outstanding amount at your earliest convenience.\n\n` +
      `You can check your complete payment history through your RentLedger account.\n\n` +
      `Thank you!`;

    // If credentials are missing, return preview status clearly — NEVER claim sent!
    if (!whatsappToken || !phoneNumberId) {
      const { data: logRow } = await adminClient
        .from('reminder_logs')
        .insert({
          tenant_id: tenant.id,
          house_id: tenant.house_id,
          rent_record_ids: outstandingList.map((r) => r.id),
          reminder_cycle: reminderCycle,
          trigger_type: triggerType,
          channel: 'whatsapp_preview',
          status: 'preview',
          outstanding_amount: totalOutstanding,
          message_body: messagePreview,
          error_message: 'WhatsApp Cloud API credentials are not configured on the server.',
          sent_by: sentBy,
        })
        .select()
        .single();

      return new Response(
        JSON.stringify({
          configured: false,
          status: 'preview',
          message: 'WhatsApp API not configured; preview logged. Use click-to-chat fallback.',
          preview_text: messagePreview,
          wa_link: `https://wa.me/${normalizePhone(tenant.phone)}?text=${encodeURIComponent(messagePreview)}`,
          log: logRow,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check duplicate cycle for automated reminders
    if (triggerType === 'automated') {
      const { data: existing } = await adminClient
        .from('reminder_logs')
        .select('id')
        .eq('tenant_id', tenant.id)
        .eq('reminder_cycle', reminderCycle)
        .eq('trigger_type', 'automated')
        .in('status', ['sent', 'delivered', 'read'])
        .maybeSingle();

      if (existing) {
        return new Response(JSON.stringify({ status: 'skipped', reason: 'Duplicate reminder cycle' }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // Send via official WhatsApp Business Cloud API approved template
    const waRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${whatsappToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizePhone(tenant.phone),
        type: 'template',
        template: {
          name: templateName,
          language: { code: templateLang },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: tenant.full_name },
                { type: 'text', text: breakdownLines.replace(/\n/g, ' | ') },
                { type: 'text', text: formatINR(totalOutstanding) },
              ],
            },
          ],
        },
      }),
    });

    const waJson = await waRes.json();
    const ok = waRes.ok && waJson?.messages?.[0]?.id;

    const { data: logRow } = await adminClient
      .from('reminder_logs')
      .insert({
        tenant_id: tenant.id,
        house_id: tenant.house_id,
        rent_record_ids: outstandingList.map((r) => r.id),
        reminder_cycle: reminderCycle,
        trigger_type: triggerType,
        channel: 'whatsapp_cloud_api',
        status: ok ? 'sent' : 'failed',
        outstanding_amount: totalOutstanding,
        message_body: messagePreview,
        provider_message_id: ok ? waJson.messages[0].id : null,
        error_message: ok ? null : JSON.stringify(waJson),
        sent_by: sentBy,
      })
      .select()
      .single();

    return new Response(
      JSON.stringify({
        configured: true,
        status: ok ? 'sent' : 'failed',
        provider_message_id: ok ? waJson.messages[0].id : null,
        log: logRow,
      }),
      { status: ok ? 200 : 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
