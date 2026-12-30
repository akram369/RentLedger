import React, { useEffect, useMemo, useState } from 'react';
import { RentLedgerProvider, useRentLedger } from './context/RentLedgerContext';
import { AdminRoute, TenantRoute } from './types';
import { LoginPage } from './components/auth/LoginPage';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './components/admin/DashboardPage';
import { HousesPage } from './components/admin/HousesPage';
import { TenantsPage } from './components/admin/TenantsPage';
import { PaymentsPage } from './components/admin/PaymentsPage';
import { PendingRentsPage } from './components/admin/PendingRentsPage';
import { WhatsAppRemindersPage } from './components/admin/WhatsAppRemindersPage';
import { ReportsPage } from './components/admin/ReportsPage';
import { SettingsPage } from './components/admin/SettingsPage';
import { RecordPaymentModal } from './components/admin/RecordPaymentModal';
import { TenantPortal } from './components/tenant/TenantPortal';
import { subtractMoney } from './lib/money';

const AppContent: React.FC = () => {
  const { loading, currentUser, isAdmin, currentTenantRecord, state } = useRentLedger();
  const [adminRoute, setAdminRoute] = useState<AdminRoute>('dashboard');
  const [tenantRoute, setTenantRoute] = useState<TenantRoute>('tenant-dashboard');
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentInitialTenant, setPaymentInitialTenant] = useState<string | undefined>(undefined);

  useEffect(() => {
    setAdminRoute('dashboard');
    setTenantRoute('tenant-dashboard');
    setPaymentModalOpen(false);
  }, [currentUser?.id]);

  const overdueCount = useMemo(() => {
    if (isAdmin) {
      return state.rent_records.filter(
        (r) => r.status === 'overdue' && subtractMoney(r.expected_amount, r.paid_amount) > 0
      ).length;
    }
    if (currentTenantRecord) {
      return state.rent_records.filter(
        (r) =>
          r.tenant_id === currentTenantRecord.id &&
          r.status === 'overdue' &&
          subtractMoney(r.expected_amount, r.paid_amount) > 0
      ).length;
    }
    return 0;
  }, [isAdmin, currentTenantRecord, state.rent_records]);

  const openRecordPayment = (tenantId?: string) => {
    setPaymentInitialTenant(tenantId);
    setPaymentModalOpen(true);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading RentLedger...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage />;
  }

  if (isAdmin) {
    return (
      <AppShell
        activeRoute={adminRoute}
        onNavigate={(r) => setAdminRoute(r as AdminRoute)}
        overdueCount={overdueCount}
      >
        {adminRoute === 'dashboard' && (
          <DashboardPage
            onNavigate={setAdminRoute}
            onQuickAddPayment={openRecordPayment}
          />
        )}
        {adminRoute === 'houses' && (
          <HousesPage
            onQuickAddPayment={openRecordPayment}
            onNavigateToTenants={() => setAdminRoute('tenants')}
          />
        )}
        {adminRoute === 'tenants' && (
          <TenantsPage onQuickAddPayment={openRecordPayment} />
        )}
        {adminRoute === 'payments' && (
          <PaymentsPage onOpenRecordPayment={openRecordPayment} />
        )}
        {adminRoute === 'pending' && (
          <PendingRentsPage
            onOpenRecordPayment={openRecordPayment}
            onNavigateReminders={() => setAdminRoute('reminders')}
          />
        )}
        {adminRoute === 'reminders' && <WhatsAppRemindersPage />}
        {adminRoute === 'reports' && <ReportsPage />}
        {adminRoute === 'settings' && <SettingsPage />}

        <RecordPaymentModal
          open={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          initialTenantId={paymentInitialTenant}
        />
      </AppShell>
    );
  }

  // Strictly isolated Tenant Portal — ZERO admin components mounted
  return (
    <AppShell
      activeRoute={tenantRoute}
      onNavigate={(r) => setTenantRoute(r as TenantRoute)}
      overdueCount={overdueCount}
    >
      <TenantPortal route={tenantRoute} />
    </AppShell>
  );
};

export function App() {
  return (
    <RentLedgerProvider>
      <AppContent />
    </RentLedgerProvider>
  );
}

export default App;
