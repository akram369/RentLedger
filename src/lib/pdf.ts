import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  House,
  Payment,
  PaymentAllocation,
  RentRecord,
  Tenant,
} from '../types';
import {
  formatBillingMonth,
  formatDate,
  formatINRPlain,
  paymentMethodLabel,
  rentStatusLabel,
} from './format';
import { subtractMoney, sumMoney } from './money';

function drawHeader(doc: jsPDF, title: string, subtitle: string) {
  // Deep navy bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('RentLedger', 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text('Smart Rent Management System', 14, 21);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  const pageW = doc.internal.pageSize.getWidth();
  doc.text(title, pageW - 14, 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(subtitle, pageW - 14, 21, { align: 'right' });
}

export function downloadPaymentReceiptPDF(params: {
  payment: Payment;
  tenant: Tenant;
  house: House;
  allocations: PaymentAllocation[];
  rentRecords: RentRecord[];
}) {
  const { payment, tenant, house, allocations, rentRecords } = params;
  const doc = new jsPDF();

  drawHeader(
    doc,
    payment.is_reversal ? 'REVERSAL RECEIPT' : 'RENT RECEIPT',
    `Receipt #: ${payment.receipt_number}`
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);

  let y = 40;
  doc.setFont('helvetica', 'bold');
  doc.text('Received From', 14, y);
  doc.text('Property & Receipt Details', 112, y);

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Tenant: ${tenant.full_name}`, 14, y);
  doc.text(`Payment Date: ${formatDate(payment.payment_date)}`, 112, y);

  y += 5.5;
  doc.text(`Mobile: ${tenant.phone}`, 14, y);
  doc.text(`Method: ${paymentMethodLabel(payment.payment_method)}`, 112, y);

  y += 5.5;
  doc.text(`House: ${house.house_number} — ${house.house_name}`, 14, y);
  doc.text(`Reference: ${payment.reference_number || 'N/A'}`, 112, y);

  y += 5.5;
  doc.text(`Address: ${house.address || '—'}`, 14, y, { maxWidth: 90 });
  doc.text(`Recorded By: ${payment.recorded_by_name}`, 112, y);

  // Allocation breakdown
  const rrMap = new Map(rentRecords.map((r) => [r.id, r]));
  const rows = allocations.map((a) => {
    const rr = rrMap.get(a.rent_record_id);
    const bal = rr ? subtractMoney(rr.expected_amount, rr.paid_amount) : 0;
    return [
      rr ? formatBillingMonth(rr.billing_month) : 'Rent Period',
      rr ? formatINRPlain(rr.expected_amount) : '—',
      formatINRPlain(a.allocated_amount),
      rr ? formatINRPlain(bal) : '—',
      rr ? rentStatusLabel(rr.status) : '—',
    ];
  });

  autoTable(doc, {
    startY: 74,
    head: [['Rent Month', 'Expected Rent', 'Allocated Amount', 'Remaining Balance', 'Status']],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'center' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 110;

  // Total box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(118, finalY + 8, 78, 16, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(payment.is_reversal ? 'Amount Reversed:' : 'Total Received:', 123, finalY + 18);
  doc.text(formatINRPlain(payment.amount), 191, finalY + 18, { align: 'right' });

  if (payment.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Notes: ${payment.notes}`, 14, finalY + 18, { maxWidth: 98 });
  }

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(14, 272, 196, 272);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'This is a computer-generated receipt from RentLedger. Historical payment records are immutable.',
    14,
    279
  );
  doc.text(`Generated ${new Date().toLocaleString('en-IN')}`, 196, 279, { align: 'right' });

  doc.save(`RentLedger-Receipt-${payment.receipt_number}.pdf`);
}

export function downloadTenantStatementPDF(params: {
  tenant: Tenant;
  house: House;
  rentRecords: RentRecord[];
  payments: Payment[];
}) {
  const { tenant, house, rentRecords, payments } = params;
  const doc = new jsPDF();

  drawHeader(doc, 'TENANT STATEMENT', `${house.house_number} · ${tenant.full_name}`);

  const totalExpected = sumMoney(rentRecords.map((r) => r.expected_amount));
  const totalPaid = sumMoney(rentRecords.map((r) => r.paid_amount));
  const totalBalance = subtractMoney(totalExpected, totalPaid);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Statement Summary', 14, 38);

  doc.setFont('helvetica', 'normal');
  doc.text(`Tenant: ${tenant.full_name} (${tenant.phone})`, 14, 44);
  doc.text(`House: ${house.house_number} — ${house.house_name}`, 14, 49.5);
  doc.text(`Monthly Rent: ${formatINRPlain(tenant.monthly_rent)}   |   Due Day: ${tenant.due_day}`, 14, 55);

  doc.setFont('helvetica', 'bold');
  doc.text(`Total Expected: ${formatINRPlain(totalExpected)}`, 14, 64);
  doc.setTextColor(5, 150, 105);
  doc.text(`Total Paid: ${formatINRPlain(totalPaid)}`, 82, 64);
  doc.setTextColor(totalBalance > 0 ? 220 : 15, totalBalance > 0 ? 38 : 23, totalBalance > 0 ? 38 : 42);
  doc.text(`Outstanding: ${formatINRPlain(totalBalance)}`, 142, 64);

  const sortedRecords = [...rentRecords].sort((a, b) => a.billing_month.localeCompare(b.billing_month));
  autoTable(doc, {
    startY: 71,
    head: [['Rent Month', 'Due Date', 'Expected', 'Paid', 'Balance', 'Status']],
    body: sortedRecords.map((r) => [
      formatBillingMonth(r.billing_month),
      formatDate(r.due_date),
      formatINRPlain(r.expected_amount),
      formatINRPlain(r.paid_amount),
      formatINRPlain(subtractMoney(r.expected_amount, r.paid_amount)),
      rentStatusLabel(r.status),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'center' },
    },
  });

  const yAfter = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120) + 10;

  if (payments.length > 0 && yAfter < 250) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Payment Transactions', 14, yAfter);

    autoTable(doc, {
      startY: yAfter + 4,
      head: [['Date', 'Receipt #', 'Method', 'Reference', 'Recorded By', 'Amount']],
      body: [...payments]
        .sort((a, b) => b.payment_date.localeCompare(a.payment_date))
        .map((p) => [
          formatDate(p.payment_date),
          p.receipt_number,
          paymentMethodLabel(p.payment_method),
          p.reference_number || '—',
          p.recorded_by_name,
          formatINRPlain(p.amount),
        ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 5: { halign: 'right' } },
    });
  }

  doc.save(`RentLedger-Statement-${house.house_number}.pdf`);
}

export function downloadTableReportPDF(params: {
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  filename: string;
  landscape?: boolean;
}) {
  const doc = new jsPDF({ orientation: params.landscape ? 'landscape' : 'portrait' });
  drawHeader(doc, params.title.toUpperCase(), params.subtitle);

  autoTable(doc, {
    startY: 36,
    head: [params.headers],
    body: params.rows.map((r) => r.map((c) => String(c))),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
