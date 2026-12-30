import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { RentStatus } from '../../types';
import {
  formatBillingMonth,
  formatDate,
  formatINR,
  formatINRPlain,
  paymentMethodLabel,
  rentStatusLabel,
} from '../../lib/format';
import { subtractMoney, sumMoney } from '../../lib/money';
import { downloadCSV, downloadTableReportPDF } from '../../lib/pdf';

type ReportTab =
  | 'monthly'
  | 'yearly'
  | 'housewise'
  | 'outstanding'
  | 'delayed'
  | 'partial'
  | 'transactions';

const TABS: { id: ReportTab; label: string }[] = [
  { id: 'monthly', label: 'Monthly Collection' },
  { id: 'yearly', label: 'Yearly Collection' },
  { id: 'housewise', label: 'House-wise' },
  { id: 'outstanding', label: 'Tenant Outstanding' },
  { id: 'delayed', label: 'Delayed Payments' },
  { id: 'partial', label: 'Partial Payments' },
  { id: 'transactions', label: 'All Transactions' },
];

export const ReportsPage: React.FC = () => {
  const { state } = useRentLedger();
  const [tab, setTab] = useState<ReportTab>('monthly');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [houseFilter, setHouseFilter] = useState<string>('all');
  const [tenantFilter, setTenantFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RentStatus>('all');

  const years = useMemo(
    () => Array.from(new Set(state.rent_records.map((r) => r.billing_month.slice(0, 4)))).sort().reverse(),
    [state.rent_records]
  );

  const filteredRecords = useMemo(() => {
    return state.rent_records.filter((r) => {
      if (yearFilter !== 'all' && !r.billing_month.startsWith(yearFilter)) return false;
      if (monthFilter !== 'all' && r.billing_month.slice(5, 7) !== monthFilter) return false;
      if (houseFilter !== 'all' && r.house_id !== houseFilter) return false;
      if (tenantFilter !== 'all' && r.tenant_id !== tenantFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [state.rent_records, yearFilter, monthFilter, houseFilter, tenantFilter, statusFilter]);

  const reportTable = useMemo(() => {
    if (tab === 'monthly') {
      const months = Array.from(new Set(filteredRecords.map((r) => r.billing_month))).sort();
      return {
        title: 'Monthly Collection Report',
        headers: ['Month', 'Expected Rent', 'Collected', 'Balance', 'Collection %'],
        rows: months.map((m) => {
          const recs = filteredRecords.filter((r) => r.billing_month === m);
          const exp = sumMoney(recs.map((r) => r.expected_amount));
          const paid = sumMoney(recs.map((r) => r.paid_amount));
          const bal = subtractMoney(exp, paid);
          const pct = exp > 0 ? Math.round((paid / exp) * 100) : 0;
          return [formatBillingMonth(m), formatINRPlain(exp), formatINRPlain(paid), formatINRPlain(bal), `${pct}%`];
        }),
        displayRows: months.map((m) => {
          const recs = filteredRecords.filter((r) => r.billing_month === m);
          const exp = sumMoney(recs.map((r) => r.expected_amount));
          const paid = sumMoney(recs.map((r) => r.paid_amount));
          const bal = subtractMoney(exp, paid);
          const pct = exp > 0 ? Math.round((paid / exp) * 100) : 0;
          return [formatBillingMonth(m), formatINR(exp), formatINR(paid), formatINR(bal), `${pct}%`];
        }),
      };
    }

    if (tab === 'yearly') {
      const yrs = Array.from(new Set(filteredRecords.map((r) => r.billing_month.slice(0, 4)))).sort();
      return {
        title: 'Yearly Collection Report',
        headers: ['Year', 'Records', 'Expected Rent', 'Collected', 'Balance'],
        rows: yrs.map((y) => {
          const recs = filteredRecords.filter((r) => r.billing_month.startsWith(y));
          const exp = sumMoney(recs.map((r) => r.expected_amount));
          const paid = sumMoney(recs.map((r) => r.paid_amount));
          return [y, recs.length, formatINRPlain(exp), formatINRPlain(paid), formatINRPlain(subtractMoney(exp, paid))];
        }),
        displayRows: yrs.map((y) => {
          const recs = filteredRecords.filter((r) => r.billing_month.startsWith(y));
          const exp = sumMoney(recs.map((r) => r.expected_amount));
          const paid = sumMoney(recs.map((r) => r.paid_amount));
          return [y, recs.length, formatINR(exp), formatINR(paid), formatINR(subtractMoney(exp, paid))];
        }),
      };
    }

    if (tab === 'housewise') {
      const hs = houseFilter === 'all' ? state.houses : state.houses.filter((h) => h.id === houseFilter);
      return {
        title: 'House-wise Collection Report',
        headers: ['House', 'Name', 'Expected', 'Collected', 'Outstanding'],
        rows: hs.map((h) => {
          const recs = filteredRecords.filter((r) => r.house_id === h.id);
          const exp = sumMoney(recs.map((r) => r.expected_amount));
          const paid = sumMoney(recs.map((r) => r.paid_amount));
          return [h.house_number, h.house_name, formatINRPlain(exp), formatINRPlain(paid), formatINRPlain(subtractMoney(exp, paid))];
        }),
        displayRows: hs.map((h) => {
          const recs = filteredRecords.filter((r) => r.house_id === h.id);
          const exp = sumMoney(recs.map((r) => r.expected_amount));
          const paid = sumMoney(recs.map((r) => r.paid_amount));
          return [h.house_number, h.house_name, formatINR(exp), formatINR(paid), formatINR(subtractMoney(exp, paid))];
        }),
      };
    }

    if (tab === 'outstanding') {
      const list = state.tenants
        .filter((t) => tenantFilter === 'all' || t.id === tenantFilter)
        .filter((t) => houseFilter === 'all' || t.house_id === houseFilter)
        .map((t) => {
          const h = state.houses.find((x) => x.id === t.house_id);
          const recs = filteredRecords.filter(
            (r) => r.tenant_id === t.id && subtractMoney(r.expected_amount, r.paid_amount) > 0
          );
          const due = sumMoney(recs.map((r) => subtractMoney(r.expected_amount, r.paid_amount)));
          return { t, h, due, count: recs.length, overdue: recs.filter((r) => r.status === 'overdue').length };
        })
        .filter((x) => x.due > 0);
      return {
        title: 'Tenant-wise Outstanding Report',
        headers: ['Tenant', 'House', 'Unpaid Months', 'Overdue Months', 'Outstanding'],
        rows: list.map((x) => [x.t.full_name, x.h?.house_number || '—', x.count, x.overdue, formatINRPlain(x.due)]),
        displayRows: list.map((x) => [x.t.full_name, x.h?.house_number || '—', x.count, x.overdue, formatINR(x.due)]),
      };
    }

    if (tab === 'delayed' || tab === 'partial') {
      const target = tab === 'delayed' ? 'overdue' : 'partial';
      const recs = filteredRecords.filter((r) =>
        tab === 'partial' ? r.paid_amount > 0 && r.paid_amount < r.expected_amount : r.status === target
      );
      return {
        title: tab === 'delayed' ? 'Delayed Payment Report' : 'Partial Payment Report',
        headers: ['Month', 'Tenant', 'House', 'Expected', 'Paid', 'Balance', 'Status'],
        rows: recs.map((r) => {
          const t = state.tenants.find((x) => x.id === r.tenant_id);
          const h = state.houses.find((x) => x.id === r.house_id);
          return [
            formatBillingMonth(r.billing_month),
            t?.full_name || '—',
            h?.house_number || '—',
            formatINRPlain(r.expected_amount),
            formatINRPlain(r.paid_amount),
            formatINRPlain(subtractMoney(r.expected_amount, r.paid_amount)),
            rentStatusLabel(r.status),
          ];
        }),
        displayRows: recs.map((r) => {
          const t = state.tenants.find((x) => x.id === r.tenant_id);
          const h = state.houses.find((x) => x.id === r.house_id);
          return [
            formatBillingMonth(r.billing_month),
            t?.full_name || '—',
            h?.house_number || '—',
            formatINR(r.expected_amount),
            formatINR(r.paid_amount),
            formatINR(subtractMoney(r.expected_amount, r.paid_amount)),
            rentStatusLabel(r.status),
          ];
        }),
      };
    }

    // Complete transactions report
    const pays = state.payments
      .filter((p) => {
        if (yearFilter !== 'all' && !p.payment_date.startsWith(yearFilter)) return false;
        if (monthFilter !== 'all' && p.payment_date.slice(5, 7) !== monthFilter) return false;
        if (houseFilter !== 'all' && p.house_id !== houseFilter) return false;
        if (tenantFilter !== 'all' && p.tenant_id !== tenantFilter) return false;
        return true;
      })
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date));

    return {
      title: 'Complete Transaction Report',
      headers: ['Date', 'Receipt #', 'Tenant', 'House', 'Method', 'Recorded By', 'Amount'],
      rows: pays.map((p) => {
        const t = state.tenants.find((x) => x.id === p.tenant_id);
        const h = state.houses.find((x) => x.id === p.house_id);
        return [
          formatDate(p.payment_date),
          p.receipt_number,
          t?.full_name || '—',
          h?.house_number || '—',
          paymentMethodLabel(p.payment_method),
          p.recorded_by_name,
          formatINRPlain(p.amount),
        ];
      }),
      displayRows: pays.map((p) => {
        const t = state.tenants.find((x) => x.id === p.tenant_id);
        const h = state.houses.find((x) => x.id === p.house_id);
        return [
          formatDate(p.payment_date),
          p.receipt_number,
          t?.full_name || '—',
          h?.house_number || '—',
          paymentMethodLabel(p.payment_method),
          p.recorded_by_name,
          formatINR(p.amount),
        ];
      }),
    };
  }, [tab, filteredRecords, state, yearFilter, monthFilter, houseFilter, tenantFilter]);

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === t.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters & Exports */}
      <div className="rl-card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Months</option>
            {Array.from({ length: 12 }, (_, i) => {
              const v = String(i + 1).padStart(2, '0');
              return (
                <option key={v} value={v}>
                  {new Date(2026, i, 1).toLocaleString('en-IN', { month: 'long' })}
                </option>
              );
            })}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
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
            value={houseFilter}
            onChange={(e) => setHouseFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Houses</option>
            {state.houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.house_number}
              </option>
            ))}
          </select>
          <select
            value={tenantFilter}
            onChange={(e) => setTenantFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Tenants</option>
            {state.tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | RentStatus)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="pending">Pending</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCSV(
                `RentLedger-${tab}-report.csv`,
                reportTable.headers,
                reportTable.rows
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTableReportPDF({
                title: reportTable.title,
                subtitle: `Generated ${new Date().toLocaleDateString('en-IN')}`,
                headers: reportTable.headers,
                rows: reportTable.rows,
                filename: `RentLedger-${tab}-report.pdf`,
                landscape: reportTable.headers.length >= 6,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <FileDown className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* Report Table */}
      <div className="rl-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">{reportTable.title}</h2>
          <p className="text-xs text-slate-500">{reportTable.displayRows.length} row(s)</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                {reportTable.headers.map((h) => (
                  <th key={h} className="px-4 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportTable.displayRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  {row.map((cell, ci) => (
                    <td key={ci} className="whitespace-nowrap px-4 py-3 text-xs text-slate-800 tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
              {reportTable.displayRows.length === 0 && (
                <tr>
                  <td
                    colSpan={reportTable.headers.length}
                    className="px-4 py-10 text-center text-sm text-slate-400"
                  >
                    No data matches the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
