import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, FileDown, Wand2 } from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { Payment, PaymentMethod } from '../../types';
import {
  formatBillingMonth,
  formatDate,
  formatINR,
  generateId,
  getTodayISO,
} from '../../lib/format';
import { moneyEquals, roundMoney, subtractMoney, sumMoney } from '../../lib/money';
import { Modal } from '../ui/Modal';
import { RentStatusBadge } from '../ui/StatusBadge';
import { downloadPaymentReceiptPDF } from '../../lib/pdf';

interface RecordPaymentModalProps {
  open: boolean;
  onClose: () => void;
  initialTenantId?: string;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  open,
  onClose,
  initialTenantId,
}) => {
  const { state, currentUser, recordPayment } = useRentLedger();
  const activeTenants = state.tenants.filter((t) => t.status === 'active');
  const admins = state.profiles.filter((p) => p.role === 'admin' && p.is_active);

  const [tenantId, setTenantId] = useState(initialTenantId || activeTenants[0]?.id || '');
  const [amountStr, setAmountStr] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [method, setMethod] = useState<PaymentMethod>('gpay');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [recordedById, setRecordedById] = useState(currentUser?.id || admins[0]?.id || '');
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedPayment, setSavedPayment] = useState<Payment | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateId('idem'));

  useEffect(() => {
    if (open) {
      const nextTenant = initialTenantId || activeTenants[0]?.id || '';
      setTenantId(nextTenant);
      setAmountStr('');
      setPaymentDate(getTodayISO());
      setMethod('gpay');
      setReferenceNumber('');
      setNotes('');
      setRecordedById(currentUser?.id || admins[0]?.id || '');
      setAllocMap({});
      setError(null);
      setConfirming(false);
      setSavedPayment(null);
      setIdempotencyKey(generateId('idem'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTenantId]);

  const selectedTenant = state.tenants.find((t) => t.id === tenantId);
  const assignedHouse = selectedTenant
    ? state.houses.find((h) => h.id === selectedTenant.house_id)
    : null;

  const unpaidRecords = useMemo(() => {
    if (!tenantId) return [];
    return state.rent_records
      .filter((r) => r.tenant_id === tenantId && subtractMoney(r.expected_amount, r.paid_amount) > 0)
      .sort((a, b) => a.billing_month.localeCompare(b.billing_month));
  }, [state.rent_records, tenantId]);

  const totalOutstanding = sumMoney(
    unpaidRecords.map((r) => subtractMoney(r.expected_amount, r.paid_amount))
  );

  const enteredAmount = roundMoney(Number(amountStr) || 0);
  const allocList = unpaidRecords.map((r) => ({
    record: r,
    remaining: subtractMoney(r.expected_amount, r.paid_amount),
    allocated: roundMoney(Number(allocMap[r.id]) || 0),
  }));
  const totalAllocated = sumMoney(allocList.map((a) => a.allocated));
  const unallocated = subtractMoney(enteredAmount, totalAllocated);

  // Explicit helper button (admin must consciously click it — never silently assumed!)
  const handleSuggestOldestFirst = () => {
    setError(null);
    if (enteredAmount <= 0) {
      setError('Enter the payment amount first to preview an oldest-first allocation.');
      return;
    }
    let left = enteredAmount;
    const next: Record<string, string> = {};
    for (const item of allocList) {
      if (left <= 0) break;
      const take = Math.min(left, item.remaining);
      next[item.record.id] = String(roundMoney(take));
      left = subtractMoney(left, take);
    }
    setAllocMap(next);
  };

  const handleValidateBeforeConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedTenant) {
      setError('Please select a tenant.');
      return;
    }
    if (enteredAmount <= 0) {
      setError('Payment amount must be greater than ₹0.');
      return;
    }
    if (enteredAmount > totalOutstanding) {
      setError(
        `Payment amount (${formatINR(enteredAmount)}) exceeds total outstanding balance (${formatINR(totalOutstanding)}).`
      );
      return;
    }
    for (const item of allocList) {
      if (item.allocated < 0) {
        setError('Allocation amounts cannot be negative.');
        return;
      }
      if (item.allocated > item.remaining) {
        setError(
          `Allocation for ${formatBillingMonth(item.record.billing_month)} exceeds remaining balance (${formatINR(item.remaining)}).`
        );
        return;
      }
    }
    if (totalAllocated <= 0) {
      setError('Explicitly allocate this payment to at least one rent month before saving.');
      return;
    }
    if (!moneyEquals(totalAllocated, enteredAmount)) {
      setError(
        `Allocation mismatch: allocated ${formatINR(totalAllocated)} of ${formatINR(enteredAmount)}. Remaining to allocate: ${formatINR(unallocated)}.`
      );
      return;
    }

    setConfirming(true);
  };

  const handleConfirmSubmit = async () => {
    setBusy(true);
    setError(null);
    const res = await recordPayment({
      tenant_id: tenantId,
      amount: enteredAmount,
      payment_date: paymentDate,
      payment_method: method,
      allocations: allocList
        .filter((a) => a.allocated > 0)
        .map((a) => ({ rent_record_id: a.record.id, allocated_amount: a.allocated })),
      reference_number: referenceNumber || undefined,
      notes,
      recorded_by_id: recordedById,
      idempotency_key: idempotencyKey,
    });
    setBusy(false);
    setConfirming(false);

    if (!res.ok) {
      setError(res.error || 'Failed to record payment.');
      return;
    }
    setSavedPayment(res.payment || null);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={savedPayment ? 'Payment Recorded Successfully' : 'Record Rent Payment'}
      subtitle={
        savedPayment
          ? `Receipt #${savedPayment.receipt_number}`
          : 'Explicitly allocate the received amount across one or more rent months.'
      }
      maxWidth="2xl"
    >
      {savedPayment && selectedTenant && assignedHouse ? (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums">
              {formatINR(savedPayment.amount)}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Received from <span className="font-semibold">{selectedTenant.full_name}</span> (
              {assignedHouse.house_number}) on {formatDate(savedPayment.payment_date)}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-500">
              Receipt #: {savedPayment.receipt_number}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                downloadPaymentReceiptPDF({
                  payment: savedPayment,
                  tenant: selectedTenant,
                  house: assignedHouse,
                  allocations: state.payment_allocations.filter(
                    (a) => a.payment_id === savedPayment.id
                  ),
                  rentRecords: state.rent_records,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              <FileDown className="h-4 w-4" /> Download PDF Receipt
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Done
            </button>
          </div>
        </div>
      ) : confirming ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-sm text-slate-800">
            <div className="font-semibold text-blue-950">Confirm Payment & Allocation</div>
            <p className="mt-1 text-xs text-slate-600">
              Please double-check every month allocation below. Recorded payments cannot be deleted
              (corrections use reversal transactions with audit history).
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-slate-500">Tenant:</span>{' '}
                <span className="font-semibold">{selectedTenant?.full_name}</span>
              </div>
              <div>
                <span className="text-slate-500">House:</span>{' '}
                <span className="font-semibold">{assignedHouse?.house_number}</span>
              </div>
              <div>
                <span className="text-slate-500">Total Amount:</span>{' '}
                <span className="font-bold text-emerald-700">{formatINR(enteredAmount)}</span>
              </div>
              <div>
                <span className="text-slate-500">Payment Date:</span>{' '}
                <span className="font-semibold">{formatDate(paymentDate)}</span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
              Confirmed Month-by-Month Allocations
            </div>
            <div className="divide-y divide-slate-100">
              {allocList
                .filter((a) => a.allocated > 0)
                .map(({ record, remaining, allocated }) => {
                  const afterBal = subtractMoney(remaining, allocated);
                  return (
                    <div
                      key={record.id}
                      className="flex items-center justify-between px-3 py-2.5 text-xs"
                    >
                      <span className="font-medium text-slate-900">
                        {formatBillingMonth(record.billing_month)}
                      </span>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-emerald-700">{formatINR(allocated)}</span>
                        <span className="ml-2 text-slate-500">
                          (Balance after: {formatINR(afterBal)})
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to Edit
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmSubmit()}
              disabled={busy}
              className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Confirm & Record Payment'}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleValidateBeforeConfirm} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Tenant *</label>
              <select
                required
                value={tenantId}
                onChange={(e) => {
                  setTenantId(e.target.value);
                  setAllocMap({});
                  setError(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-800"
              >
                <option value="">Select tenant...</option>
                {activeTenants.map((t) => {
                  const h = state.houses.find((x) => x.id === t.house_id);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({h?.house_number})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Assigned House (Auto)
              </label>
              <input
                type="text"
                readOnly
                value={
                  assignedHouse
                    ? `${assignedHouse.house_number} — ${assignedHouse.house_name} (Due: ${formatINR(totalOutstanding)})`
                    : '—'
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Payment Amount (₹) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="e.g. 16000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-blue-800"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Payment Date *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Payment Method *
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-800"
              >
                <option value="cash">Cash</option>
                <option value="gpay">Google Pay</option>
                <option value="phonepe">PhonePe</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Recorded By (Admin) *
              </label>
              <select
                value={recordedById}
                onChange={(e) => setRecordedById(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-800"
              >
                {admins.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Transaction Reference # (Optional)
              </label>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="UPI Ref / UTR / Cheque #"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
          </div>

          {/* Explicit Month-by-Month Allocation Section */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                  Explicit Rent Month Allocation *
                </h3>
                <p className="text-[11px] text-slate-500">
                  Allocate every rupee to specific month(s). Supports multi-month and partial
                  payments.
                </p>
              </div>
              {unpaidRecords.length > 0 && (
                <button
                  type="button"
                  onClick={handleSuggestOldestFirst}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-50"
                >
                  <Wand2 className="h-3.5 w-3.5" /> Suggest Oldest First
                </button>
              )}
            </div>

            {unpaidRecords.length === 0 ? (
              <p className="rounded-md bg-white p-4 text-center text-xs text-slate-500">
                No unpaid rent records exist for this tenant.
              </p>
            ) : (
              <div className="space-y-2">
                {allocList.map(({ record, remaining }) => {
                  const val = allocMap[record.id] ?? '';
                  return (
                    <div
                      key={record.id}
                      className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-2.5">
                        <RentStatusBadge status={record.status} />
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {formatBillingMonth(record.billing_month)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Expected {formatINR(record.expected_amount)} · Paid{' '}
                            {formatINR(record.paid_amount)} · Balance{' '}
                            <span className="font-semibold text-red-700">
                              {formatINR(remaining)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setAllocMap((prev) => ({
                              ...prev,
                              [record.id]: String(remaining),
                            }))
                          }
                          className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Full
                        </button>
                        <input
                          type="number"
                          min="0"
                          max={remaining}
                          step="0.01"
                          value={val}
                          onChange={(e) =>
                            setAllocMap((prev) => ({ ...prev, [record.id]: e.target.value }))
                          }
                          placeholder="0"
                          aria-label={`Allocate for ${formatBillingMonth(record.billing_month)}`}
                          className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-blue-800"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs">
              <div>
                Allocated:{' '}
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatINR(totalAllocated)}
                </span>{' '}
                of{' '}
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatINR(enteredAmount)}
                </span>
              </div>
              <div
                className={`font-semibold tabular-nums ${
                  enteredAmount > 0 && moneyEquals(unallocated, 0)
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {enteredAmount > 0 && moneyEquals(unallocated, 0)
                  ? 'Allocation balanced ✓'
                  : `Unallocated: ${formatINR(unallocated)}`}
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={unpaidRecords.length === 0}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Review & Confirm Allocation
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};
