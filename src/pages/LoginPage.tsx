import React, { useEffect, useState } from 'react';
import { Lock, ArrowRight, ShieldCheck, Globe } from 'lucide-react';
import { api } from '../lib/api';
import { CountryBadge } from '../components/CountryBadge';
import { CompanyLogo } from '../components/CompanyLogo';
import { OFFICIAL_BRANDING } from '../config/branding';

interface DemoAccount {
  id: number;
  email: string;
  full_name: string;
  role: string;
  role_label: string;
  country_scope: string;
  designation?: string;
  demo_password?: string;
}

export const LoginPage: React.FC<{ onSuccess: () => void }> = ({ onSuccess }) => {
  const [email, setEmail] = useState('admin@artstoheartsproject.com');
  const [password, setPassword] = useState('Admin@123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    api<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts')
      .then(res => setAccounts(res.accounts))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (acct: DemoAccount) => {
    if (!acct.demo_password) return;
    setEmail(acct.email);
    setPassword(acct.demo_password);
    setError('');
    setLoading(true);
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: acct.email, password: acct.demo_password }),
      });
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-[44%] bg-[#0F172A] text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="space-y-2.5">
            <CompanyLogo size="lg" onDark className="px-4 py-2.5 shadow-sm" />
            <div>
              <div className="text-[13px] font-bold tracking-wide text-white">
                {OFFICIAL_BRANDING.companyName}
              </div>
              <div className="text-[11px] text-slate-400">
                {OFFICIAL_BRANDING.registeredAddress}
              </div>
            </div>
          </div>

          <div className="mt-14 max-w-md">
            <h1 className="text-[28px] lg:text-[32px] font-semibold leading-tight tracking-tight">
              Unified HR & payroll operations across India and Pakistan.
            </h1>
            <p className="mt-4 text-[14px] text-slate-300 leading-relaxed">
              Manage country-isolated legal entities, statutory payroll compliance, attendance logs, leave workflows, and automated payslips with strict INR and PKR currency separation.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
            <div className="border border-slate-800 bg-slate-900/60 rounded-md p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-teal-300">
                <Globe className="w-3.5 h-3.5" /> India Entity
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                INR (₹) · EPF, ESI, PT & New Regime TDS calculations
              </div>
            </div>
            <div className="border border-slate-800 bg-slate-900/60 rounded-md p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-blue-300">
                <Globe className="w-3.5 h-3.5" /> Pakistan Entity
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                PKR (₨) · EOBI, PF & FBR salaried tax slab estimates
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800 flex items-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Role-based access control · Server-side SQLite persistence · Immutable payroll audit trails</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <div className="bg-white border border-slate-200 rounded-lg p-7 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-[11px] font-semibold uppercase tracking-wider">
              <Lock className="w-3.5 h-3.5" /> Secure Corporate Sign-In
            </div>
            <h2 className="text-[20px] font-semibold text-slate-900 mt-1.5">
              Sign in to HRMS Portal
            </h2>
            <p className="text-[12px] text-slate-500 mt-1">
              Enter your corporate credentials or select a pre-configured role account below.
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-[13px] border border-slate-300 rounded-md focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  placeholder="name@artstoheartsproject.com"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-[13px] border border-slate-300 rounded-md focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <div className="text-[12px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-[#0F172A] hover:bg-slate-800 disabled:opacity-60 text-white text-[13px] font-medium rounded-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {loading ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Demo role switcher cards */}
          {accounts.length > 0 && (
            <div className="mt-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Demo Role Accounts (One-Click Access)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {accounts.map(acct => (
                  <button
                    key={acct.id}
                    type="button"
                    disabled={loading}
                    onClick={() => quickLogin(acct)}
                    className="text-left bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 rounded-md p-2.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[12px] font-semibold text-slate-900 truncate">{acct.role_label}</span>
                      {acct.country_scope !== 'ALL' ? (
                        <CountryBadge code={acct.country_scope} />
                      ) : (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          Global
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{acct.full_name}</div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5 font-mono">{acct.email}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
