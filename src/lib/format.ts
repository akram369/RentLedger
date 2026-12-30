import { PaymentMethod, RentRecord, RentStatus } from '../types';
import { subtractMoney, sumMoney } from './money';

export function formatINR(amount: number, showDecimals = false): string {
  const num = Number(amount) || 0;
  const absFormatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : num % 1 !== 0 ? 2 : 0,
  });
  return num < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`;
}

export function formatINRPlain(amount: number): string {
  const num = Number(amount) || 0;
  const absFormatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-Rs. ${absFormatted}` : `Rs. ${absFormatted}`;
}

export function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const clean = isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate;
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBillingMonth(billingMonth: string): string {
  const clean = billingMonth.length === 10 ? `${billingMonth}T00:00:00` : billingMonth;
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return billingMonth;
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function formatShortMonth(billingMonth: string): string {
  const clean = billingMonth.length === 10 ? `${billingMonth}T00:00:00` : billingMonth;
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return billingMonth;
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthStart(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export function paymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'gpay':
      return 'Google Pay';
    case 'phonepe':
      return 'PhonePe';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'other':
      return 'Other';
  }
}

export function rentStatusLabel(status: RentStatus): string {
  switch (status) {
    case 'paid':
      return 'Paid';
    case 'partial':
      return 'Partial';
    case 'pending':
      return 'Pending';
    case 'overdue':
      return 'Overdue';
  }
}

export function normalizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function phonesMatch(a: string, b: string): boolean {
  const na = normalizeIndianPhone(a);
  const nb = normalizeIndianPhone(b);
  return na.length >= 6 && na === nb;
}

const TELUGU_MONTHS = [
  'జనవరి',
  'ఫిబ్రవరి',
  'మార్చి',
  'ఏప్రిల్',
  'మే',
  'జూన్',
  'జూలై',
  'ఆగస్టు',
  'సెప్టెంబర్',
  'అక్టోబర్',
  'నవంబర్',
  'డిసెంబర్',
];

function formatBillingMonthTelugu(billingMonth: string): string {
  const clean = billingMonth.length === 10 ? `${billingMonth}T00:00:00` : billingMonth;
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return billingMonth;
  return `${TELUGU_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function buildWhatsAppReminderMessage(
  tenantName: string,
  unpaidRecords: RentRecord[],
  houseNumber?: string
): { message: string; totalOutstanding: number } {
  const sorted = [...unpaidRecords]
    .filter((r) => subtractMoney(r.expected_amount, r.paid_amount) > 0)
    .sort((a, b) => a.billing_month.localeCompare(b.billing_month));

  const englishLines = sorted.map((r) => {
    const bal = subtractMoney(r.expected_amount, r.paid_amount);
    return `${formatBillingMonth(r.billing_month)}: ${formatINR(bal)}`;
  });

  const teluguLines = sorted.map((r) => {
    const bal = subtractMoney(r.expected_amount, r.paid_amount);
    return `${formatBillingMonthTelugu(r.billing_month)}: ${formatINR(bal)}`;
  });

  const totalOutstanding = sumMoney(
    sorted.map((r) => subtractMoney(r.expected_amount, r.paid_amount))
  );

  const englishPart =
    `Hello ${tenantName},\n\n` +
    `This is a friendly reminder regarding your house rent${houseNumber ? ` (${houseNumber})` : ''}.\n\n` +
    `Pending Rent Details:\n\n` +
    `${englishLines.join('\n')}\n\n` +
    `Total Outstanding: ${formatINR(totalOutstanding)}\n\n` +
    `Kindly clear the outstanding amount at your earliest convenience.\n\n` +
    `You can check your complete payment history through your RentLedger account.\n\n` +
    `Thank you!`;

  const teluguPart =
    `నమస్కారం ${tenantName} గారు,\n\n` +
    `ఇది మీ ఇంటి అద్దె${houseNumber ? ` (${houseNumber})` : ''} గురించి మర్యాదపూర్వక గుర్తు చేయుట.\n\n` +
    `పెండింగ్ అద్దె వివరాలు:\n\n` +
    `${teluguLines.join('\n')}\n\n` +
    `మొత్తం బకాయి: ${formatINR(totalOutstanding)}\n\n` +
    `దయచేసి పెండింగ్ అద్దెను వీలైనంత త్వరగా చెల్లించండి.\n\n` +
    `మీ పూర్తి చెల్లింపు వివరాలను RentLedger లో చూసుకోవచ్చు.\n\n` +
    `ధన్యవాదాలు!`;

  const message = `${englishPart}\n\n────────────────────────\n\n${teluguPart}`;

  return { message, totalOutstanding };
}

export function buildWhatsAppClickToChatUrl(phone: string, message: string): string {
  return `https://wa.me/${normalizePhoneForWhatsApp(phone)}?text=${encodeURIComponent(message)}`;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
