import React, { useEffect, useState } from 'react';
import { Clock, LogIn, LogOut, FileText, CalendarOff } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, NavTab } from '../types';
import { formatDate, formatMoney, formatPeriod } from '../lib/format';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { PayslipDocument } from '../components/PayslipDocument';
import { OFFICIAL_BRANDING } from '../config/branding';
import { CompanyLogo } from '../components/CompanyLogo';

export const EssPortalPage: React.FC<{ user: AuthUser; onTabChange: (tab: NavTab) => void }> = ({ user, onTabChange }) => {
  const [profile, setProfile] = useState<any | null>(null);
  const [todayAtt, setTodayAtt] = useState<any | null>(null);
  const [previewPayslip, setPreviewPayslip] = useState<any | null>(null);
  const [clockBusy, setClockBusy] = useState(false);

  const todayIso = new Date().toISOString().slice(0, 10);

  const load = async () => {
    if (!user.employee_id) return;
    const [p, a] = await Promise.all([
      api(`/api/employees/${user.employee_id}`),
      api(`/api/attendance/daily?date=${todayIso}`),
    ]);
    setProfile(p);
    const mine = a.records?.find((r: any) => r.employee_id === user.employee_id);
    setTodayAtt(mine || null);
  };

  useEffect(() => { load(); }, [user.employee_id]);

  const clock = async (action: 'in' | 'out') => {
    setClockBusy(true);
    try {
      await api('/api/attendance/clock', { method: 'POST', body: JSON.stringify({ action }) });
      await load();
    } finally {
      setClockBusy(false);
    }
  };

  const openPayslip = async (id: number) => {
    const res = await api(`/api/payslips/${id}`);
    setPreviewPayslip(res.payslip);
  };

  if (!user.employee_id) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-[13px] text-slate-500">
        No employee record is linked to this administrator account. Switch to an Employee demo account to preview the ESS portal.
      </div>
    );
  }

  if (!profile) return <div className="py-12 text-center text-[13px] text-slate-500">Loading your workspace...</div>;

  const emp = profile.employee;

  return (
    <div className="space-y-5">
      {/* Personal Welcome Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar initials={emp.avatar_initials} color={emp.avatar_color} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] font-semibold text-slate-900">Welcome, {emp.full_name.split(' ')[0]}</h1>
              <CountryBadge code={emp.country_code} showCurrency />
            </div>
            <div className="text-[12px] text-slate-500 mt-0.5">
              {emp.designation} · {emp.department_name} · {emp.work_location}
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <CompanyLogo size="xs" />
              <span className="text-[10.5px] font-semibold text-slate-500">{OFFICIAL_BRANDING.companyName}</span>
            </div>
          </div>
        </div>

        {/* Live Clock In / Out Widget */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex items-center gap-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Today · {formatDate(todayIso)}
            </div>
            <div className="text-[12px] font-medium text-slate-800 mt-1 tabular-nums">
              {todayAtt?.check_in ? `In: ${todayAtt.check_in}` : 'Not clocked in'}
              {todayAtt?.check_out ? ` · Out: ${todayAtt.check_out}` : ''}
              {todayAtt?.work_hours ? ` (${todayAtt.work_hours}h)` : ''}
            </div>
          </div>
          <div className="flex gap-2">
            {!todayAtt?.check_in ? (
              <button disabled={clockBusy} onClick={() => clock('in')} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-[12px] font-medium rounded-md cursor-pointer">
                <LogIn className="w-3.5 h-3.5" /> Clock In
              </button>
            ) : !todayAtt?.check_out ? (
              <button disabled={clockBusy} onClick={() => clock('out')} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F172A] hover:bg-slate-800 text-white text-[12px] font-medium rounded-md cursor-pointer">
                <LogOut className="w-3.5 h-3.5" /> Clock Out
              </button>
            ) : (
              <StatusBadge status={todayAtt.status} />
            )}
          </div>
        </div>
      </div>

      {/* Leave Balances */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-[14px] font-semibold text-slate-900">My Leave Balances</h2>
          <button onClick={() => onTabChange('leaves')} className="inline-flex items-center gap-1 text-[12px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer">
            <CalendarOff className="w-3.5 h-3.5" /> Apply for Leave
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {profile.leave_balances.map((b: any) => (
            <div key={b.id} className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-medium text-slate-500 truncate">{b.policy_name}</div>
              <div className="text-[22px] font-semibold text-slate-900 mt-1 tabular-nums">
                {Math.max(0, b.allocated - b.used - b.pending)}
                <span className="text-[11px] font-normal text-slate-400"> / {b.allocated} days</span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">Used: {b.used} · Pending: {b.pending}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Payslips */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-slate-900">Recent Payslips ({emp.currency_code})</h2>
            <button onClick={() => onTabChange('payslips')} className="text-[11px] font-medium text-blue-600 cursor-pointer">View all</button>
          </div>
          <div className="divide-y divide-slate-100">
            {profile.payslips.slice(0, 5).map((ps: any) => (
              <div key={ps.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[13px] font-medium text-slate-900">{formatPeriod(ps.period_year, ps.period_month)}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">Net: {formatMoney(ps.net_pay, ps.currency_code, { showCode: true })}</div>
                </div>
                <div className="flex items-center gap-2.5">
                  <StatusBadge status={ps.payment_status} />
                  <button onClick={() => openPayslip(ps.id)} className="text-[12px] font-medium text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer">
                    <FileText className="w-3.5 h-3.5" /> Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* My Recent Leave Requests */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-slate-900">My Leave Applications</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {profile.leave_requests.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-slate-500">No leave requests submitted yet.</div>
            ) : profile.leave_requests.slice(0, 5).map((lr: any) => (
              <div key={lr.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[13px] font-medium text-slate-900">{lr.policy_name} ({lr.total_days}d)</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">{formatDate(lr.start_date)} → {formatDate(lr.end_date)}</div>
                </div>
                <StatusBadge status={lr.status} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(previewPayslip)}
        onClose={() => setPreviewPayslip(null)}
        title="My Payslip"
        size="xl"
        footer={
          <>
            <button onClick={() => setPreviewPayslip(null)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Close</button>
            <button onClick={() => window.print()} className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Print / Save PDF</button>
          </>
        }
      >
        <PayslipDocument payslip={previewPayslip} />
      </Modal>
    </div>
  );
};
