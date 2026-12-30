import React, { useMemo } from 'react';
import {
  Home,
  IndianRupee,
  AlertCircle,
  Calendar,
  FileDown,
  CheckCircle2,
  MapPin,
  Phone,
  Lock,
} from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { TenantRoute } from '../../types';
import {
  formatBillingMonth,
  formatDate,
  formatINR,
  paymentMethodLabel,
} from '../../lib/format';
import { subtractMoney, sumMoney } from '../../lib/money';
import { RentStatusBadge } from '../ui/StatusBadge';
import { downloadPaymentReceiptPDF, downloadTenantStatementPDF } from '../../lib/pdf';

interface TenantPortalProps {
  route: TenantRoute;
}

export const TenantPortal: React.FC<TenantPortalProps> = ({ route }) => {
  const { state, currentTenantRecord } = useRentLedger();

  // Strictly scoped to the authenticated tenant's own records ONLY
  const tenant = currentTenantRecord;
  const house = useMemo(
    () => (tenant ? state.houses.find((h) => h.id === tenant.house_id) || null : null),
    [state.houses, tenant]
  );

  const myRecords = useMemo(() => {
    if (!tenant) return [];
    return state.rent_records
      .filter((r) => r.tenant_id === tenant.id)
      .sort((a, b) => b.billing_month.localeCompare(a.billing_month));
  }, [state.rent_records, tenant]);

  const myPayments = useMemo(() => {
    if (!tenant) return [];
    return state.payments
      .filter((p) => p.tenant_id === tenant.id)
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date));
  }, [state.payments, tenant]);

  const unpaidRecords = useMemo(
    () =>
      myRecords
        .filter((r) => subtractMoney(r.expected_amount, r.paid_amount) > 0)
        .sort((a, b) => a.billing_month.localeCompare(b.billing_month)),
    [myRecords]
  );

  const outstandingAmount = sumMoney(
    unpaidRecords.map((r) => subtractMoney(r.expected_amount, r.paid_amount))
  );
  const lastPayment = myPayments.find((p) => !p.is_reversal) || null;
  const overdueCount = unpaidRecords.filter((r) => r.status === 'overdue').length;

  // Map each rent record to its latest payment date
  const latestPaymentDateForRecord = (rentRecordId: string): string | null => {
    const payIds = new Set(
      state.payment_allocations
        .filter((a) => a.rent_record_id === rentRecordId && a.allocated_amount > 0)
        .map((a) => a.payment_id)
    );
    const matching = myPayments.filter((p) => payIds.has(p.id) && !p.is_reversal);
    return matching.length > 0 ? matching[0].payment_date : null;
  };

  if (!tenant || !house) {
    return (
      <div className="rl-card p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No Active House Assigned
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Please contact your landlord to link your mobile number to your house record.
        </p>
      </div>
    );
  }

  const overallStatus =
    overdueCount > 0 ? 'overdue' : unpaidRecords.length > 0 ? 'pending' : 'paid';

  // Route: My House
  if (route === 'tenant-house') {
    return (
      <div className="space-y-5">
        <div className="rl-card p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
                <Home className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">House {house.house_number}</h2>
                <p className="text-sm text-slate-500">{house.house_name}</p>
              </div>
            </div>
            <RentStatusBadge status={overallStatus} />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-4">
              <div className="text-xs text-slate-500">Monthly Rent</div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatINR(tenant.monthly_rent)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-4">
              <div className="text-xs text-slate-500">Rent Due Day</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {tenant.due_day}th of every month
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <MapPin className="h-3.5 w-3.5" /> Address
              </div>
              <div className="mt-1 text-sm text-slate-800">{house.address || '—'}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Calendar className="h-3.5 w-3.5" /> Tenancy Started
              </div>
              <div className="mt-1 text-sm text-slate-800">{formatDate(tenant.joining_date)}</div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <Phone className="h-3.5 w-3.5 text-slate-500" />
            Registered Mobile: <span className="font-semibold text-slate-900">{tenant.phone}</span>
            {tenant.alternate_phone && (
              <span className="text-slate-500">
                · Additional: <span className="font-semibold text-slate-900">{tenant.alternate_phone}</span>
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Route: Outstanding Rent
  if (route === 'tenant-outstanding') {
    return (
      <div className="space-y-5">
        <div className="rl-card p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-500">Total Outstanding Balance</div>
              <div
                className={`mt-1 text-3xl font-bold tabular-nums ${
                  outstandingAmount > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {formatINR(outstandingAmount)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {unpaidRecords.length > 0
                  ? `${unpaidRecords.length} unpaid month(s) (${overdueCount} overdue)`
                  : 'All rent dues are completely paid.'}
              </p>
            </div>
            {outstandingAmount === 0 ? (
              <CheckCircle2 className="h-10 w-10 text-emerald-500" />
            ) : (
              <AlertCircle className="h-10 w-10 text-red-500" />
            )}
          </div>
        </div>

        <div className="rl-card overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900">Pending Rent Breakdown</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Rent Month</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-right">Expected</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unpaidRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {formatBillingMonth(r.billing_month)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDate(r.due_date)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(r.expected_amount)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700 tabular-nums">
                      {formatINR(r.paid_amount)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-red-700 tabular-nums">
                      {formatINR(subtractMoney(r.expected_amount, r.paid_amount))}
                    </td>
                    <td className="px-4 py-3">
                      <RentStatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
                {unpaidRecords.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-emerald-700">
                      No outstanding rent due. Thank you!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Route: Download Statements
  if (route === 'tenant-statements') {
    return (
      <div className="space-y-5">
        <div className="rl-card flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Full Monthly Rent Statement</h2>
            <p className="mt-1 text-xs text-slate-500">
              Download your complete PDF statement including monthly dues, balances, and payment history.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadTenantStatementPDF({
                tenant,
                house,
                rentRecords: myRecords,
                payments: myPayments,
              })
            }
            className="inline-flex w-fit items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            <FileDown className="h-4 w-4" /> Download Statement PDF
          </button>
        </div>

        <div className="rl-card overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900">Individual Payment Receipts</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {myPayments.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 px-5 py-3.5"
              >
                <div>
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    {p.receipt_number}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDate(p.payment_date)} · {paymentMethodLabel(p.payment_method)} ·{' '}
                    <span className={p.is_reversal ? 'text-red-600' : 'text-emerald-700 font-semibold'}>
                      {formatINR(p.amount)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadPaymentReceiptPDF({
                      payment: p,
                      tenant,
                      house,
                      allocations: state.payment_allocations.filter((a) => a.payment_id === p.id),
                      rentRecords: myRecords,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5" /> Receipt PDF
                </button>
              </div>
            ))}
            {myPayments.length === 0 && (
              <div className="px-5 py-8 text-center text-sm text-slate-400">
                No payment receipts available yet.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Default: My Dashboard & Payment History (read-only)
  return (
    <div className="space-y-5">
      {/* Welcome Banner */}
      <div className="rl-card bg-slate-900 p-5 text-white sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="text-xs font-medium text-emerald-300">
              House {house.house_number} · Read-Only Tenant Portal
            </div>
            <h2 className="mt-1 text-xl font-bold sm:text-2xl">Welcome, {tenant.full_name}</h2>
          </div>
          <RentStatusBadge status={overallStatus} />
        </div>
      </div>

      {/* Tenant KPI Cards */}
      {route === 'tenant-dashboard' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rl-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>My House</span>
              <Home className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-xl font-bold text-slate-900">{house.house_number}</div>
            <div className="text-xs text-slate-500">{house.house_name}</div>
          </div>

          <div className="rl-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Monthly Rent</span>
              <IndianRupee className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
              {formatINR(tenant.monthly_rent)}
            </div>
            <div className="text-xs text-slate-500">Due on {tenant.due_day}th of month</div>
          </div>

          <div className="rl-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Outstanding Amount</span>
              <AlertCircle
                className={`h-4 w-4 ${outstandingAmount > 0 ? 'text-red-500' : 'text-emerald-500'}`}
              />
            </div>
            <div
              className={`mt-2 text-xl font-bold tabular-nums ${
                outstandingAmount > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {formatINR(outstandingAmount)}
            </div>
            <div className="text-xs text-slate-500">
              {overdueCount > 0 ? `${overdueCount} overdue month(s)` : 'Up to date'}
            </div>
          </div>

          <div className="rl-card p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Last Payment</span>
              <Calendar className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="mt-2 text-xl font-bold text-emerald-700 tabular-nums">
              {lastPayment ? formatINR(lastPayment.amount) : '—'}
            </div>
            <div className="text-xs text-slate-500">
              {lastPayment ? formatDate(lastPayment.payment_date) : 'No payment yet'}
            </div>
          </div>
        </div>
      )}

      {/* Monthly Payment History Table */}
      <div className="rl-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Monthly Payment History</h3>
            <p className="text-xs text-slate-500">Verified ledger maintained by your landlord</p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadTenantStatementPDF({
                tenant,
                house,
                rentRecords: myRecords,
                payments: myPayments,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileDown className="h-3.5 w-3.5" /> Statement PDF
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Rent Month</th>
                <th className="px-4 py-3 text-right">Expected Amount</th>
                <th className="px-4 py-3 text-right">Paid Amount</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3">Payment Status</th>
                <th className="px-4 py-3">Payment Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myRecords.map((r) => {
                const bal = subtractMoney(r.expected_amount, r.paid_amount);
                const pDate = latestPaymentDateForRecord(r.id);
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {formatBillingMonth(r.billing_month)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatINR(r.expected_amount)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-emerald-700 tabular-nums">
                      {formatINR(r.paid_amount)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        bal > 0 ? 'text-red-700' : 'text-slate-400'
                      }`}
                    >
                      {formatINR(bal)}
                    </td>
                    <td className="px-4 py-3">
                      <RentStatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {pDate ? formatDate(pDate) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        For security, you can only view your own house and payment records. If you spot a
        discrepancy, please contact your landlord.
      </div>
    </div>
  );
};
