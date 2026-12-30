import React, { useMemo, useState } from 'react';
import {
  MessageSquare,
  ExternalLink,
  Copy,
  Check,
  Eye,
} from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import {
  buildWhatsAppClickToChatUrl,
  buildWhatsAppReminderMessage,
  formatDateTime,
  formatINR,
} from '../../lib/format';
import { subtractMoney, sumMoney } from '../../lib/money';
import { ReminderStatusBadge } from '../ui/StatusBadge';
import { Modal } from '../ui/Modal';

export const WhatsAppRemindersPage: React.FC = () => {
  const { state, sendReminder, toast } = useRentLedger();
  const [selectedPhones, setSelectedPhones] = useState<Record<string, string>>({});
  const [previewData, setPreviewData] = useState<{
    tenantId: string;
    tenantName: string;
    phone: string;
    message: string;
    waUrl: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const candidates = useMemo(() => {
    return state.tenants
      .filter((t) => t.status === 'active')
      .map((t) => {
        const house = state.houses.find((h) => h.id === t.house_id);
        const unpaid = state.rent_records
          .filter((r) => r.tenant_id === t.id && subtractMoney(r.expected_amount, r.paid_amount) > 0)
          .sort((a, b) => a.billing_month.localeCompare(b.billing_month));
        const totalDue = sumMoney(
          unpaid.map((r) => subtractMoney(r.expected_amount, r.paid_amount))
        );
        const targetPhone = selectedPhones[t.id] || t.phone;
        const { message } = buildWhatsAppReminderMessage(t.full_name, unpaid, house?.house_number);
        const waUrl = buildWhatsAppClickToChatUrl(targetPhone, message);
        return { tenant: t, house, unpaid, totalDue, targetPhone, message, waUrl };
      })
      .filter((c) => c.totalDue > 0)
      .sort((a, b) => b.totalDue - a.totalDue);
  }, [state, selectedPhones]);

  const handleOpenWhatsApp = async (c: (typeof candidates)[number]) => {
    const res = await sendReminder(c.tenant.id, 'manual', c.targetPhone);
    if (!res.ok) {
      toast('error', res.error || 'Could not prepare WhatsApp reminder.');
      return;
    }
    window.open(res.waUrl || c.waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast('success', 'Reminder message copied.');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Clean Manual Mode Info Card */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950">
        <div className="flex items-start gap-3">
          <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div className="text-sm">
            <div className="font-semibold">Manual WhatsApp Reminders (English + తెలుగు)</div>
            <p className="mt-0.5 text-xs leading-relaxed text-emerald-900/80">
              Tap <strong>Send on WhatsApp</strong> next to any renter to open your regular WhatsApp
              app with the pending months and total ₹ balance pre-filled in both English and Telugu.
              No WhatsApp Business API account or fees required.
            </p>
          </div>
        </div>
      </div>

      {/* Pending Reminder List */}
      <div className="rl-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Renters With Pending Balance ({candidates.length})
          </h2>
          <p className="text-xs text-slate-500">
            Only renters with an unpaid balance appear here. Each tap logs the reminder below.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {candidates.map((c) => (
            <div
              key={c.tenant.id}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{c.tenant.full_name}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {c.house?.house_number}
                  </span>
                  <span className="text-xs font-bold text-red-700 tabular-nums">
                    Due: {formatINR(c.totalDue)}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {c.tenant.alternate_phone ? (
                    <select
                      value={c.targetPhone}
                      onChange={(e) =>
                        setSelectedPhones((prev) => ({
                          ...prev,
                          [c.tenant.id]: e.target.value,
                        }))
                      }
                      aria-label={`Select WhatsApp number for ${c.tenant.full_name}`}
                      className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700"
                    >
                      <option value={c.tenant.phone}>{c.tenant.phone} (Primary)</option>
                      <option value={c.tenant.alternate_phone}>
                        {c.tenant.alternate_phone} (Additional)
                      </option>
                    </select>
                  ) : (
                    <span>{c.tenant.phone}</span>
                  )}
                  <span>· {c.unpaid.length} unpaid month(s)</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewData({
                      tenantId: c.tenant.id,
                      tenantName: c.tenant.full_name,
                      phone: c.targetPhone,
                      message: c.message,
                      waUrl: c.waUrl,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5" /> Preview
                </button>

                <button
                  type="button"
                  onClick={() => void handleOpenWhatsApp(c)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-emerald-700"
                >
                  Send on WhatsApp <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {candidates.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-slate-400">
              All rents are paid — no reminders needed.
            </div>
          )}
        </div>
      </div>

      {/* Reminder History */}
      <div className="rl-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Reminder History</h2>
          <p className="text-xs text-slate-500">
            Tracks when you opened WhatsApp to remind each renter.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Date & Time</th>
                <th className="px-4 py-2.5">Renter / House</th>
                <th className="px-4 py-2.5 text-right">Outstanding</th>
                <th className="px-4 py-2.5">Method</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.reminder_logs.map((log) => {
                const t = state.tenants.find((x) => x.id === log.tenant_id);
                const h = state.houses.find((x) => x.id === log.house_id);
                return (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-slate-900">{t?.full_name || '—'}</span>{' '}
                      <span className="text-slate-500">({h?.house_number})</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {formatINR(log.outstanding_amount)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {log.channel === 'whatsapp_click_to_chat' ? 'Manual WhatsApp' : 'Preview'}
                    </td>
                    <td className="px-4 py-2.5">
                      <ReminderStatusBadge status={log.status} channel={log.channel} />
                    </td>
                  </tr>
                );
              })}
              {state.reminder_logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No reminders opened yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Message Preview Modal */}
      {previewData && (
        <Modal
          open
          onClose={() => setPreviewData(null)}
          title={`WhatsApp Message — ${previewData.tenantName}`}
          subtitle={`To: ${previewData.phone}`}
          maxWidth="md"
        >
          <div className="space-y-4">
            <pre className="whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 font-sans text-sm leading-relaxed text-slate-800">
              {previewData.message}
            </pre>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(previewData.message)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Text'}
              </button>
              <a
                href={previewData.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void sendReminder(previewData.tenantId, 'manual', previewData.phone)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700"
              >
                Open in WhatsApp <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
