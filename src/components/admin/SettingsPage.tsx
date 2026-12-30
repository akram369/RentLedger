import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Database,
  MessageSquare,
  RotateCcw,
  History,
  Save,
} from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { formatDateTime } from '../../lib/format';
import { ConfirmDialog } from '../ui/Modal';

export const SettingsPage: React.FC = () => {
  const { mode, state, updateSettings, updateAdminProfile, resetDemoData } = useRentLedger();
  const admins = state.profiles.filter((p) => p.role === 'admin');
  const [confirmReset, setConfirmReset] = useState(false);

  const [propertyTitle, setPropertyTitle] = useState(state.settings.property_title);
  const [address, setAddress] = useState(state.settings.landlord_address);
  const [templateName, setTemplateName] = useState(state.settings.whatsapp_template_name);
  const [adminDrafts, setAdminDrafts] = useState<Record<string, { full_name: string; phone: string }>>(
    () =>
      Object.fromEntries(
        admins.map((a) => [a.id, { full_name: a.full_name, phone: a.phone }])
      )
  );

  useEffect(() => {
    setPropertyTitle(state.settings.property_title);
    setAddress(state.settings.landlord_address);
    setTemplateName(state.settings.whatsapp_template_name);
  }, [
    state.settings.property_title,
    state.settings.landlord_address,
    state.settings.whatsapp_template_name,
  ]);

  useEffect(() => {
    setAdminDrafts(
      Object.fromEntries(admins.map((a) => [a.id, { full_name: a.full_name, phone: a.phone }]))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.profiles]);

  const checklist = [
    { label: 'Two independent admin accounts (Abdul Kalam & Rehana)', done: admins.length >= 2 },
    { label: 'All 6 houses configured', done: state.houses.length >= 6 },
    { label: 'Tenants assigned with rent & due day', done: state.tenants.some((t) => t.status === 'active') },
    { label: 'Live Supabase PostgreSQL connected', done: mode === 'supabase' },
    { label: 'Manual WhatsApp reminders ready (Click-to-Chat)', done: true },
  ];

  return (
    <div className="space-y-6">
      {/* Onboarding & Setup Checklist */}
      <div className="rl-card p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Onboarding & Production Checklist</h2>
            <p className="text-xs text-slate-500">
              Complete these steps to go live with real family property records. See{' '}
              <code>SETUP_GUIDE.md</code> in the repository root.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              mode === 'supabase'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-800'
            }`}
          >
            {mode === 'supabase' ? 'Supabase Connected' : 'Demo Mode'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {checklist.map((item) => (
            <div
              key={item.label}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                item.done
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              <CheckCircle2
                className={`h-4 w-4 shrink-0 ${item.done ? 'text-emerald-600' : 'text-slate-300'}`}
              />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Admin Accounts (Father & Mother) */}
      <div className="rl-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-blue-800" />
          <h2 className="text-sm font-semibold text-slate-900">Admin Accounts (Father & Mother)</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {admins.map((a) => {
            const draft = adminDrafts[a.id] || { full_name: a.full_name, phone: a.phone };
            return (
              <div key={a.id} className="rounded-lg border border-slate-200 p-4">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {a.admin_label || 'Admin'}
                </div>
                <div className="space-y-3">
                  <input
                    type="text"
                    value={draft.full_name}
                    onChange={(e) =>
                      setAdminDrafts({
                        ...adminDrafts,
                        [a.id]: { ...draft, full_name: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="tel"
                    value={draft.phone}
                    onChange={(e) =>
                      setAdminDrafts({
                        ...adminDrafts,
                        [a.id]: { ...draft, phone: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => updateAdminProfile(a.id, draft.full_name, draft.phone)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <Save className="h-3.5 w-3.5" /> Update Account
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* General & WhatsApp Config */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rl-card p-5">
          <div className="mb-3 flex items-center gap-2">
            <Database className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">Property Profile</h2>
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Property Portfolio Name
              </label>
              <input
                type="text"
                value={propertyTitle}
                onChange={(e) => setPropertyTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Landlord / Property Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                updateSettings({ property_title: propertyTitle, landlord_address: address })
              }
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Save Property Settings
            </button>
          </div>
        </div>

        <div className="rl-card p-5">
          <div className="mb-3 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-slate-900">WhatsApp Reminders</h2>
          </div>
          <div className="space-y-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-900">
              Mode: <strong>Manual 1-Tap Click-to-Chat</strong> — uses your regular WhatsApp app,
              no API key needed.
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Optional: if you ever want fully automated daily sends later, configure the WhatsApp
              Business Cloud API template below and see <code>SETUP_GUIDE.md</code>.
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Optional Cloud API Template Name
              </label>
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => updateSettings({ whatsapp_template_name: templateName })}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Save Template Name
            </button>
          </div>
        </div>
      </div>

      {/* Audit Log Viewer */}
      <div className="rl-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">Financial Audit Trail</h2>
          </div>
          <span className="text-xs text-slate-500">{state.audit_logs.length} event(s)</span>
        </div>
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Admin</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.audit_logs.map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                    {formatDateTime(log.created_at)}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{log.actor_name}</td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500">
                    {log.new_data ? JSON.stringify(log.new_data) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Local Data Reset */}
      {mode === 'demo' && (
        <div className="rl-card flex flex-col gap-3 border-red-200 bg-red-50/40 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-red-900">Reset Local Data</h3>
            <p className="text-xs text-red-700">
              Restores the initial 2 admins and 6 houses configuration and clears locally recorded payments.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Data
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          resetDemoData();
          setConfirmReset(false);
        }}
        title="Reset all local data?"
        description="This will restore the initial 2 admin accounts and 6 houses stored in your browser and clear recorded payments."
        confirmLabel="Reset Data"
        tone="danger"
      />
    </div>
  );
};
