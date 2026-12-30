import React, { useMemo, useState } from 'react';
import {
  Plus,
  LayoutGrid,
  List,
  Edit3,
  History,
  Home,
  UserMinus,
  MapPin,
  Calendar,
  FileDown,
} from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { House } from '../../types';
import { formatBillingMonth, formatDate, formatINR, paymentMethodLabel } from '../../lib/format';
import { subtractMoney, sumMoney } from '../../lib/money';
import { OccupancyBadge, RentStatusBadge } from '../ui/StatusBadge';
import { ConfirmDialog, Modal } from '../ui/Modal';
import { downloadTenantStatementPDF } from '../../lib/pdf';

interface HousesPageProps {
  onQuickAddPayment: (tenantId: string) => void;
  onNavigateToTenants: () => void;
}

export const HousesPage: React.FC<HousesPageProps> = ({
  onQuickAddPayment,
  onNavigateToTenants,
}) => {
  const { state, addHouse, updateHouse, markHouseVacant } = useRentLedger();
  const [view, setView] = useState<'grid' | 'table'>('table');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<House | null>(null);
  const [historyHouse, setHistoryHouse] = useState<House | null>(null);
  const [vacateTarget, setVacateTarget] = useState<House | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    house_number: '',
    house_name: '',
    monthly_rent: '8000',
    due_day: '5',
    address: '',
    notes: '',
  });

  const openAdd = () => {
    setError(null);
    setForm({
      house_number: '',
      house_name: '',
      monthly_rent: '8000',
      due_day: '5',
      address: '',
      notes: '',
    });
    setShowAdd(true);
  };

  const openEdit = (h: House) => {
    setError(null);
    setForm({
      house_number: h.house_number,
      house_name: h.house_name,
      monthly_rent: String(h.monthly_rent),
      due_day: String(h.due_day),
      address: h.address,
      notes: h.notes,
    });
    setEditing(h);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const rent = Number(form.monthly_rent);
    const dueDay = Number(form.due_day);
    if (!Number.isFinite(rent) || rent < 0) {
      setError('Enter a valid monthly rent amount.');
      return;
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) {
      setError('Due day must be between 1 and 28.');
      return;
    }

    if (editing) {
      const res = updateHouse(editing.id, {
        house_number: form.house_number.trim().toUpperCase(),
        house_name: form.house_name.trim(),
        monthly_rent: rent,
        due_day: dueDay,
        address: form.address.trim(),
        notes: form.notes.trim(),
      });
      if (!res.ok) {
        setError(res.error || 'Could not update house.');
        return;
      }
      setEditing(null);
    } else {
      const res = addHouse({
        house_number: form.house_number.trim().toUpperCase(),
        house_name: form.house_name.trim() || `House ${form.house_number.trim()}`,
        monthly_rent: rent,
        due_day: dueDay,
        address: form.address.trim(),
        occupancy_status: 'vacant',
        notes: form.notes.trim(),
      });
      if (!res.ok) {
        setError(res.error || 'Could not add house.');
        return;
      }
      setShowAdd(false);
    }
  };

  const enriched = useMemo(() => {
    return state.houses.map((house) => {
      const activeTenant = state.tenants.find(
        (t) => t.house_id === house.id && t.status === 'active'
      );
      const records = state.rent_records.filter((r) => r.house_id === house.id);
      const outstanding = sumMoney(
        records.map((r) => Math.max(0, subtractMoney(r.expected_amount, r.paid_amount)))
      );
      const latestRecord = [...records].sort((a, b) =>
        b.billing_month.localeCompare(a.billing_month)
      )[0];
      const hasOverdue = records.some((r) => r.status === 'overdue');
      const status =
        house.occupancy_status === 'vacant'
          ? null
          : hasOverdue
          ? ('overdue' as const)
          : latestRecord?.status || ('pending' as const);

      return { house, activeTenant, outstanding, status };
    });
  }, [state]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-slate-600">
            Manage all {state.houses.length} residential houses, monthly rents, and occupancy.
            Changing rent never modifies historical rent obligations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setView('grid')}
              className={`rounded-md p-1.5 ${
                view === 'grid' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'
              }`}
              aria-label="Card view"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`rounded-md p-1.5 ${
                view === 'table' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'
              }`}
              aria-label="Table view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add House
          </button>
        </div>
      </div>

      {view === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {enriched.map(({ house, activeTenant, outstanding, status }) => (
            <div key={house.id} className="rl-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
                      <Home className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-base font-bold text-slate-900">{house.house_number}</div>
                      <div className="text-xs text-slate-500">{house.house_name}</div>
                    </div>
                  </div>
                  {house.occupancy_status === 'vacant' ? (
                    <OccupancyBadge status="vacant" />
                  ) : (
                    status && <RentStatusBadge status={status} />
                  )}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                  <div>
                    <div className="text-slate-500">Monthly Rent</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                      {formatINR(house.monthly_rent)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Total Outstanding</div>
                    <div
                      className={`mt-0.5 text-sm font-bold tabular-nums ${
                        outstanding > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(outstanding)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Current Tenant:</span>
                    <span className="font-medium text-slate-900">
                      {activeTenant ? activeTenant.full_name : 'Vacant'}
                    </span>
                  </div>
                  {activeTenant && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Mobile:</span>
                      <span className="text-right">
                        {activeTenant.phone}
                        {activeTenant.alternate_phone ? ` / ${activeTenant.alternate_phone}` : ''}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-slate-500">
                      <Calendar className="h-3 w-3" /> Due Day:
                    </span>
                    <span>{house.due_day}th of every month</span>
                  </div>
                  {house.address && (
                    <div className="flex items-start gap-1 pt-0.5 text-slate-500">
                      <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="line-clamp-1">{house.address}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => openEdit(house)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryHouse(house)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <History className="h-3.5 w-3.5" /> History
                </button>
                {activeTenant ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onQuickAddPayment(activeTenant.id)}
                      className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      + Payment
                    </button>
                    <button
                      type="button"
                      onClick={() => setVacateTarget(house)}
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      title="Mark house as vacant"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onNavigateToTenants}
                    className="rounded-md bg-blue-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-900"
                  >
                    Assign Tenant
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rl-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">House</th>
                  <th className="px-4 py-3">Renter</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Mobile Number(s)</th>
                  <th className="px-4 py-3">Due Day</th>
                  <th className="px-4 py-3 text-right">Monthly Rent</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enriched.map(({ house, activeTenant, outstanding, status }) => (
                  <tr key={house.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{house.house_number}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {activeTenant ? (
                        <div className="font-semibold text-slate-900">{activeTenant.full_name}</div>
                      ) : (
                        <span className="text-slate-400">— Vacant —</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{house.address || '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                      {activeTenant ? (
                        <>
                          {activeTenant.phone}
                          {activeTenant.alternate_phone ? ` / ${activeTenant.alternate_phone}` : ''}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{house.due_day}th</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatINR(house.monthly_rent)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        outstanding > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(outstanding)}
                    </td>
                    <td className="px-4 py-3">
                      {house.occupancy_status === 'vacant' ? (
                        <OccupancyBadge status="vacant" />
                      ) : (
                        status && <RentStatusBadge status={status} />
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(house)}
                          className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistoryHouse(house)}
                          className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          History
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit House Modal */}
      <Modal
        open={showAdd || Boolean(editing)}
        onClose={() => {
          setShowAdd(false);
          setEditing(null);
        }}
        title={editing ? `Edit House ${editing.house_number}` : 'Add New House'}
        subtitle={
          editing
            ? 'Updating the monthly rent applies only to future rent records; historical balances remain untouched.'
            : 'Add a residential unit to your RentLedger property portfolio.'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                House Number *
              </label>
              <input
                type="text"
                required
                value={form.house_number}
                onChange={(e) => setForm({ ...form, house_number: e.target.value })}
                placeholder="e.g. H-401"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                House Name / Floor
              </label>
              <input
                type="text"
                value={form.house_name}
                onChange={(e) => setForm({ ...form, house_name: e.target.value })}
                placeholder="e.g. Third Floor — East"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
              />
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

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Property Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Street, Block, Area"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Additional Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="e.g. 2BHK, parking included"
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
              {editing ? 'Save Changes' : 'Add House'}
            </button>
          </div>
        </form>
      </Modal>

      {/* House History Modal */}
      {historyHouse && (
        <Modal
          open
          onClose={() => setHistoryHouse(null)}
          title={`Payment History — ${historyHouse.house_number}`}
          subtitle={`${historyHouse.house_name} · ${historyHouse.address || 'No address set'}`}
          maxWidth="2xl"
        >
          {(() => {
            const recs = state.rent_records
              .filter((r) => r.house_id === historyHouse.id)
              .sort((a, b) => b.billing_month.localeCompare(a.billing_month));
            const pays = state.payments
              .filter((p) => p.house_id === historyHouse.id)
              .sort((a, b) => b.payment_date.localeCompare(a.payment_date));
            const activeTenant = state.tenants.find(
              (t) => t.house_id === historyHouse.id && t.status === 'active'
            );

            return (
              <div className="space-y-5">
                {activeTenant && (
                  <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{activeTenant.full_name}</span>{' '}
                      <span className="text-slate-500">· Joined {formatDate(activeTenant.joining_date)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTenantStatementPDF({
                          tenant: activeTenant,
                          house: historyHouse,
                          rentRecords: recs.filter((r) => r.tenant_id === activeTenant.id),
                          payments: pays.filter((p) => p.tenant_id === activeTenant.id),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <FileDown className="h-3.5 w-3.5" /> PDF Statement
                    </button>
                  </div>
                )}

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Monthly Rent Ledger
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Month</th>
                          <th className="px-3 py-2 text-right">Expected</th>
                          <th className="px-3 py-2 text-right">Paid</th>
                          <th className="px-3 py-2 text-right">Balance</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {recs.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-2 font-medium text-slate-900">
                              {formatBillingMonth(r.billing_month)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatINR(r.expected_amount)}
                            </td>
                            <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">
                              {formatINR(r.paid_amount)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {formatINR(subtractMoney(r.expected_amount, r.paid_amount))}
                            </td>
                            <td className="px-3 py-2">
                              <RentStatusBadge status={r.status} />
                            </td>
                          </tr>
                        ))}
                        {recs.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                              No rent records for this house yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Payment Transactions
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Receipt #</th>
                          <th className="px-3 py-2">Method</th>
                          <th className="px-3 py-2">Recorded By</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pays.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2">{formatDate(p.payment_date)}</td>
                            <td className="px-3 py-2 font-mono text-[11px]">{p.receipt_number}</td>
                            <td className="px-3 py-2">{paymentMethodLabel(p.payment_method)}</td>
                            <td className="px-3 py-2">{p.recorded_by_name}</td>
                            <td
                              className={`px-3 py-2 text-right font-semibold tabular-nums ${
                                p.is_reversal ? 'text-red-600' : 'text-emerald-700'
                              }`}
                            >
                              {formatINR(p.amount)}
                            </td>
                          </tr>
                        ))}
                        {pays.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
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
          })()}
        </Modal>
      )}

      {/* Mark Vacant Confirm */}
      <ConfirmDialog
        open={Boolean(vacateTarget)}
        onClose={() => setVacateTarget(null)}
        onConfirm={() => {
          if (vacateTarget) markHouseVacant(vacateTarget.id);
          setVacateTarget(null);
        }}
        title={`Mark ${vacateTarget?.house_number || ''} as Vacant?`}
        description="The current active tenant will be marked inactive and historical rent/payment records will remain preserved for auditing."
        confirmLabel="Mark Vacant"
        tone="danger"
      />
    </div>
  );
};
