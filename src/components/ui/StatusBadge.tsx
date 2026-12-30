import React from 'react';
import { OccupancyStatus, ReminderStatus, RentStatus, TenantStatus } from '../../types';

const RENT_STYLES: Record<RentStatus, string> = {
  paid: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  partial: 'bg-amber-50 text-amber-700 ring-amber-200',
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  overdue: 'bg-red-50 text-red-700 ring-red-200',
};

const RENT_DOT: Record<RentStatus, string> = {
  paid: 'bg-emerald-500',
  partial: 'bg-amber-500',
  pending: 'bg-amber-400',
  overdue: 'bg-red-500',
};

const RENT_TEXT: Record<RentStatus, string> = {
  paid: 'Paid',
  partial: 'Partial',
  pending: 'Pending',
  overdue: 'Overdue',
};

export const RentStatusBadge: React.FC<{ status: RentStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${RENT_STYLES[status]}`}
  >
    <span className={`h-1.5 w-1.5 rounded-full ${RENT_DOT[status]}`} />
    {RENT_TEXT[status]}
  </span>
);

export const OccupancyBadge: React.FC<{ status: OccupancyStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
      status === 'occupied'
        ? 'bg-blue-50 text-blue-800 ring-blue-200'
        : 'bg-slate-100 text-slate-600 ring-slate-200'
    }`}
  >
    {status === 'occupied' ? 'Occupied' : 'Vacant'}
  </span>
);

export const TenantStatusBadge: React.FC<{ status: TenantStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
      status === 'active'
        ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
        : 'bg-slate-100 text-slate-600 ring-slate-200'
    }`}
  >
    {status === 'active' ? 'Active' : 'Inactive'}
  </span>
);

export const ReminderStatusBadge: React.FC<{ status: ReminderStatus; channel?: string }> = ({
  status,
  channel,
}) => {
  const isClickToChat = channel === 'whatsapp_click_to_chat';
  const styles: Record<ReminderStatus, string> = {
    sent: 'bg-blue-50 text-blue-700 ring-blue-200',
    delivered: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    read: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
    failed: 'bg-red-50 text-red-700 ring-red-200',
    preview: isClickToChat
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : 'bg-amber-50 text-amber-800 ring-amber-200',
    skipped: 'bg-slate-100 text-slate-600 ring-slate-200',
  };
  const labels: Record<ReminderStatus, string> = {
    sent: 'Sent',
    delivered: 'Delivered',
    read: 'Read',
    failed: 'Failed',
    preview: isClickToChat ? 'Opened in WA' : 'Preview Only',
    skipped: 'Skipped',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
};
