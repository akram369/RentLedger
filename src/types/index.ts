export type UserRole = 'admin' | 'tenant';
export type OccupancyStatus = 'occupied' | 'vacant';
export type TenantStatus = 'active' | 'inactive';
export type RentStatus = 'paid' | 'partial' | 'pending' | 'overdue';
export type PaymentMethod = 'cash' | 'gpay' | 'phonepe' | 'bank_transfer' | 'other';
export type ReminderStatus = 'sent' | 'delivered' | 'read' | 'failed' | 'preview' | 'skipped';

export interface Profile {
  id: string;
  full_name: string;
  phone: string;
  role: UserRole;
  admin_label: string | null;
  is_active: boolean;
  created_at: string;
}

export interface House {
  id: string;
  house_number: string;
  house_name: string;
  monthly_rent: number;
  due_day: number;
  address: string;
  occupancy_status: OccupancyStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: string;
  profile_id: string | null;
  house_id: string;
  full_name: string;
  phone: string;
  alternate_phone?: string | null;
  monthly_rent: number;
  joining_date: string; // YYYY-MM-DD
  exit_date: string | null;
  due_day: number;
  status: TenantStatus;
  whatsapp_reminders_enabled: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface RentRecord {
  id: string;
  house_id: string;
  tenant_id: string;
  billing_month: string; // YYYY-MM-01
  expected_amount: number;
  paid_amount: number;
  due_date: string; // YYYY-MM-DD
  status: RentStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  receipt_number: string;
  house_id: string;
  tenant_id: string;
  amount: number; // positive for normal payment, negative for reversal
  payment_date: string; // YYYY-MM-DD
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string;
  recorded_by: string;
  recorded_by_name: string;
  is_reversal: boolean;
  reverses_payment_id: string | null;
  idempotency_key: string | null;
  created_at: string;
}

export interface PaymentAllocation {
  id: string;
  payment_id: string;
  rent_record_id: string;
  allocated_amount: number;
  created_at: string;
}

export interface ReminderLog {
  id: string;
  tenant_id: string;
  house_id: string;
  rent_record_ids: string[];
  reminder_cycle: string;
  trigger_type: 'automated' | 'manual';
  channel: 'whatsapp_cloud_api' | 'whatsapp_preview' | 'whatsapp_click_to_chat';
  status: ReminderStatus;
  outstanding_amount: number;
  message_body: string;
  provider_message_id: string | null;
  error_message: string | null;
  sent_by: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export interface AppSettings {
  property_title: string;
  landlord_address: string;
  whatsapp_api_configured: boolean;
  whatsapp_template_name: string;
  reminder_on_due_date: boolean;
  reminder_plus_3_days: boolean;
  reminder_plus_7_days: boolean;
  reminder_monthly_followup: boolean;
  onboarding_completed: boolean;
}

export interface RentLedgerState {
  profiles: Profile[];
  houses: House[];
  tenants: Tenant[];
  rent_records: RentRecord[];
  payments: Payment[];
  payment_allocations: PaymentAllocation[];
  reminder_logs: ReminderLog[];
  audit_logs: AuditLog[];
  settings: AppSettings;
  next_receipt_seq: number;
}

export interface AllocationInput {
  rent_record_id: string;
  allocated_amount: number;
}

export type AdminRoute =
  | 'dashboard'
  | 'houses'
  | 'tenants'
  | 'payments'
  | 'pending'
  | 'reminders'
  | 'reports'
  | 'settings';

export type TenantRoute =
  | 'tenant-dashboard'
  | 'tenant-house'
  | 'tenant-history'
  | 'tenant-outstanding'
  | 'tenant-statements';
