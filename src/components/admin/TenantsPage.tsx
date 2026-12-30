import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Edit3,
  History,
  UserX,
  FileDown,
  Search,
  Bell,
  BellOff,
  Phone,
  ArrowLeft,
} from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { RentStatus, Tenant } from '../../types';
import {
  formatBillingMonth,
  formatDate,
  formatINR,
  getTodayISO,
  paymentMethodLabel,
} from '../../lib/format';
import { subtractMoney, sumMoney } from '../../lib/money';
import { RentStatusBadge, TenantStatusBadge } from '../ui/StatusBadge';
import { ConfirmDialog, Modal } from '../ui/Modal';
import { downloadPaymentReceiptPDF, downloadTenantStatementPDF } from '../../lib/pdf';

interface TenantsPageProps {
  onQuickAddPayment: (tenantId: string) => void;
}

export const TenantsPage: React.FC<TenantsPageProps> = ({ onQuickAddPayment }) => {
  const { state, addTenant, updateTenant, deactivateTenant } = useRentLedger();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Tenant | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Tenant | null>(null);
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters for individual tenant history
  const [histYear, setHistYear] = useState<string>('all');
  const [histMonth, setHistMonth] = useState<string>('all');
  const [histStatus, setHistStatus] = useState<'all' | RentStatus>('all');

  const vacantHouses = state.houses.filter(
    (h) => !state.tenants.some((t) => t.house_id === h.id && t.status === 'active')
  );

  const [form, setForm] = useState({
    house_id: vacantHouses[0]?.id || '',
    full_name: '',
    phone: '',
    alternate_phone: '',
    monthly_rent: '3000',
    joining_date: getTodayISO(),
    due_day: '1',
    whatsapp_reminders_enabled: true,
    notes: '',
  });

  const openAdd = () => {
    setError(null);
    const firstVacant = vacantHouses[0];
    setForm({
      house_id: firstVacant?.id || '',
      full_name: '',
      phone: '',
      alternate_phone: '',
      monthly_rent: firstVacant ? String(firstVacant.monthly_rent) : '3000',
      joining_date: getTodayISO(),
      due_day: firstVacant ? String(firstVacant.due_day) : '1',
      whatsapp_reminders_enabled: true,
      notes: '',
    });
    setShowAdd(true);
  };

  const openEdit = (t: Tenant) => {
    setError(null);
    setForm({
      house_id: t.house_id,
      full_name: t.full_name,
      phone: t.phone,
      alternate_phone: t.alternate_phone || '',
      monthly_rent: String(t.monthly_rent),
      joining_date: t.joining_date,
      due_day: String(t.due_day),
      whatsapp_reminders_enabled: t.whatsapp_reminders_enabled,
      notes: t.notes,
    });
    setEditing(t);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const rent = Number(form.monthly_rent);
    const dueDay = Number(form.due_day);
    if (!form.house_id) {
      setError('Select a house.');
      return;
    }
    if (!Number.isFinite(rent) || rent < 0) {
      setError('Enter a valid monthly rent.');
      return;
    }

    if (editing) {
      const res = updateTenant(editing.id, {
        house_id: form.house_id,
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        alternate_phone: form.alternate_phone.trim() || null,
        monthly_rent: rent,
        joining_date: form.joining_date,
        due_day: dueDay,
        whatsapp_reminders_enabled: form.whatsapp_reminders_enabled,
        notes: form.notes.trim(),
      });
      if (!res.ok) {
        setError(res.error || 'Could not update tenant.');
        return;
      }
      setEditing(null);
    } else {
      const res = addTenant({
        house_id: form.house_id,
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        alternate_phone: form.alternate_phone.trim() || null,
        monthly_rent: rent,
        joining_date: form.joining_date,
        due_day: dueDay,
        whatsapp_reminders_enabled: form.whatsapp_reminders_enabled,
        notes: form.notes.trim(),
        generate_current_month_rent: true,
      });
      if (!res.ok) {
        setError(res.error || 'Could not add tenant.');
        return;
      }
      setShowAdd(false);
    }
  };

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tenants.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      const h = state.houses.find((x) => x.id === t.house_id);
      return (
        t.full_name.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        (t.alternate_phone?.toLowerCase().includes(q) ?? false) ||
        (h?.house_number.toLowerCase().includes(q) ?? false)
      );
    });
  }, [state.tenants, state.houses, search, statusFilter]);

  // Individual tenant payment history view
  const selectedTenant = state.tenants.find((t) => t.id === selectedTenantId);
  if (selectedTenant) {
    const house = state.houses.find((h) => h.id === selectedTenant.house_id);
    const allRecs = state.rent_records
      .filter((r) => r.tenant_id === selectedTenant.id)
      .sort((a, b) => a.billing_month.localeCompare(b.billing_month));
    const allPays = state.payments
      .filter((p) => p.tenant_id === selectedTenant.id)
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date));

    const totalExpected = sumMoney(allRecs.map((r) => r.expected_amount));
    const totalPaid = sumMoney(allRecs.map((r) => r.paid_amount));
    const outstanding = subtractMoney(totalExpected, totalPaid);
    const overdueMonths = allRecs.filter((r) => r.status === 'overdue').length;
    const lastPayment = allPays.find((p) => !p.is_reversal);

    const years = Array.from(new Set(allRecs.map((r) => r.billing_month.slice(0, 4))));
    const filteredRecs = allRecs.filter((r) => {
      if (histYear !== 'all' && !r.billing_month.startsWith(histYear)) return false;
      if (histMonth !== 'all' && r.billing_month.slice(5, 7) !== histMonth) return false;
      if (histStatus !== 'all' && r.status !== histStatus) return false;
      return true;
    });

    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setSelectedTenantId(null)}
            className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Tenants
          </button>
          <div className="flex flex-wrap gap-2">
            {house && (
              <button
                type="button"
                onClick={() =>
                  downloadTenantStatementPDF({
                    tenant: selectedTenant,
                    house,
                    rentRecords: allRecs,
                    payments: allPays,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileDown className="h-4 w-4" /> Download PDF Statement
              </button>
            )}
            <button
              type="button"
              onClick={() => onQuickAddPayment(selectedTenant.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Record Payment
            </button>
          </div>
        </div>

        <div className="rl-card p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">{selectedTenant.full_name}</h2>
                <TenantStatusBadge status={selectedTenant.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                House {house?.house_number} ({house?.house_name}) · {selectedTenant.phone} · Joined{' '}
                {formatDate(selectedTenant.joining_date)} · Due on {selectedTenant.due_day}th
              </p>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-xs text-slate-500">Monthly Rent</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {formatINR(selectedTenant.monthly_rent)}
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Total Rent Due</div>
              <div className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {formatINR(totalExpected)}
              </div>
            </div>
            <div className="rounded-lg bg-emerald-50 p-3">
              <div className="text-xs text-emerald-700">Total Paid</div>
              <div className="mt-1 text-base font-bold text-emerald-800 tabular-nums">
                {formatINR(totalPaid)}
              </div>
            </div>
            <div className="rounded-lg bg-red-50 p-3">
              <div className="text-xs text-red-700">Current Outstanding</div>
              <div className="mt-1 text-base font-bold text-red-800 tabular-nums">
                {formatINR(outstanding)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Last Payment Date</div>
              <div className="mt-1 text-sm font-semibold text-slate-900">
                {lastPayment ? formatDate(lastPayment.payment_date) : '—'}
              </div>
            </div>
            <div className="rounded-lg bg-amber-50 p-3">
              <div className="text-xs text-amber-800">Overdue Months</div>
              <div className="mt-1 text-base font-bold text-amber-900 tabular-nums">
                {overdueMonths}
              </div>
            </div>
          </div>
        </div>

        {/* Monthly Table with Filters */}
        <div className="rl-card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Monthly Payment History</h3>
            <div className="flex flex-wrap gap-2">
              <select
                value={histMonth}
                onChange={(e) => setHistMonth(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Months</option>
                {Array.from({ length: 12 }, (_, i) => {
                  const val = String(i + 1).padStart(2, '0');
                  const label = new Date(2026, i, 1).toLocaleString('en-IN', { month: 'long' });
                  return (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  );
                })}
              </select>
              <select
                value={histYear}
                onChange={(e) => setHistYear(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Years</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <select
                value={histStatus}
                onChange={(e) => setHistStatus(e.target.value as 'all' | RentStatus)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="pending">Pending</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-4 py-2.5">Due Date</th>
                  <th className="px-4 py-2.5 text-right">Expected Rent</th>
                  <th className="px-4 py-2.5 text-right">Paid Amount</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecs.map((r) => {
                  const bal = subtractMoney(r.expected_amount, r.paid_amount);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {formatBillingMonth(r.billing_month)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDate(r.due_date)}</td>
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
                    </tr>
                  );
                })}
                {filteredRecs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400">
                      No rent records match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Payment Receipts */}
        <div className="rl-card overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900">Payment Receipts & Transactions</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Receipt #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Recorded By</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allPays.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">{p.receipt_number}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDate(p.payment_date)}</td>
                    <td className="px-4 py-3 text-xs">{paymentMethodLabel(p.payment_method)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.recorded_by_name}</td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        p.is_reversal ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(p.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {house && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadPaymentReceiptPDF({
                              payment: p,
                              tenant: selectedTenant,
                              house,
                              allocations: state.payment_allocations.filter(
                                (a) => a.payment_id === p.id
                              ),
                              rentRecords: allRecs,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FileDown className="h-3.5 w-3.5" /> PDF
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {allPays.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-400">
                      No payments recorded yet.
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, or house..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-800"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openAdd}
          disabled={vacantHouses.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          title={vacantHouses.length === 0 ? 'All houses currently have active tenants' : ''}
        >
          <UserPlus className="h-4 w-4" />
          Add Tenant
        </button>
      </div>

      <div className="rl-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Tenant</th>
                <th className="px-4 py-3">House</th>
                <th className="px-4 py-3 text-right">Monthly Rent</th>
                <th className="px-4 py-3">Joined / Due</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3">WhatsApp</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTenants.map((t) => {
                const house = state.houses.find((h) => h.id === t.house_id);
                const recs = state.rent_records.filter((r) => r.tenant_id === t.id);
                const outstanding = sumMoney(
                  recs.map((r) => Math.max(0, subtractMoney(r.expected_amount, r.paid_amount)))
                );
                return (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{t.full_name}</div>
                      <div className="flex items-center gap-1 text-xs text-slate-500">
                        <Phone className="h-3 w-3" /> {t.phone}
                      </div>
                      {t.alternate_phone && (
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          Alt: {t.alternate_phone}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-900">{house?.house_number || '—'}</div>
                      <div className="text-slate-500">{house?.house_name}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatINR(t.monthly_rent)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{formatDate(t.joining_date)}</div>
                      <div className="text-slate-400">Due: {t.due_day}th</div>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        outstanding > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(outstanding)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() =>
                          updateTenant(t.id, {
                            whatsapp_reminders_enabled: !t.whatsapp_reminders_enabled,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          t.whatsapp_reminders_enabled
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'
                        }`}
                      >
                        {t.whatsapp_reminders_enabled ? (
                          <>
                            <Bell className="h-3 w-3" /> On
                          </>
                        ) : (
                          <>
                            <BellOff className="h-3 w-3" /> Off
                          </>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <TenantStatusBadge status={t.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedTenantId(t.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-blue-800 hover:bg-blue-50"
                        >
                          <History className="h-3.5 w-3.5" /> Ledger
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                          title="Edit tenant"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {t.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => setDeactivateTarget(t)}
                            className="rounded border border-slate-200 p-1 text-red-600 hover:bg-red-50"
                            title="Deactivate tenant"
                          >
                            <UserX className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredTenants.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                    No tenants found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Tenant Modal */}
      <Modal
        open={showAdd || Boolean(editing)}
        onClose={() => {
          setShowAdd(false);
          setEditing(null);
        }}
        title={editing ? `Edit Tenant — ${editing.full_name}` : 'Add New Tenant'}
        subtitle="Each house enforces one active tenant at a time."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Tenant full name"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Primary Mobile Number *
              </label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="10-digit mobile number"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Additional Mobile Number (Optional)
              </label>
              <input
                type="tel"
                value={form.alternate_phone}
                onChange={(e) => setForm({ ...form, alternate_phone: e.target.value })}
                placeholder="Second number for same house"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Assigned House *
              </label>
              <select
                required
                value={form.house_id}
                onChange={(e) => {
                  const h = state.houses.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    house_id: e.target.value,
                    monthly_rent: !editing && h ? String(h.monthly_rent) : form.monthly_rent,
                    due_day: !editing && h ? String(h.due_day) : form.due_day,
                  });
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-800"
              >
                <option value="">Select house...</option>
                {state.houses
                  .filter((h) => {
                    if (editing && h.id === editing.house_id) return true;
                    return !state.tenants.some((t) => t.house_id === h.id && t.status === 'active');
                  })
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.house_number} — {h.house_name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Monthly Rent (₹) *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.monthly_rent}
                onChange={(e) => setForm({ ...form, monthly_rent: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Joining Date *
              </label>
              <input
                type="date"
                required
                value={form.joining_date}
                onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Rent Due Day (1–28) *
              </label>
              <input
                type="number"
                min="1"
                max="28"
                required
                value={form.due_day}
                onChange={(e) => setForm({ ...form, due_day: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={form.whatsapp_reminders_enabled}
              onChange={(e) =>
                setForm({ ...form, whatsapp_reminders_enabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300"
            />
            Enable automated WhatsApp rent reminders for this tenant
          </label>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
            />
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowAdd(false);
                setEditing(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              {editing ? 'Save Tenant' : 'Add Tenant'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => {
          if (deactivateTarget) deactivateTenant(deactivateTarget.id);
          setDeactivateTarget(null);
        }}
        title={`Deactivate ${deactivateTarget?.full_name || ''}?`}
        description="The tenant's access will be deactivated and their assigned house will become vacant. All historical rent records and payment receipts remain preserved."
        confirmLabel="Deactivate Tenant"
        tone="danger"
      />
    </div>
  );
};
