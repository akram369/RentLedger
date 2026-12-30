import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AllocationInput,
  AppSettings,
  AuditLog,
  House,
  Payment,
  PaymentAllocation,
  PaymentMethod,
  Profile,
  ReminderLog,
  RentLedgerState,
  RentRecord,
  RentStatus,
  Tenant,
} from '../types';
import { createDemoState } from '../data/demoData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  buildWhatsAppClickToChatUrl,
  buildWhatsAppReminderMessage,
  generateId,
  getCurrentMonthStart,
  getTodayISO,
  phonesMatch,
} from '../lib/format';
import { addMoney, moneyEquals, roundMoney, subtractMoney, sumMoney } from '../lib/money';
import { ToastContainer, ToastItem, ToastType } from '../components/ui/Toast';

const STORAGE_KEY = 'rentledger_state_v2';
const SESSION_KEY = 'rentledger_user_id_v2';
const SUPABASE_PHONE_KEY = 'rentledger_session_phone_v1';
const SUPABASE_ADMIN_PW_KEY = 'rentledger_admin_pw_session_v1';
const LOCAL_ADMIN_SHA256 = '65b7622cd773278152ad3c117f47f42abcac8338fe64be58695bc0bf73ea8cc2';

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function computeRentStatus(expected: number, paid: number, dueDate: string): RentStatus {
  const today = getTodayISO();
  if (paid >= expected) return 'paid';
  if (paid > 0 && today > dueDate) return 'overdue';
  if (paid > 0) return 'partial';
  if (today > dueDate) return 'overdue';
  return 'pending';
}

function loadDemoState(): RentLedgerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RentLedgerState;
      if (parsed && Array.isArray(parsed.houses) && Array.isArray(parsed.rent_records)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean initial config
  }
  return createDemoState();
}

function mapSnapshotToState(payload: Record<string, unknown>, fallback: AppSettings): RentLedgerState {
  const s = (payload.settings as Partial<AppSettings>) || {};
  return {
    profiles: ((payload.profiles as Profile[]) || []),
    houses: ((payload.houses as House[]) || []).map((h) => ({
      ...h,
      monthly_rent: Number(h.monthly_rent),
    })),
    tenants: ((payload.tenants as Tenant[]) || []).map((t) => ({
      ...t,
      monthly_rent: Number(t.monthly_rent),
    })),
    rent_records: ((payload.rent_records as RentRecord[]) || []).map((r) => ({
      ...r,
      expected_amount: Number(r.expected_amount),
      paid_amount: Number(r.paid_amount),
    })),
    payments: ((payload.payments as Payment[]) || []).map((p) => ({
      ...p,
      amount: Number(p.amount),
    })),
    payment_allocations: ((payload.payment_allocations as PaymentAllocation[]) || []).map((a) => ({
      ...a,
      allocated_amount: Number(a.allocated_amount),
    })),
    reminder_logs: ((payload.reminder_logs as ReminderLog[]) || []).map((r) => ({
      ...r,
      outstanding_amount: Number(r.outstanding_amount),
    })),
    audit_logs: (payload.audit_logs as AuditLog[]) || [],
    settings: {
      property_title: s.property_title ?? fallback.property_title,
      landlord_address: s.landlord_address ?? fallback.landlord_address,
      whatsapp_api_configured: Boolean(s.whatsapp_api_configured ?? fallback.whatsapp_api_configured),
      whatsapp_template_name: s.whatsapp_template_name ?? fallback.whatsapp_template_name,
      reminder_on_due_date: s.reminder_on_due_date ?? fallback.reminder_on_due_date,
      reminder_plus_3_days: s.reminder_plus_3_days ?? fallback.reminder_plus_3_days,
      reminder_plus_7_days: s.reminder_plus_7_days ?? fallback.reminder_plus_7_days,
      reminder_monthly_followup: s.reminder_monthly_followup ?? fallback.reminder_monthly_followup,
      onboarding_completed: s.onboarding_completed ?? true,
    },
    next_receipt_seq: 1001,
  };
}

export interface RecordPaymentPayload {
  tenant_id: string;
  amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  allocations: AllocationInput[];
  reference_number?: string;
  notes?: string;
  recorded_by_id: string;
  idempotency_key?: string;
}

export interface RentLedgerContextValue {
  mode: 'supabase' | 'demo';
  loading: boolean;
  state: RentLedgerState;
  currentUser: Profile | null;
  currentTenantRecord: Tenant | null;
  isAdmin: boolean;
  isTenant: boolean;

  // Notifications
  toast: (type: ToastType, message: string) => void;

  // Auth
  loginWithPhone: (
    phone: string,
    password?: string
  ) => Promise<{ ok: boolean; requiresPassword?: boolean; error?: string }>;
  loginDemoUser: (profileId: string) => void;
  sendOtp: (phone: string) => Promise<{ ok: boolean; demoOtp?: string; error?: string }>;
  verifyOtp: (phone: string, token: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;

  // House actions
  addHouse: (input: Omit<House, 'id' | 'created_at' | 'updated_at'>) => { ok: boolean; error?: string };
  updateHouse: (id: string, patch: Partial<Omit<House, 'id' | 'created_at' | 'updated_at'>>) => { ok: boolean; error?: string };
  markHouseVacant: (houseId: string) => { ok: boolean; error?: string };

  // Tenant actions
  addTenant: (input: {
    house_id: string;
    full_name: string;
    phone: string;
    alternate_phone?: string | null;
    monthly_rent: number;
    joining_date: string;
    due_day: number;
    whatsapp_reminders_enabled: boolean;
    notes?: string;
    generate_current_month_rent?: boolean;
  }) => { ok: boolean; error?: string };
  updateTenant: (id: string, patch: Partial<Omit<Tenant, 'id' | 'created_at' | 'updated_at'>>) => { ok: boolean; error?: string };
  deactivateTenant: (tenantId: string) => { ok: boolean; error?: string };

  // Rent record actions
  generateMonthlyRents: (billingMonth: string) => { created: number };

  // Payment actions
  recordPayment: (payload: RecordPaymentPayload) => Promise<{ ok: boolean; payment?: Payment; error?: string }>;
  reversePayment: (paymentId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;

  // WhatsApp reminders
  sendReminder: (
    tenantId: string,
    triggerType: 'manual' | 'automated',
    targetPhone?: string
  ) => Promise<{
    ok: boolean;
    status: ReminderLog['status'];
    waUrl?: string;
    message?: string;
    error?: string;
  }>;

  // Settings & setup
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateAdminProfile: (id: string, full_name: string, phone: string) => void;
  resetDemoData: () => void;
  refreshFromSupabase: () => Promise<void>;
}

const RentLedgerContext = createContext<RentLedgerContextValue | null>(null);

export const RentLedgerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const mode: 'supabase' | 'demo' = isSupabaseConfigured ? 'supabase' : 'demo';

  const [state, setState] = useState<RentLedgerState>(() =>
    mode === 'demo' ? loadDemoState() : createDemoState()
  );
  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    if (mode === 'demo') return localStorage.getItem(SESSION_KEY) || null;
    return null;
  });
  const [sessionPhone, setSessionPhone] = useState<string | null>(() => {
    if (mode === 'supabase') return sessionStorage.getItem(SUPABASE_PHONE_KEY) || null;
    return null;
  });
  const [adminPassword, setAdminPassword] = useState<string>(() => {
    if (mode === 'supabase') return sessionStorage.getItem(SUPABASE_ADMIN_PW_KEY) || '';
    return '';
  });
  const [loading, setLoading] = useState<boolean>(mode === 'supabase');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((type: ToastType, message: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist local mode state to localStorage
  useEffect(() => {
    if (mode === 'demo') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // ignore quota errors
      }
    }
  }, [mode, state]);

  const fetchSnapshotForPhone = useCallback(
    async (
      phone: string,
      password?: string
    ): Promise<{ ok: boolean; requiresPassword?: boolean; profile?: Profile; error?: string }> => {
      if (!supabase) return { ok: false, error: 'Supabase client unavailable.' };

      const { data, error } = await supabase.rpc('rl_login_and_fetch', {
        p_phone: phone.trim(),
        p_password: password ?? null,
      });

      if (error) {
        if (error.message.includes('Could not find the function')) {
          return {
            ok: false,
            error:
              'Database setup incomplete: please run supabase/migrations/0002_live_phone_access_and_seed.sql in your Supabase SQL Editor.',
          };
        }
        return { ok: false, error: error.message };
      }

      const payload = data as Record<string, unknown> | null;
      if (!payload || payload.ok !== true) {
        return {
          ok: false,
          requiresPassword: Boolean(payload?.requires_password),
          error: (payload?.error as string) || undefined,
        };
      }

      const profile = payload.profile as Profile;
      setState((prev) => mapSnapshotToState(payload, prev.settings));
      setCurrentUserId(profile.id);
      setSessionPhone(phone.trim());
      sessionStorage.setItem(SUPABASE_PHONE_KEY, phone.trim());
      if (profile.role === 'admin' && password) {
        setAdminPassword(password);
        sessionStorage.setItem(SUPABASE_ADMIN_PW_KEY, password);
      } else {
        setAdminPassword('');
        sessionStorage.removeItem(SUPABASE_ADMIN_PW_KEY);
      }
      return { ok: true, profile };
    },
    []
  );

  const refreshFromSupabase = useCallback(async () => {
    if (mode !== 'supabase' || !supabase) return;
    const savedPhone = sessionPhone || sessionStorage.getItem(SUPABASE_PHONE_KEY);
    const savedPw = adminPassword || sessionStorage.getItem(SUPABASE_ADMIN_PW_KEY) || undefined;
    if (!savedPhone) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await fetchSnapshotForPhone(savedPhone, savedPw);
    if (!res.ok) {
      sessionStorage.removeItem(SUPABASE_PHONE_KEY);
      sessionStorage.removeItem(SUPABASE_ADMIN_PW_KEY);
      setSessionPhone(null);
      setAdminPassword('');
      setCurrentUserId(null);
    }
    setLoading(false);
  }, [mode, sessionPhone, adminPassword, fetchSnapshotForPhone]);

  useEffect(() => {
    if (mode !== 'supabase') return;
    void refreshFromSupabase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const currentUser = useMemo(
    () => state.profiles.find((p) => p.id === currentUserId) || null,
    [state.profiles, currentUserId]
  );

  const isAdmin = currentUser?.role === 'admin' && currentUser.is_active;
  const isTenant = currentUser?.role === 'tenant' && currentUser.is_active;
  const adminPhone = sessionPhone || currentUser?.phone || '';

  const currentTenantRecord = useMemo(() => {
    if (!currentUser || !isTenant) return null;
    return (
      state.tenants.find((t) => t.profile_id === currentUser.id && t.status === 'active') ||
      state.tenants.find((t) => t.profile_id === currentUser.id) ||
      null
    );
  }, [currentUser, isTenant, state.tenants]);

  const appendAudit = (
    _prev: RentLedgerState,
    action: string,
    entity_type: string,
    entity_id: string | null,
    old_data: Record<string, unknown> | null,
    new_data: Record<string, unknown> | null,
    overrideActor?: { id: string; name: string }
  ): AuditLog => ({
    id: generateId('aud'),
    actor_id: overrideActor?.id || currentUser?.id || null,
    actor_name: overrideActor?.name || currentUser?.full_name || 'System',
    action,
    entity_type,
    entity_id,
    old_data,
    new_data,
    created_at: new Date().toISOString(),
  });

  // Auth methods
  const findActiveProfileByPhoneLocal = useCallback(
    (phone: string): Profile | null => {
      const direct = state.profiles.find((p) => p.is_active && phonesMatch(p.phone, phone));
      if (direct) return direct;
      const byAlt = state.tenants.find(
        (t) => t.status === 'active' && t.alternate_phone && phonesMatch(t.alternate_phone, phone)
      );
      if (byAlt && byAlt.profile_id) {
        return state.profiles.find((p) => p.id === byAlt.profile_id && p.is_active) || null;
      }
      return null;
    },
    [state.profiles, state.tenants]
  );

  const loginWithPhone = useCallback(
    async (phone: string, password?: string) => {
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 10) {
        return { ok: false, error: 'Please enter a valid 10-digit registered mobile number.' };
      }

      if (mode === 'supabase' && supabase) {
        const res = await fetchSnapshotForPhone(phone, password);
        if (!res.ok) {
          return {
            ok: false,
            requiresPassword: res.requiresPassword,
            error: res.error,
          };
        }
        toast('success', `Welcome, ${res.profile?.admin_label || res.profile?.full_name}`);
        return { ok: true };
      }

      const matched = findActiveProfileByPhoneLocal(phone);
      if (!matched) {
        return {
          ok: false,
          error: 'This mobile number is not registered. Please check the number or contact the landlord.',
        };
      }
      if (matched.role === 'admin') {
        if (!password) {
          return { ok: false, requiresPassword: true };
        }
        const hashed = await sha256Hex(password);
        if (hashed !== LOCAL_ADMIN_SHA256) {
          return {
            ok: false,
            requiresPassword: true,
            error: 'Incorrect admin password. Please try again.',
          };
        }
      }
      setCurrentUserId(matched.id);
      localStorage.setItem(SESSION_KEY, matched.id);
      toast('success', `Welcome, ${matched.admin_label || matched.full_name}`);
      return { ok: true };
    },
    [mode, fetchSnapshotForPhone, findActiveProfileByPhoneLocal, toast]
  );

  const loginDemoUser = useCallback(
    (profileId: string) => {
      const target = state.profiles.find((p) => p.id === profileId);
      if (!target) return;
      setCurrentUserId(target.id);
      localStorage.setItem(SESSION_KEY, target.id);
      toast('success', `Signed in as ${target.full_name}`);
    },
    [state.profiles, toast]
  );

  const sendOtp = useCallback(async (phone: string) => {
    void phone;
    return { ok: false, error: 'OTP login is disabled; sign in with your registered mobile number.' };
  }, []);

  const verifyOtp = useCallback(async (phone: string, token: string) => {
    void phone;
    void token;
    return { ok: false, error: 'OTP login is disabled.' };
  }, []);

  const logout = useCallback(async () => {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SUPABASE_PHONE_KEY);
    sessionStorage.removeItem(SUPABASE_PHONE_KEY);
    sessionStorage.removeItem(SUPABASE_ADMIN_PW_KEY);
    setSessionPhone(null);
    setAdminPassword('');
    setCurrentUserId(null);
  }, []);

  // House actions
  const addHouse = useCallback(
    (input: Omit<House, 'id' | 'created_at' | 'updated_at'>) => {
      if (!isAdmin) return { ok: false, error: 'Admin permission required.' };
      const cleanNum = input.house_number.trim().toUpperCase();
      if (!cleanNum) return { ok: false, error: 'House number is required.' };
      if (state.houses.some((h) => h.house_number.toUpperCase() === cleanNum)) {
        return { ok: false, error: `House ${cleanNum} already exists.` };
      }
      if (input.monthly_rent < 0) return { ok: false, error: 'Monthly rent cannot be negative.' };

      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_add_house', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_house_number: cleanNum,
            p_house_name: input.house_name,
            p_monthly_rent: roundMoney(input.monthly_rent),
            p_due_day: input.due_day,
            p_address: input.address,
            p_notes: input.notes,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', `House ${cleanNum} added.`);
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return { ok: true };
      }

      const now = new Date().toISOString();
      const newHouse: House = {
        ...input,
        id: generateId('house'),
        house_number: cleanNum,
        monthly_rent: roundMoney(input.monthly_rent),
        created_at: now,
        updated_at: now,
      };
      setState((prev) => ({
        ...prev,
        houses: [...prev.houses, newHouse],
        audit_logs: [
          appendAudit(prev, 'ADD_HOUSE', 'house', newHouse.id, null, {
            house_number: newHouse.house_number,
            monthly_rent: newHouse.monthly_rent,
          }),
          ...prev.audit_logs,
        ],
      }));
      toast('success', `House ${newHouse.house_number} added.`);
      return { ok: true };
    },
    [isAdmin, state.houses, mode, adminPhone, toast, fetchSnapshotForPhone]
  );

  const updateHouse = useCallback(
    (id: string, patch: Partial<Omit<House, 'id' | 'created_at' | 'updated_at'>>) => {
      if (!isAdmin) return { ok: false, error: 'Admin permission required.' };
      const existing = state.houses.find((h) => h.id === id);
      if (!existing) return { ok: false, error: 'House not found.' };

      const updated: House = {
        ...existing,
        ...patch,
        monthly_rent:
          patch.monthly_rent !== undefined ? roundMoney(patch.monthly_rent) : existing.monthly_rent,
        updated_at: new Date().toISOString(),
      };

      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_update_house', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_house_id: id,
            p_house_number: updated.house_number,
            p_house_name: updated.house_name,
            p_monthly_rent: updated.monthly_rent,
            p_due_day: updated.due_day,
            p_address: updated.address,
            p_notes: updated.notes,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', `House ${updated.house_number} updated.`);
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return { ok: true };
      }

      setState((prev) => ({
        ...prev,
        houses: prev.houses.map((h) => (h.id === id ? updated : h)),
        audit_logs: [
          appendAudit(
            prev,
            'UPDATE_HOUSE',
            'house',
            id,
            { monthly_rent: existing.monthly_rent, due_day: existing.due_day },
            { monthly_rent: updated.monthly_rent, due_day: updated.due_day }
          ),
          ...prev.audit_logs,
        ],
      }));
      toast('success', `House ${updated.house_number} updated. Historical rent records remain unchanged.`);
      return { ok: true };
    },
    [isAdmin, state.houses, mode, adminPhone, toast, fetchSnapshotForPhone]
  );

  const markHouseVacant = useCallback(
    (houseId: string) => {
      if (!isAdmin) return { ok: false, error: 'Admin permission required.' };

      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_mark_house_vacant', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_house_id: houseId,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', 'House marked as vacant.');
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return { ok: true };
      }

      const today = getTodayISO();
      const now = new Date().toISOString();
      setState((prev) => {
        const house = prev.houses.find((h) => h.id === houseId);
        if (!house) return prev;
        return {
          ...prev,
          houses: prev.houses.map((h) =>
            h.id === houseId ? { ...h, occupancy_status: 'vacant', updated_at: now } : h
          ),
          tenants: prev.tenants.map((t) =>
            t.house_id === houseId && t.status === 'active'
              ? { ...t, status: 'inactive', exit_date: today, updated_at: now }
              : t
          ),
          audit_logs: [
            appendAudit(prev, 'MARK_HOUSE_VACANT', 'house', houseId, { occupancy_status: house.occupancy_status }, { occupancy_status: 'vacant' }),
            ...prev.audit_logs,
          ],
        };
      });
      toast('success', 'House marked as vacant. Historical tenant records preserved.');
      return { ok: true };
    },
    [isAdmin, mode, adminPhone, toast, fetchSnapshotForPhone]
  );

  // Tenant actions
  const addTenant = useCallback(
    (input: {
      house_id: string;
      full_name: string;
      phone: string;
      alternate_phone?: string | null;
      monthly_rent: number;
      joining_date: string;
      due_day: number;
      whatsapp_reminders_enabled: boolean;
      notes?: string;
      generate_current_month_rent?: boolean;
    }) => {
      if (!isAdmin) return { ok: false, error: 'Admin permission required.' };
      if (!input.full_name.trim()) return { ok: false, error: 'Tenant full name is required.' };
      if (!input.phone.trim()) return { ok: false, error: 'Mobile number is required.' };

      const alreadyOccupied = state.tenants.some(
        (t) => t.house_id === input.house_id && t.status === 'active'
      );
      if (alreadyOccupied) {
        return {
          ok: false,
          error: 'This house already has an active tenant. Deactivate or mark vacant first.',
        };
      }

      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_add_tenant', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_house_id: input.house_id,
            p_full_name: input.full_name.trim(),
            p_phone: input.phone.trim(),
            p_alternate_phone: input.alternate_phone?.trim() || null,
            p_monthly_rent: roundMoney(input.monthly_rent),
            p_joining_date: input.joining_date,
            p_due_day: input.due_day,
            p_whatsapp_enabled: input.whatsapp_reminders_enabled,
            p_notes: input.notes?.trim() || '',
            p_generate_current_month: input.generate_current_month_rent !== false,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', `${input.full_name.trim()} added.`);
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return { ok: true };
      }

      const now = new Date().toISOString();
      const profileId = generateId('user-tenant');
      const tenantId = generateId('tenant');
      const cleanRent = roundMoney(input.monthly_rent);

      const newProfile: Profile = {
        id: profileId,
        full_name: input.full_name.trim(),
        phone: input.phone.trim(),
        role: 'tenant',
        admin_label: null,
        is_active: true,
        created_at: now,
      };

      const newTenant: Tenant = {
        id: tenantId,
        profile_id: profileId,
        house_id: input.house_id,
        full_name: input.full_name.trim(),
        phone: input.phone.trim(),
        alternate_phone: input.alternate_phone?.trim() || null,
        monthly_rent: cleanRent,
        joining_date: input.joining_date,
        exit_date: null,
        due_day: input.due_day,
        status: 'active',
        whatsapp_reminders_enabled: input.whatsapp_reminders_enabled,
        notes: input.notes?.trim() || '',
        created_at: now,
        updated_at: now,
      };

      const extraRecords: RentRecord[] = [];
      if (input.generate_current_month_rent !== false) {
        const monthStart = getCurrentMonthStart();
        const dueDate = `${monthStart.slice(0, 7)}-${String(input.due_day).padStart(2, '0')}`;
        extraRecords.push({
          id: generateId('rr'),
          house_id: input.house_id,
          tenant_id: tenantId,
          billing_month: monthStart,
          expected_amount: cleanRent,
          paid_amount: 0,
          due_date: dueDate,
          status: computeRentStatus(cleanRent, 0, dueDate),
          notes: 'Auto-generated on tenant onboarding',
          created_at: now,
          updated_at: now,
        });
      }

      setState((prev) => ({
        ...prev,
        profiles: [...prev.profiles, newProfile],
        houses: prev.houses.map((h) =>
          h.id === input.house_id ? { ...h, occupancy_status: 'occupied', updated_at: now } : h
        ),
        tenants: [...prev.tenants, newTenant],
        rent_records: [...prev.rent_records, ...extraRecords],
        audit_logs: [
          appendAudit(prev, 'ADD_TENANT', 'tenant', tenantId, null, {
            full_name: newTenant.full_name,
            house_id: newTenant.house_id,
            monthly_rent: newTenant.monthly_rent,
          }),
          ...prev.audit_logs,
        ],
      }));
      toast('success', `${newTenant.full_name} added and assigned.`);
      return { ok: true };
    },
    [isAdmin, state.tenants, mode, adminPhone, toast, fetchSnapshotForPhone]
  );

  const updateTenant = useCallback(
    (id: string, patch: Partial<Omit<Tenant, 'id' | 'created_at' | 'updated_at'>>) => {
      if (!isAdmin) return { ok: false, error: 'Admin permission required.' };
      const existing = state.tenants.find((t) => t.id === id);
      if (!existing) return { ok: false, error: 'Tenant not found.' };

      const updated: Tenant = {
        ...existing,
        ...patch,
        monthly_rent:
          patch.monthly_rent !== undefined ? roundMoney(patch.monthly_rent) : existing.monthly_rent,
        updated_at: new Date().toISOString(),
      };

      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_update_tenant', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_tenant_id: id,
            p_house_id: updated.house_id,
            p_full_name: updated.full_name,
            p_phone: updated.phone,
            p_alternate_phone: updated.alternate_phone || null,
            p_monthly_rent: updated.monthly_rent,
            p_joining_date: updated.joining_date,
            p_due_day: updated.due_day,
            p_whatsapp_enabled: updated.whatsapp_reminders_enabled,
            p_notes: updated.notes,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', `Tenant ${updated.full_name} updated.`);
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return { ok: true };
      }

      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === existing.profile_id
            ? { ...p, full_name: updated.full_name, phone: updated.phone, is_active: updated.status === 'active' }
            : p
        ),
        houses: prev.houses.map((h) => {
          if (existing.house_id !== updated.house_id) {
            if (h.id === existing.house_id) return { ...h, occupancy_status: 'vacant', updated_at: now };
            if (h.id === updated.house_id && updated.status === 'active')
              return { ...h, occupancy_status: 'occupied', updated_at: now };
          }
          return h;
        }),
        tenants: prev.tenants.map((t) => (t.id === id ? updated : t)),
        audit_logs: [
          appendAudit(
            prev,
            'UPDATE_TENANT',
            'tenant',
            id,
            { monthly_rent: existing.monthly_rent, status: existing.status },
            { monthly_rent: updated.monthly_rent, status: updated.status }
          ),
          ...prev.audit_logs,
        ],
      }));
      toast('success', `Tenant ${updated.full_name} updated.`);
      return { ok: true };
    },
    [isAdmin, state.tenants, mode, adminPhone, toast, fetchSnapshotForPhone]
  );

  const deactivateTenant = useCallback(
    (tenantId: string) => {
      if (!isAdmin) return { ok: false, error: 'Admin permission required.' };
      const t = state.tenants.find((x) => x.id === tenantId);
      if (!t) return { ok: false, error: 'Tenant not found.' };

      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_deactivate_tenant', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_tenant_id: tenantId,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', `${t.full_name} deactivated.`);
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return { ok: true };
      }

      const today = getTodayISO();
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        tenants: prev.tenants.map((x) =>
          x.id === tenantId ? { ...x, status: 'inactive', exit_date: today, updated_at: now } : x
        ),
        houses: prev.houses.map((h) =>
          h.id === t.house_id ? { ...h, occupancy_status: 'vacant', updated_at: now } : h
        ),
        profiles: prev.profiles.map((p) => (p.id === t.profile_id ? { ...p, is_active: false } : p)),
        audit_logs: [
          appendAudit(prev, 'DEACTIVATE_TENANT', 'tenant', tenantId, { status: 'active' }, { status: 'inactive', exit_date: today }),
          ...prev.audit_logs,
        ],
      }));
      toast('success', `${t.full_name} deactivated. House is now vacant.`);
      return { ok: true };
    },
    [isAdmin, state.tenants, mode, adminPhone, toast, fetchSnapshotForPhone]
  );

  // Generate monthly rent records
  const generateMonthlyRents = useCallback(
    (billingMonth: string) => {
      const monthStart = `${billingMonth.slice(0, 7)}-01`;
      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_generate_monthly_rents', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_billing_month: monthStart,
          })
          .then(({ data, error }) => {
            if (error) toast('error', error.message);
            else {
              const count = Number(data) || 0;
              toast(
                count > 0 ? 'success' : 'info',
                count > 0
                  ? `Generated ${count} rent record(s) for ${monthStart}.`
                  : `All active tenants already have records for ${monthStart}.`
              );
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return { created: 0 };
      }

      let created = 0;
      const now = new Date().toISOString();
      setState((prev) => {
        const added: RentRecord[] = [];
        for (const t of prev.tenants) {
          if (t.status !== 'active') continue;
          const exists = prev.rent_records.some(
            (r) => r.tenant_id === t.id && r.billing_month === monthStart
          );
          if (exists) continue;
          const dueDate = `${monthStart.slice(0, 7)}-${String(t.due_day).padStart(2, '0')}`;
          added.push({
            id: generateId('rr'),
            house_id: t.house_id,
            tenant_id: t.id,
            billing_month: monthStart,
            expected_amount: t.monthly_rent,
            paid_amount: 0,
            due_date: dueDate,
            status: computeRentStatus(t.monthly_rent, 0, dueDate),
            notes: '',
            created_at: now,
            updated_at: now,
          });
        }
        created = added.length;
        if (added.length === 0) return prev;
        return {
          ...prev,
          rent_records: [...prev.rent_records, ...added],
          audit_logs: [
            appendAudit(prev, 'GENERATE_MONTHLY_RENTS', 'rent_record', null, null, {
              billing_month: monthStart,
              records_created: added.length,
            }),
            ...prev.audit_logs,
          ],
        };
      });
      return { created };
    },
    [mode, adminPhone, toast, fetchSnapshotForPhone]
  );

  // Record payment with explicit allocations
  const recordPayment = useCallback(
    async (payload: RecordPaymentPayload) => {
      if (!isAdmin) return { ok: false, error: 'Only active admins can record payments.' };

      const amount = roundMoney(payload.amount);
      if (amount <= 0) return { ok: false, error: 'Payment amount must be greater than ₹0.' };

      const validAllocs = payload.allocations
        .map((a) => ({
          rent_record_id: a.rent_record_id,
          allocated_amount: roundMoney(a.allocated_amount),
        }))
        .filter((a) => a.allocated_amount > 0);

      if (validAllocs.length === 0) {
        return { ok: false, error: 'Please explicitly allocate the payment to at least one rent month.' };
      }

      const totalAllocated = sumMoney(validAllocs.map((a) => a.allocated_amount));
      if (!moneyEquals(totalAllocated, amount)) {
        return {
          ok: false,
          error: `Allocated total (₹${totalAllocated}) must exactly match payment amount (₹${amount}).`,
        };
      }

      if (mode === 'supabase' && supabase) {
        const { data, error } = await supabase.rpc('rl_record_payment', {
          p_admin_phone: adminPhone,
          p_admin_password: adminPassword,
          p_tenant_id: payload.tenant_id,
          p_amount: amount,
          p_payment_date: payload.payment_date,
          p_payment_method: payload.payment_method,
          p_allocations: validAllocs,
          p_reference_number: payload.reference_number || null,
          p_notes: payload.notes || '',
          p_recorded_by_id: payload.recorded_by_id,
          p_idempotency_key: payload.idempotency_key || generateId('idem'),
        });
        if (error) return { ok: false, error: error.message };
        const saved = { ...(data as Payment), amount: Number((data as Payment).amount) };
        await fetchSnapshotForPhone(adminPhone, adminPassword);
        toast('success', `Payment recorded — Receipt #${saved.receipt_number}`);
        return { ok: true, payment: saved };
      }

      const tenant = state.tenants.find((t) => t.id === payload.tenant_id);
      if (!tenant) return { ok: false, error: 'Selected tenant not found.' };
      const recorder = state.profiles.find((p) => p.id === payload.recorded_by_id && p.role === 'admin');
      if (!recorder) return { ok: false, error: 'Select a valid recording admin.' };

      const trimmedRef = payload.reference_number?.trim() || null;
      if (
        trimmedRef &&
        state.payments.some(
          (p) => p.tenant_id === tenant.id && p.reference_number === trimmedRef && !p.is_reversal
        )
      ) {
        return {
          ok: false,
          error: `Duplicate reference number "${trimmedRef}" already exists for this tenant.`,
        };
      }

      const now = new Date().toISOString();
      const ym = payload.payment_date.slice(0, 7).replace('-', '');
      const receipt = `RL-${ym}-${String(state.next_receipt_seq).padStart(4, '0')}`;
      const payment: Payment = {
        id: generateId('pay'),
        receipt_number: receipt,
        house_id: tenant.house_id,
        tenant_id: tenant.id,
        amount,
        payment_date: payload.payment_date,
        payment_method: payload.payment_method,
        reference_number: trimmedRef,
        notes: payload.notes?.trim() || '',
        recorded_by: recorder.id,
        recorded_by_name: recorder.full_name,
        is_reversal: false,
        reverses_payment_id: null,
        idempotency_key: payload.idempotency_key || generateId('idem'),
        created_at: now,
      };

      const newAllocs: PaymentAllocation[] = validAllocs.map((a) => ({
        id: generateId('alloc'),
        payment_id: payment.id,
        rent_record_id: a.rent_record_id,
        allocated_amount: a.allocated_amount,
        created_at: now,
      }));

      setState((prev) => ({
        ...prev,
        payments: [payment, ...prev.payments],
        payment_allocations: [...prev.payment_allocations, ...newAllocs],
        rent_records: prev.rent_records.map((rr) => {
          const match = validAllocs.find((a) => a.rent_record_id === rr.id);
          if (!match) return rr;
          const newPaid = addMoney(rr.paid_amount, match.allocated_amount);
          return {
            ...rr,
            paid_amount: newPaid,
            status: computeRentStatus(rr.expected_amount, newPaid, rr.due_date),
            updated_at: now,
          };
        }),
        next_receipt_seq: prev.next_receipt_seq + 1,
        audit_logs: [
          appendAudit(
            prev,
            'RECORD_PAYMENT',
            'payment',
            payment.id,
            null,
            {
              receipt_number: payment.receipt_number,
              tenant: tenant.full_name,
              amount: payment.amount,
              allocations: validAllocs,
            },
            { id: recorder.id, name: recorder.full_name }
          ),
          ...prev.audit_logs,
        ],
      }));

      toast('success', `Payment recorded — Receipt #${receipt}`);
      return { ok: true, payment };
    },
    [isAdmin, mode, adminPhone, state, toast, fetchSnapshotForPhone]
  );

  // Reverse payment
  const reversePayment = useCallback(
    async (paymentId: string, reason: string) => {
      if (!isAdmin) return { ok: false, error: 'Admin permission required.' };
      if (!reason || reason.trim().length < 3) {
        return { ok: false, error: 'Please provide a clear reason for reversing this payment.' };
      }

      if (mode === 'supabase' && supabase) {
        const { error } = await supabase.rpc('rl_reverse_payment', {
          p_admin_phone: adminPhone,
          p_admin_password: adminPassword,
          p_payment_id: paymentId,
          p_reason: reason.trim(),
        });
        if (error) return { ok: false, error: error.message };
        await fetchSnapshotForPhone(adminPhone, adminPassword);
        toast('success', 'Payment reversed with audit log entry.');
        return { ok: true };
      }

      const orig = state.payments.find((p) => p.id === paymentId);
      if (!orig) return { ok: false, error: 'Original payment not found.' };
      if (orig.is_reversal) return { ok: false, error: 'Cannot reverse a reversal transaction.' };

      const origAllocs = state.payment_allocations.filter((a) => a.payment_id === paymentId);
      const now = new Date().toISOString();
      const reversal: Payment = {
        id: generateId('pay-rev'),
        receipt_number: `REV-${orig.receipt_number}`,
        house_id: orig.house_id,
        tenant_id: orig.tenant_id,
        amount: -orig.amount,
        payment_date: getTodayISO(),
        payment_method: orig.payment_method,
        reference_number: orig.reference_number,
        notes: `REVERSAL of ${orig.receipt_number}: ${reason.trim()}`,
        recorded_by: currentUser!.id,
        recorded_by_name: currentUser!.full_name,
        is_reversal: true,
        reverses_payment_id: orig.id,
        idempotency_key: `rev-${orig.id}`,
        created_at: now,
      };
      const revAllocs: PaymentAllocation[] = origAllocs.map((a) => ({
        id: generateId('alloc-rev'),
        payment_id: reversal.id,
        rent_record_id: a.rent_record_id,
        allocated_amount: -a.allocated_amount,
        created_at: now,
      }));

      setState((prev) => ({
        ...prev,
        payments: [reversal, ...prev.payments],
        payment_allocations: [...prev.payment_allocations, ...revAllocs],
        rent_records: prev.rent_records.map((rr) => {
          const match = origAllocs.find((a) => a.rent_record_id === rr.id);
          if (!match) return rr;
          const newPaid = Math.max(0, subtractMoney(rr.paid_amount, match.allocated_amount));
          return {
            ...rr,
            paid_amount: newPaid,
            status: computeRentStatus(rr.expected_amount, newPaid, rr.due_date),
            updated_at: now,
          };
        }),
        audit_logs: [
          appendAudit(prev, 'REVERSE_PAYMENT', 'payment', orig.id, { receipt_number: orig.receipt_number, amount: orig.amount }, { reversal_receipt: reversal.receipt_number, reason: reason.trim() }),
          ...prev.audit_logs,
        ],
      }));
      toast('success', `Reversal recorded (${reversal.receipt_number}). Original preserved.`);
      return { ok: true };
    },
    [isAdmin, mode, adminPhone, state, currentUser, toast, fetchSnapshotForPhone]
  );

  // WhatsApp manual reminder logging
  const sendReminder = useCallback(
    async (tenantId: string, _triggerType: 'manual' | 'automated', targetPhone?: string) => {
      if (!isAdmin) return { ok: false, status: 'failed' as const, error: 'Admin access required.' };
      const tenant = state.tenants.find((t) => t.id === tenantId);
      if (!tenant) return { ok: false, status: 'failed' as const, error: 'Tenant not found.' };
      const house = state.houses.find((h) => h.id === tenant.house_id);

      const unpaid = state.rent_records.filter(
        (r) => r.tenant_id === tenantId && subtractMoney(r.expected_amount, r.paid_amount) > 0
      );
      if (unpaid.length === 0) {
        return { ok: false, status: 'skipped' as const, error: 'No outstanding balance for this tenant.' };
      }

      const phoneToUse = targetPhone || tenant.phone;
      const { message, totalOutstanding } = buildWhatsAppReminderMessage(
        tenant.full_name,
        unpaid,
        house?.house_number
      );
      const waUrl = buildWhatsAppClickToChatUrl(phoneToUse, message);

      if (mode === 'supabase' && supabase) {
        const { error } = await supabase.rpc('rl_log_reminder', {
          p_admin_phone: adminPhone,
          p_admin_password: adminPassword,
          p_tenant_id: tenantId,
          p_phone_used: phoneToUse,
          p_rent_record_ids: unpaid.map((u) => u.id),
          p_outstanding_amount: totalOutstanding,
          p_message_body: message,
        });
        if (error) toast('error', error.message);
        else void fetchSnapshotForPhone(adminPhone, adminPassword);
        return { ok: true, status: 'preview' as const, waUrl, message };
      }

      const log: ReminderLog = {
        id: generateId('rem'),
        tenant_id: tenantId,
        house_id: tenant.house_id,
        rent_record_ids: unpaid.map((u) => u.id),
        reminder_cycle: `${getTodayISO().slice(0, 7)}:manual`,
        trigger_type: 'manual',
        channel: 'whatsapp_click_to_chat',
        status: 'preview',
        outstanding_amount: totalOutstanding,
        message_body: message,
        provider_message_id: null,
        error_message: `Opened WhatsApp Click-to-Chat for ${phoneToUse}.`,
        sent_by: currentUser?.id || null,
        created_at: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        reminder_logs: [log, ...prev.reminder_logs],
        audit_logs: [
          appendAudit(prev, 'OPEN_WHATSAPP_REMINDER', 'reminder_log', log.id, null, {
            tenant: tenant.full_name,
            phone: phoneToUse,
            outstanding_amount: totalOutstanding,
          }),
          ...prev.audit_logs,
        ],
      }));
      toast('success', `WhatsApp message ready for ${tenant.full_name}.`);
      return { ok: true, status: 'preview' as const, waUrl, message };
    },
    [isAdmin, mode, adminPhone, state, currentUser, toast, fetchSnapshotForPhone]
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      if (mode === 'supabase' && supabase) {
        const next = { ...state.settings, ...patch };
        void supabase
          .rpc('rl_update_settings', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_property_title: next.property_title,
            p_landlord_address: next.landlord_address,
            p_whatsapp_template_name: next.whatsapp_template_name,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', 'Settings saved to database.');
              void fetchSnapshotForPhone(adminPhone, adminPassword);
            }
          });
        return;
      }
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
      toast('success', 'Settings saved.');
    },
    [mode, adminPhone, state.settings, toast, fetchSnapshotForPhone]
  );

  const updateAdminProfile = useCallback(
    (id: string, full_name: string, phone: string) => {
      if (mode === 'supabase' && supabase) {
        void supabase
          .rpc('rl_update_admin_profile', {
            p_admin_phone: adminPhone,
            p_admin_password: adminPassword,
            p_profile_id: id,
            p_full_name: full_name,
            p_new_phone: phone,
          })
          .then(({ error }) => {
            if (error) toast('error', error.message);
            else {
              toast('success', 'Admin account updated.');
              void fetchSnapshotForPhone(id === currentUser?.id ? phone : adminPhone, adminPassword);
            }
          });
        return;
      }
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => (p.id === id ? { ...p, full_name, phone } : p)),
      }));
      toast('success', 'Admin account updated.');
    },
    [mode, adminPhone, currentUser, toast, fetchSnapshotForPhone]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createDemoState();
    setState(fresh);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    toast('info', 'Local data reset to the 2 admins and 6 houses.');
  }, [toast]);

  const value: RentLedgerContextValue = {
    mode,
    loading,
    state,
    currentUser,
    currentTenantRecord,
    isAdmin,
    isTenant,
    toast,
    loginWithPhone,
    loginDemoUser,
    sendOtp,
    verifyOtp,
    logout,
    addHouse,
    updateHouse,
    markHouseVacant,
    addTenant,
    updateTenant,
    deactivateTenant,
    generateMonthlyRents,
    recordPayment,
    reversePayment,
    sendReminder,
    updateSettings,
    updateAdminProfile,
    resetDemoData,
    refreshFromSupabase,
  };

  return (
    <RentLedgerContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </RentLedgerContext.Provider>
  );
};

export function useRentLedger(): RentLedgerContextValue {
  const ctx = useContext(RentLedgerContext);
  if (!ctx) throw new Error('useRentLedger must be used inside RentLedgerProvider');
  return ctx;
}
