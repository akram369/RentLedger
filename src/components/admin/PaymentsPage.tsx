import React, { useMemo, useState } from 'react';
import { Plus, FileDown, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { Payment, PaymentMethod } from '../../types';
import {
  formatBillingMonth,
  formatDate,
  formatINR,
  paymentMethodLabel,
} from '../../lib/format';
import { sumMoney } from '../../lib/money';
import { downloadPaymentReceiptPDF } from '../../lib/pdf';
import { Modal } from '../ui/Modal';

interface PaymentsPageProps {
  onOpenRecordPayment: (tenantId?: string) => void;
}

export const PaymentsPage: React.FC<PaymentsPageProps> = ({ onOpenRecordPayment }) => {
  const { state, reversePayment } = useRentLedger();
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [houseFilter, setHouseFilter] = useState<string>('all');
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseErr, setReverseErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reversedIds = useMemo(
    () => new Set(state.payments.filter((p) => p.reverses_payment_id).map((p) => p.reverses_payment_id!)),
    [state.payments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.payments]
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.created_at.localeCompare(a.created_at))
      .filter((p) => {
        if (methodFilter !== 'all' && p.payment_method !== methodFilter) return false;
        if (houseFilter !== 'all' && p.house_id !== houseFilter) return false;
        if (!q) return true;
        const t = state.tenants.find((x) => x.id === p.tenant_id);
        const h = state.houses.find((x) => x.id === p.house_id);
        return (
          p.receipt_number.toLowerCase().includes(q) ||
          (p.reference_number?.toLowerCase().includes(q) ?? false) ||
          (t?.full_name.toLowerCase().includes(q) ?? false) ||
          (h?.house_number.toLowerCase().includes(q) ?? false) ||
          p.recorded_by_name.toLowerCase().includes(q)
        );
      });
  }, [state, search, methodFilter, houseFilter]);

  const netCollected = sumMoney(filtered.map((p) => p.amount));

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setBusy(true);
    setReverseErr(null);
    const res = await reversePayment(reverseTarget.id, reverseReason);
    setBusy(false);
    if (!res.ok) {
      setReverseErr(res.error || 'Could not reverse payment.');
      return;
    }
    setReverseTarget(null);
    setReverseReason('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Receipt #, ref, tenant, house..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-800"
            />
          </div>
          <select
            value={houseFilter}
            onChange={(e) => setHouseFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">All Houses</option>
            {state.houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.house_number}
              </option>
            ))}
          </select>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">All Methods</option>
            <option value="cash">Cash</option>
            <option value="gpay">Google Pay</option>
            <option value="phonepe">PhonePe</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="other">Other</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => onOpenRecordPayment()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Record Payment
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-slate-600">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Immutable payment ledger — historical records are never deleted. Corrections create a
          reversal transaction with audit history.
        </div>
        <div className="font-semibold text-slate-900 tabular-nums">
          Net Total ({filtered.length} entries):{' '}
          <span className="text-emerald-700">{formatINR(netCollected)}</span>
        </div>
      </div>

      <div className="rl-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Receipt #</th>
                <th className="px-4 py-3">Tenant / House</th>
                <th className="px-4 py-3">Allocations</th>
                <th className="px-4 py-3">Date / Method</th>
                <th className="px-4 py-3">Recorded By</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const tenant = state.tenants.find((t) => t.id === p.tenant_id);
                const house = state.houses.find((h) => h.id === p.house_id);
                const allocs = state.payment_allocations.filter((a) => a.payment_id === p.id);
                const isAlreadyReversed = reversedIds.has(p.id);

                return (
                  <tr key={p.id} className={p.is_reversal ? 'bg-red-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {p.receipt_number}
                      </div>
                      {p.reference_number && (
                        <div className="text-[11px] text-slate-500">Ref: {p.reference_number}</div>
                      )}
                      {p.is_reversal && (
                        <span className="mt-1 inline-block rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                          REVERSAL
                        </span>
                      )}
                      {isAlreadyReversed && (
                        <span className="mt-1 inline-block rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          REVERSED
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{tenant?.full_name || '—'}</div>
                      <div className="text-xs text-slate-500">{house?.house_number}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {allocs.map((a) => {
                          const rr = state.rent_records.find((r) => r.id === a.rent_record_id);
                          return (
                            <span
                              key={a.id}
                              className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700 tabular-nums"
                            >
                              {rr ? formatBillingMonth(rr.billing_month).slice(0, 3) + ' ' + rr.billing_month.slice(2, 4) : 'Rent'}
                              : {formatINR(a.allocated_amount)}
                            </span>
                          );
                        })}
                      </div>
                      {p.notes && <div className="mt-1 text-[11px] text-slate-500">{p.notes}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      <div>{formatDate(p.payment_date)}</div>
                      <div className="text-slate-400">{paymentMethodLabel(p.payment_method)}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.recorded_by_name}</td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums ${
                        p.is_reversal ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(p.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        {tenant && house && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadPaymentReceiptPDF({
                                payment: p,
                                tenant,
                                house,
                                allocations: allocs,
                                rentRecords: state.rent_records,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Download PDF receipt"
                          >
                            <FileDown className="h-3.5 w-3.5" /> PDF
                          </button>
                        )}
                        {!p.is_reversal && !isAlreadyReversed && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTarget(p);
                              setReverseReason('');
                              setReverseErr(null);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                            title="Reverse payment"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-400">
                    No matching payments found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reverse Payment Modal */}
      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Reverse Payment ${reverseTarget?.receipt_number || ''}`}
        subtitle="Creates a negative reversal transaction and restores unpaid rent balances. Original record stays intact."
        maxWidth="md"
      >
        <form onSubmit={(e) => void handleConfirmReverse(e)} className="space-y-4">
          <div className="rounded-lg bg-red-50 p-3 text-xs text-red-800">
            Reversing <strong>{reverseTarget && formatINR(reverseTarget.amount)}</strong> recorded
            on {formatDate(reverseTarget?.payment_date)}. This action is logged permanently in the
            audit trail.
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Reason for Reversal *
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g. Cheque bounced, duplicate entry, wrong tenant selected..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-red-600"
            />
          </div>
          {reverseErr && <p className="text-xs font-medium text-red-600">{reverseErr}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReverseTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {busy ? 'Reversing...' : 'Confirm Reversal'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
