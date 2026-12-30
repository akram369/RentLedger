import React, { useMemo, useState } from 'react';
import { CalendarPlus, MessageSquare, CheckCircle2, CreditCard } from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { formatBillingMonth, formatDate, formatINR, getCurrentMonthStart } from '../../lib/format';
import { subtractMoney, sumMoney } from '../../lib/money';
import { RentStatusBadge } from '../ui/StatusBadge';

interface PendingRentsPageProps {
  onOpenRecordPayment: (tenantId: string) => void;
  onNavigateReminders: () => void;
}

export const PendingRentsPage: React.FC<PendingRentsPageProps> = ({
  onOpenRecordPayment,
  onNavigateReminders,
}) => {
  const { mode, state, generateMonthlyRents, toast } = useRentLedger();
  const [genMonth, setGenMonth] = useState(getCurrentMonthStart().slice(0, 7));

  const grouped = useMemo(() => {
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
        const overdueCount = unpaid.filter((r) => r.status === 'overdue').length;
        return { tenant: t, house, unpaid, totalDue, overdueCount };
      })
      .filter((g) => g.totalDue > 0)
      .sort((a, b) => b.overdueCount - a.overdueCount || b.totalDue - a.totalDue);
  }, [state]);

  const grandTotal = sumMoney(grouped.map((g) => g.totalDue));

  const handleGenerate = () => {
    const res = generateMonthlyRents(`${genMonth}-01`);
    // In Supabase mode the RPC callback displays the exact created count toast
    if (mode === 'supabase') return;
    if (res.created > 0) {
      toast('success', `Generated ${res.created} rent record(s) for ${formatBillingMonth(`${genMonth}-01`)}.`);
    } else {
      toast('info', `All active tenants already have rent records for ${formatBillingMonth(`${genMonth}-01`)}.`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rl-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">Total Pending & Overdue Balance</div>
          <div className="mt-0.5 text-2xl font-bold text-red-700 tabular-nums">
            {formatINR(grandTotal)}
          </div>
          <div className="text-xs text-slate-500">
            Across {grouped.length} tenant(s) with unpaid rent obligations
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={genMonth}
            onChange={(e) => setGenMonth(e.target.value)}
            aria-label="Billing month to generate"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <CalendarPlus className="h-4 w-4" />
            Generate Month Rents
          </button>
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="rl-card flex flex-col items-center justify-center py-16 text-center">
          <CheckCircle2 className="h-12 w-12 text-emerald-500" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">No Pending Rents</h3>
          <p className="mt-1 text-sm text-slate-500">
            Every active tenant has cleared all generated rent months.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map(({ tenant, house, unpaid, totalDue, overdueCount }) => (
            <div key={tenant.id} className="rl-card overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{tenant.full_name}</h3>
                    <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {house?.house_number}
                    </span>
                    <RentStatusBadge status={overdueCount > 0 ? 'overdue' : 'pending'} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {tenant.phone} · {unpaid.length} unpaid month(s)
                    {overdueCount > 0 ? ` (${overdueCount} overdue)` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="mr-2 text-right">
                    <div className="text-[11px] text-slate-500">Total Outstanding</div>
                    <div className="text-lg font-bold text-red-700 tabular-nums">
                      {formatINR(totalDue)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onNavigateReminders}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Remind
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenRecordPayment(tenant.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Record Payment
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Rent Month</th>
                      <th className="px-5 py-2.5">Due Date</th>
                      <th className="px-5 py-2.5 text-right">Expected</th>
                      <th className="px-5 py-2.5 text-right">Paid</th>
                      <th className="px-5 py-2.5 text-right">Balance</th>
                      <th className="px-5 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unpaid.map((r) => (
                      <tr key={r.id}>
                        <td className="px-5 py-2.5 font-medium text-slate-900">
                          {formatBillingMonth(r.billing_month)}
                        </td>
                        <td className="px-5 py-2.5 text-slate-600">{formatDate(r.due_date)}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums">
                          {formatINR(r.expected_amount)}
                        </td>
                        <td className="px-5 py-2.5 text-right text-emerald-700 tabular-nums">
                          {formatINR(r.paid_amount)}
                        </td>
                        <td className="px-5 py-2.5 text-right font-bold text-red-700 tabular-nums">
                          {formatINR(subtractMoney(r.expected_amount, r.paid_amount))}
                        </td>
                        <td className="px-5 py-2.5">
                          <RentStatusBadge status={r.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
