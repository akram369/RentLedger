import React, { useState } from 'react';
import {
  LayoutDashboard,
  Home,
  Users,
  CreditCard,
  AlertCircle,
  MessageSquare,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  FileDown,
  History,
  Shield,
} from 'lucide-react';
import { AdminRoute, TenantRoute } from '../../types';
import { useRentLedger } from '../../context/RentLedgerContext';
import { Logo } from '../ui/Logo';

interface NavItem<T extends string> {
  id: T;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: number;
}

interface AppShellProps {
  activeRoute: AdminRoute | TenantRoute;
  onNavigate: (route: AdminRoute | TenantRoute) => void;
  overdueCount?: number;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeRoute,
  onNavigate,
  overdueCount = 0,
  children,
}) => {
  const { mode, currentUser, isAdmin, currentTenantRecord, state, logout } = useRentLedger();
  const [mobileOpen, setMobileOpen] = useState(false);

  const adminNav: NavItem<AdminRoute>[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'houses', label: 'Houses', icon: Home },
    { id: 'tenants', label: 'Tenants', icon: Users },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'pending', label: 'Pending Rents', icon: AlertCircle, badge: overdueCount },
    { id: 'reminders', label: 'WhatsApp Reminders', icon: MessageSquare },
    { id: 'reports', label: 'Reports & Statements', icon: FileBarChart2 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const tenantNav: NavItem<TenantRoute>[] = [
    { id: 'tenant-dashboard', label: 'My Dashboard', icon: LayoutDashboard },
    { id: 'tenant-house', label: 'My House', icon: Home },
    { id: 'tenant-history', label: 'Payment History', icon: History },
    { id: 'tenant-outstanding', label: 'Outstanding Rent', icon: AlertCircle, badge: overdueCount },
    { id: 'tenant-statements', label: 'Download Statements', icon: FileDown },
  ];

  const items = isAdmin ? adminNav : tenantNav;
  const tenantHouse = currentTenantRecord
    ? state.houses.find((h) => h.id === currentTenantRecord.house_id)
    : null;

  const handleSelect = (route: AdminRoute | TenantRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <Logo size="sm" light showSubtitle />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Role indicator pill */}
      <div className="px-4 pt-4">
        <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            <Shield className="h-3 w-3" />
            {isAdmin ? 'Admin Portal' : 'Tenant Portal'}
          </div>
          <div className="mt-1 truncate text-sm font-semibold text-white">
            {currentUser?.admin_label || currentTenantRecord?.full_name || currentUser?.full_name}
          </div>
          <div className="truncate text-[11px] text-slate-400">
            {isAdmin
              ? `${state.houses.length} Houses Managed`
              : tenantHouse
              ? `House ${tenantHouse.house_number}`
              : 'Restricted Access'}
          </div>
        </div>
      </div>

      <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-blue-800 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-red-500/20 text-red-300'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-red-500/15 hover:text-red-300"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  const activeLabel = items.find((i) => i.id === activeRoute)?.label || 'RentLedger';

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[82vw] flex-col">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-900 sm:text-lg">{activeLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex ${
                mode === 'supabase'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-slate-100 text-slate-700'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {mode === 'supabase' ? 'Live Database' : 'Local Mode'}
            </span>
            <span className="hidden text-xs font-medium text-slate-500 md:inline">
              {currentUser?.phone}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
};
