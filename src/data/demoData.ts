import { RentLedgerState, RentRecord, RentStatus } from '../types';

/**
 * Initial RentLedger property configuration.
 * Contains the 2 Admin accounts (Abdul Kalam & Rehana) and 6 occupied houses.
 * ZERO fabricated past payment records are invented — start recording real payments right away.
 */

const INIT_NOW = '2026-12-30T17:30:00.000Z';

function computeInitialStatus(expected: number, paid: number, dueDate: string): RentStatus {
  const today = new Date().toISOString().slice(0, 10);
  if (paid >= expected) return 'paid';
  if (today > dueDate) return 'overdue';
  if (paid > 0) return 'partial';
  return 'pending';
}

function makeInitialRentRecord(
  id: string,
  house_id: string,
  tenant_id: string,
  billing_month: string,
  expected_amount: number,
  due_day: number
): RentRecord {
  const ym = billing_month.slice(0, 7);
  const due_date = `${ym}-${String(due_day).padStart(2, '0')}`;
  return {
    id,
    house_id,
    tenant_id,
    billing_month,
    expected_amount,
    paid_amount: 0,
    due_date,
    status: computeInitialStatus(expected_amount, 0, due_date),
    notes: 'Opening rent record — record payment when received',
    created_at: INIT_NOW,
    updated_at: INIT_NOW,
  };
}

export function createDemoState(): RentLedgerState {
  // 2 Admin accounts + 6 Tenant accounts
  const profiles: RentLedgerState['profiles'] = [
    {
      id: 'admin-abdul-kalam',
      full_name: 'Abdul Kalam',
      phone: '9441452049',
      role: 'admin',
      admin_label: 'Abdul Kalam',
      is_active: true,
      created_at: INIT_NOW,
    },
    {
      id: 'admin-rehana',
      full_name: 'Rehana',
      phone: '9441699238',
      role: 'admin',
      admin_label: 'Rehana',
      is_active: true,
      created_at: INIT_NOW,
    },
    {
      id: 'user-tenant-ahamad',
      full_name: 'Ahamad',
      phone: '9293056579',
      role: 'tenant',
      admin_label: null,
      is_active: true,
      created_at: INIT_NOW,
    },
    {
      id: 'user-tenant-mohidin',
      full_name: 'Mohidin',
      phone: '7995653397',
      role: 'tenant',
      admin_label: null,
      is_active: true,
      created_at: INIT_NOW,
    },
    {
      id: 'user-tenant-subbani',
      full_name: 'Subbani',
      phone: '8886233609',
      role: 'tenant',
      admin_label: null,
      is_active: true,
      created_at: INIT_NOW,
    },
    {
      id: 'user-tenant-malleswari',
      full_name: 'Malleswari',
      phone: '7396131826',
      role: 'tenant',
      admin_label: null,
      is_active: true,
      created_at: INIT_NOW,
    },
    {
      id: 'user-tenant-naveen',
      full_name: 'Naveen',
      phone: '9063285840',
      role: 'tenant',
      admin_label: null,
      is_active: true,
      created_at: INIT_NOW,
    },
    {
      id: 'user-tenant-anji',
      full_name: 'Anji',
      phone: '9701985781',
      role: 'tenant',
      admin_label: null,
      is_active: true,
      created_at: INIT_NOW,
    },
  ];

  // 6 Residential Houses (Ongole: 3, KVL: 2, NGP: 1) — Total Monthly Rent: ₹21,300
  const houses: RentLedgerState['houses'] = [
    {
      id: 'house-ong-1',
      house_number: 'ONG-1',
      house_name: 'Ongole House 1',
      monthly_rent: 5000,
      due_day: 10,
      address: 'Ongole',
      occupancy_status: 'occupied',
      notes: 'Due on 10th of every month',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'house-ong-2',
      house_number: 'ONG-2',
      house_name: 'Ongole House 2',
      monthly_rent: 5500,
      due_day: 10,
      address: 'Ongole',
      occupancy_status: 'occupied',
      notes: 'Due on 10th of every month',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'house-ong-3',
      house_number: 'ONG-3',
      house_name: 'Ongole House 3',
      monthly_rent: 3000,
      due_day: 1,
      address: 'Ongole',
      occupancy_status: 'occupied',
      notes: 'Due on 1st of every month',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'house-kvl-1',
      house_number: 'KVL-1',
      house_name: 'KVL House 1',
      monthly_rent: 3000,
      due_day: 1,
      address: 'KVL',
      occupancy_status: 'occupied',
      notes: 'Due on 1st of every month. Tenant has primary + additional contact number.',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'house-kvl-2',
      house_number: 'KVL-2',
      house_name: 'KVL House 2',
      monthly_rent: 3000,
      due_day: 1,
      address: 'KVL',
      occupancy_status: 'occupied',
      notes: 'Due on 1st of every month',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'house-ngp-1',
      house_number: 'NGP-1',
      house_name: 'NGP House 1',
      monthly_rent: 1800,
      due_day: 1,
      address: 'NGP',
      occupancy_status: 'occupied',
      notes: 'Due on 1st of every month',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
  ];

  // 6 Active Renters
  const tenants: RentLedgerState['tenants'] = [
    {
      id: 'tenant-ahamad',
      profile_id: 'user-tenant-ahamad',
      house_id: 'house-ong-1',
      full_name: 'Ahamad',
      phone: '9293056579',
      alternate_phone: null,
      monthly_rent: 5000,
      joining_date: '2026-12-01',
      exit_date: null,
      due_day: 10,
      status: 'active',
      whatsapp_reminders_enabled: true,
      notes: 'Ongole · DOP: 10th',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'tenant-mohidin',
      profile_id: 'user-tenant-mohidin',
      house_id: 'house-ong-2',
      full_name: 'Mohidin',
      phone: '7995653397',
      alternate_phone: null,
      monthly_rent: 5500,
      joining_date: '2026-12-01',
      exit_date: null,
      due_day: 10,
      status: 'active',
      whatsapp_reminders_enabled: true,
      notes: 'Ongole · DOP: 10th',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'tenant-subbani',
      profile_id: 'user-tenant-subbani',
      house_id: 'house-ong-3',
      full_name: 'Subbani',
      phone: '8886233609',
      alternate_phone: null,
      monthly_rent: 3000,
      joining_date: '2026-12-01',
      exit_date: null,
      due_day: 1,
      status: 'active',
      whatsapp_reminders_enabled: true,
      notes: 'Ongole · DOP: 1st',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'tenant-malleswari',
      profile_id: 'user-tenant-malleswari',
      house_id: 'house-kvl-1',
      full_name: 'Malleswari',
      phone: '7396131826',
      alternate_phone: '9440215058',
      monthly_rent: 3000,
      joining_date: '2026-12-01',
      exit_date: null,
      due_day: 1,
      status: 'active',
      whatsapp_reminders_enabled: true,
      notes: 'KVL · DOP: 1st · Both 7396131826 and 9440215058 belong to this house.',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'tenant-naveen',
      profile_id: 'user-tenant-naveen',
      house_id: 'house-kvl-2',
      full_name: 'Naveen',
      phone: '9063285840',
      alternate_phone: null,
      monthly_rent: 3000,
      joining_date: '2026-12-01',
      exit_date: null,
      due_day: 1,
      status: 'active',
      whatsapp_reminders_enabled: true,
      notes: 'KVL · DOP: 1st',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
    {
      id: 'tenant-anji',
      profile_id: 'user-tenant-anji',
      house_id: 'house-ngp-1',
      full_name: 'Anji',
      phone: '9701985781',
      alternate_phone: null,
      monthly_rent: 1800,
      joining_date: '2026-12-01',
      exit_date: null,
      due_day: 1,
      status: 'active',
      whatsapp_reminders_enabled: true,
      notes: 'NGP · DOP: 1st',
      created_at: INIT_NOW,
      updated_at: INIT_NOW,
    },
  ];

  // Opening rent records for December 2026 (no fabricated payments recorded)
  const rent_records: RentRecord[] = [
    makeInitialRentRecord('rr-ahamad-2026-12', 'house-ong-1', 'tenant-ahamad', '2026-12-01', 5000, 10),
    makeInitialRentRecord('rr-mohidin-2026-12', 'house-ong-2', 'tenant-mohidin', '2026-12-01', 5500, 10),
    makeInitialRentRecord('rr-subbani-2026-12', 'house-ong-3', 'tenant-subbani', '2026-12-01', 3000, 1),
    makeInitialRentRecord('rr-malleswari-2026-12', 'house-kvl-1', 'tenant-malleswari', '2026-12-01', 3000, 1),
    makeInitialRentRecord('rr-naveen-2026-12', 'house-kvl-2', 'tenant-naveen', '2026-12-01', 3000, 1),
    makeInitialRentRecord('rr-anji-2026-12', 'house-ngp-1', 'tenant-anji', '2026-12-01', 1800, 1),
  ];

  return {
    profiles,
    houses,
    tenants,
    rent_records,
    payments: [],
    payment_allocations: [],
    reminder_logs: [],
    audit_logs: [
      {
        id: 'aud-init',
        actor_id: 'admin-abdul-kalam',
        actor_name: 'System Setup',
        action: 'INITIALIZE_PROPERTIES',
        entity_type: 'house',
        entity_id: null,
        old_data: null,
        new_data: {
          admins: 2,
          houses: 6,
          total_expected_monthly_rent: 21300,
        },
        created_at: INIT_NOW,
      },
    ],
    settings: {
      property_title: 'Abdul Kalam & Rehana Properties',
      landlord_address: 'Ongole · KVL · NGP',
      whatsapp_api_configured: false,
      whatsapp_template_name: 'rent_reminder_notice',
      reminder_on_due_date: true,
      reminder_plus_3_days: true,
      reminder_plus_7_days: true,
      reminder_monthly_followup: true,
      onboarding_completed: true,
    },
    next_receipt_seq: 1001,
  };
}
