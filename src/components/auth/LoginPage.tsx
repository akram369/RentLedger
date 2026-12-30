import React, { useState } from 'react';
import {
  ShieldCheck,
  Smartphone,
  ArrowRight,
  CheckCircle2,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useRentLedger } from '../../context/RentLedgerContext';
import { Logo } from '../ui/Logo';

export const LoginPage: React.FC = () => {
  const { mode, loginWithPhone } = useRentLedger();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await loginWithPhone(phone.trim(), needsPassword ? password : undefined);
    setBusy(false);

    if (!res.ok) {
      if (res.requiresPassword) {
        setNeedsPassword(true);
      }
      if (res.error) {
        setError(res.error);
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-12">
      {/* Left Brand Panel */}
      <div className="relative flex flex-col justify-between bg-slate-900 px-6 py-10 text-white lg:col-span-5 lg:px-12 lg:py-14">
        <div>
          <Logo size="lg" light showSubtitle />
          <h1 className="mt-10 text-2xl font-bold tracking-tight text-white lg:text-3xl">
            Clear, trustworthy rent tracking for every house.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            One simple sign-in for everyone. Enter your registered mobile number and RentLedger
            automatically opens your dashboard.
          </p>

          <div className="mt-8 space-y-3.5 text-sm text-slate-200">
            {[
              'Single login page — automatically routes Admins & Renters',
              'Password-protected Admin access (bcrypt-verified in PostgreSQL)',
              'Strict privacy — tenants see only their own house & history',
              'Explicit month-by-month payment allocations & PDF receipts',
              '1-tap WhatsApp rent reminders & immutable audit trail',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 rounded-lg border border-white/10 bg-white/5 p-4 text-xs text-slate-300">
          <div className="flex items-center gap-2 font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Database-Enforced Security
          </div>
          <p className="mt-1">
            Permissions are enforced via Supabase Row Level Security (RLS) and password-verified
            database RPC functions. Financial figures use exact decimal arithmetic.
          </p>
        </div>
      </div>

      {/* Right Single Mobile-Number Login Panel */}
      <div className="flex items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7 lg:py-12">
        <div className="w-full max-w-md space-y-5">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Sign in to RentLedger
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {needsPassword
                ? 'Admin account detected. Enter your password to continue.'
                : 'Enter your registered mobile number to access your account.'}
            </p>
          </div>

          <div className="rl-card p-6 sm:p-7">
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                {needsPassword ? (
                  <Lock className="h-4 w-4 text-blue-800" />
                ) : (
                  <Smartphone className="h-4 w-4 text-blue-800" />
                )}
                {needsPassword ? 'Admin Verification' : 'Registered Mobile Number'}
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  mode === 'supabase'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {mode === 'supabase' ? 'Live Database' : 'Local Mode'}
              </span>
            </div>

            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="login-phone"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Mobile Number
                </label>
                <div
                  className={`flex overflow-hidden rounded-lg border bg-white ${
                    needsPassword
                      ? 'border-slate-200 bg-slate-50'
                      : 'border-slate-300 focus-within:border-blue-800 focus-within:ring-2 focus-within:ring-blue-800/15'
                  }`}
                >
                  <span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-600">
                    +91
                  </span>
                  <input
                    id="login-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    autoFocus={!needsPassword}
                    readOnly={needsPassword}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter 10-digit mobile number"
                    className="w-full bg-transparent px-3.5 py-2.5 text-sm text-slate-900 outline-none"
                    required
                  />
                </div>
              </div>

              {needsPassword && (
                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Admin Password
                  </label>
                  <div className="flex overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-blue-800 focus-within:ring-2 focus-within:ring-blue-800/15">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      autoFocus
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter admin password"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="px-3 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}

              <div className="flex gap-2">
                {needsPassword && (
                  <button
                    type="button"
                    onClick={() => {
                      setNeedsPassword(false);
                      setPassword('');
                      setError(null);
                    }}
                    className="rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Change
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {busy
                    ? 'Verifying...'
                    : needsPassword
                    ? 'Sign In'
                    : 'Continue'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
