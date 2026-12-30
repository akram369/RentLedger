import React, { useMemo, useState } from 'react';
import {
  Home,
  Users,
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  UserPlus,
  FileText,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useRentLedger } from '../../context/RentLedgerContext';
import { AdminRoute } from '../../types';
import {
  formatBillingMonth,
  formatDate,
  formatINR,
  formatShortMonth,
  getCurrentMonthStart,
  paymentMethodLabel,
} from '../../lib/format';
import { subtractMoney, sumMoney } from '../../lib/money';
import { RentStatusBadge } from '../ui/StatusBadge';

interface DashboardPageProps {
  onNavigate: (route: AdminRoute) => void;
  onQuickAddPayment: (tenantId?: string) => void;
}

const STATUS_COLORS = {
  Paid: '#059669',
  Partial: '#d97706',
  Pending: '#f59e0b',
  Overdue: '#dc2626',
};

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  onQuickAddPayment,
}) => {
  const { state } = useRentLedger();

  const availableMonths = useMemo(() => {
    const set = new Set<string>(state.rent_records.map((r) => r.billing_month));
    set.add(getCurrentMonthStart());
    return Array.from(set).sort();
  }, [state.rent_records]);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(availableMonths.map((m) => m.slice(0, 4))));
    return years.sort().reverse();
  }, [availableMonths]);

  const defaultMonth = availableMonths.includes(getCurrentMonthStart())
    ? getCurrentMonthStart()
    : availableMonths[availableMonths.length - 1] || getCurrentMonthStart();

  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [selectedYear, setSelectedYear] = useState<string>(defaultMonth.slice(0, 4));

  const metrics = useMemo(() => {
    const totalHouses = state.houses.length;
    const occupiedHouses = state.houses.filter((h) => h.occupancy_status === 'occupied').length;
    const activeTenants = state.tenants.filter((t) => t.status === 'active');

    const monthRecords = state.rent_records.filter((r) => r.billing_month === selectedMonth);
    const expectedThisMonth = sumMoney(monthRecords.map((r) => r.expected_amount));
    const collectedThisMonth = sumMoney(monthRecords.map((r) => r.paid_amount));

    const totalOutstanding = sumMoney(
      state.rent_records.map((r) => Math.max(0, subtractMoney(r.expected_amount, r.paid_amount)))
    );

    const paidCount = monthRecords.filter((r) => r.status === 'paid').length;
    const partialCount = monthRecords.filter((r) => r.status === 'partial').length;
    const pendingCount = monthRecords.filter((r) => r.status === 'pending').length;
    const overdueCount = monthRecords.filter((r) => r.status === 'overdue').length;

    return {
      totalHouses,
      occupiedHouses,
      activeTenantCount: activeTenants.length,
      expectedThisMonth,
      collectedThisMonth,
      totalOutstanding,
      paidCount,
      partialCount,
      pendingCount,
      overdueCount,
      collectionRate:
        expectedThisMonth > 0 ? Math.round((collectedThisMonth / expectedThisMonth) * 100) : 0,
    };
  }, [state, selectedMonth]);

  // Monthly Rent Collection Chart (filtered by year)
  const chartData = useMemo(() => {
    const monthsInYear = Array.from(
      new Set(
        state.rent_records
          .filter((r) => r.billing_month.startsWith(selectedYear))
          .map((r) => r.billing_month)
      )
    ).sort();

    return monthsInYear.map((m) => {
      const recs = state.rent_records.filter((r) => r.billing_month === m);
      return {
        month: formatShortMonth(m),
        Expected: sumMoney(recs.map((r) => r.expected_amount)),
        Collected: sumMoney(recs.map((r) => r.paid_amount)),
      };
    });
  }, [state.rent_records, selectedYear]);

  // Status overview pie data
  const statusPieData = useMemo(
    () =>
      [
        { name: 'Paid', value: metrics.paidCount },
        { name: 'Partial', value: metrics.partialCount },
        { name: 'Pending', value: metrics.pendingCount },
        { name: 'Overdue', value: metrics.overdueCount },
      ].filter((d) => d.value > 0),
    [metrics]
  );

  // Recent transactions
  const recentPayments = useMemo(() => {
    return [...state.payments]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 6);
  }, [state.payments]);

  // Outstanding rent overview by tenant
  const outstandingTenants = useMemo(() => {
    return state.tenants
      .filter((t) => t.status === 'active')
      .map((t) => {
        const unpaid = state.rent_records.filter(
          (r) => r.tenant_id === t.id && subtractMoney(r.expected_amount, r.paid_amount) > 0
        );
        const overdueMonths = unpaid.filter((r) => r.status === 'overdue').length;
        const totalDue = sumMoney(unpaid.map((r) => subtractMoney(r.expected_amount, r.paid_amount)));
        const house = state.houses.find((h) => h.id === t.house_id);
        return { tenant: t, house, totalDue, overdueMonths, unpaidCount: unpaid.length };
      })
      .filter((x) => x.totalDue > 0)
      .sort((a, b) => b.totalDue - a.totalDue);
  }, [state]);

  const kpis = [
    {
      label: 'Total Houses',
      value: String(metrics.totalHouses),
      sub: `${metrics.totalHouses - metrics.occupiedHouses} vacant`,
      icon: Home,
      tone: 'bg-slate-100 text-slate-800',
    },
    {
      label: 'Occupied Houses',
      value: `${metrics.occupiedHouses} / ${metrics.totalHouses}`,
      sub: `${metrics.activeTenantCount} active tenants`,
      icon: Users,
      tone: 'bg-blue-50 text-blue-800',
    },
    {
      label: 'Expected Monthly Rent',
      value: formatINR(metrics.expectedThisMonth),
      sub: formatBillingMonth(selectedMonth),
      icon: IndianRupee,
      tone: 'bg-slate-100 text-slate-800',
    },
    {
      label: 'Collected This Month',
      value: formatINR(metrics.collectedThisMonth),
      sub: `${metrics.collectionRate}% collected`,
      icon: TrendingUp,
      tone: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'Total Outstanding Rent',
      value: formatINR(metrics.totalOutstanding),
      sub: `${outstandingTenants.length} tenant(s) with balance`,
      icon: AlertTriangle,
      tone: metrics.totalOutstanding > 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700',
      valueClass: metrics.totalOutstanding > 0 ? 'text-red-700' : 'text-emerald-700',
    },
    {
      label: 'Paid Tenants',
      value: String(metrics.paidCount),
      sub: formatBillingMonth(selectedMonth),
      icon: CheckCircle2,
      tone: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'Pending / Partial',
      value: String(metrics.pendingCount + metrics.partialCount),
      sub: `${metrics.partialCount} partial · ${metrics.pendingCount} pending`,
      icon: Clock,
      tone: 'bg-amber-50 text-amber-700',
    },
    {
      label: 'Overdue Tenants',
      value: String(metrics.overdueCount),
      sub: formatBillingMonth(selectedMonth),
      icon: AlertCircle,
      tone: metrics.overdueCount > 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Filter & Quick Actions Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setSelectedYear(e.target.value.slice(0, 4));
            }}
            aria-label="Filter by month"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-xs outline-none focus:border-blue-800"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatBillingMonth(m)}
              </option>
            ))}
          </select>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            aria-label="Filter chart by year"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-xs outline-none focus:border-blue-800"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Year {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onQuickAddPayment()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add Payment
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tenants')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <UserPlus className="h-4 w-4" />
            Add Tenant
          </button>
          <button
            type="button"
            onClick={() => onNavigate('houses')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Home className="h-4 w-4" />
            Add House
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <FileText className="h-4 w-4" />
            Statement
          </button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="rl-card p-4 transition hover:shadow-md">
              <div className="flex items-start justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${kpi.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div
                className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                  kpi.valueClass || 'text-slate-900'
                }`}
              >
                {kpi.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rl-card p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Monthly Rent Collection ({selectedYear})
              </h2>
              <p className="text-xs text-slate-500">Expected rent versus actual collected amount</p>
            </div>
          </div>
          <div className="h-64 w-full">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(value: number) => formatINR(value)}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Expected" fill="#cbd5e1" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="Collected" fill="#0f172a" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No rent records for {selectedYear}.
              </div>
            )}
          </div>
        </div>

        <div className="rl-card p-5 lg:col-span-4">
          <h2 className="text-sm font-semibold text-slate-900">Payment Status Overview</h2>
          <p className="text-xs text-slate-500">{formatBillingMonth(selectedMonth)}</p>

          <div className="mt-3 h-48 w-full">
            {statusPieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={74}
                    paddingAngle={3}
                  >
                    {statusPieData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={STATUS_COLORS[entry.name as keyof typeof STATUS_COLORS]}
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No records this month.
              </div>
            )}
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5">
              <span className="font-medium text-emerald-800">Paid</span>
              <span className="font-bold text-emerald-900 tabular-nums">{metrics.paidCount}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-amber-50 px-2.5 py-1.5">
              <span className="font-medium text-amber-800">Partial</span>
              <span className="font-bold text-amber-900 tabular-nums">{metrics.partialCount}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-amber-50/60 px-2.5 py-1.5">
              <span className="font-medium text-amber-800">Pending</span>
              <span className="font-bold text-amber-900 tabular-nums">{metrics.pendingCount}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-red-50 px-2.5 py-1.5">
              <span className="font-medium text-red-800">Overdue</span>
              <span className="font-bold text-red-900 tabular-nums">{metrics.overdueCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Transactions & Outstanding Overview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rl-card overflow-hidden lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Transactions</h2>
              <p className="text-xs text-slate-500">Latest recorded rent payments and reversals</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 hover:underline"
            >
              View All <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Tenant / House</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Recorded By</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPayments.map((p) => {
                  const t = state.tenants.find((x) => x.id === p.tenant_id);
                  const h = state.houses.find((x) => x.id === p.house_id);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{t?.full_name || '—'}</div>
                        <div className="text-xs text-slate-500">
                          {h?.house_number || '—'} · {p.receipt_number}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {formatDate(p.payment_date)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {paymentMethodLabel(p.payment_method)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{p.recorded_by_name}</td>
                      <td
                        className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                          p.is_reversal ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(p.amount)}
                      </td>
                    </tr>
                  );
                })}
                {recentPayments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-400">
                      No transactions recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rl-card flex flex-col lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Outstanding Rent Overview</h2>
              <p className="text-xs text-slate-500">Tenants with unpaid or partial balances</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pending')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 hover:underline"
            >
              Manage <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex-1 divide-y divide-slate-100">
            {outstandingTenants.map(({ tenant, house, totalDue, overdueMonths }) => (
              <div
                key={tenant.id}
                className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {tenant.full_name}
                    </span>
                    <RentStatusBadge status={overdueMonths > 0 ? 'overdue' : 'pending'} />
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {house?.house_number} ·{' '}
                    {overdueMonths > 0
                      ? `${overdueMonths} overdue month${overdueMonths > 1 ? 's' : ''}`
                      : 'Upcoming due'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-red-700 tabular-nums">
                    {formatINR(totalDue)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickAddPayment(tenant.id)}
                    className="mt-0.5 text-[11px] font-medium text-blue-800 hover:underline"
                  >
                    Record Payment
                  </button>
                </div>
              </div>
            ))}
            {outstandingTenants.length === 0 && (
              <div className="flex h-40 flex-col items-center justify-center px-5 text-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                <p className="mt-2 text-sm font-medium text-slate-900">All rents are settled</p>
                <p className="text-xs text-slate-500">No outstanding tenant balances.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
