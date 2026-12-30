import React, { useEffect, useState } from 'react';
import { Plus, Check, X } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData, Employee } from '../types';
import { formatDate } from '../lib/format';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';

interface LeavesPageProps {
  user: AuthUser;
  bootstrap: BootstrapData;
  selectedCountry: string;
}

export const LeavesPage: React.FC<LeavesPageProps> = ({ user, bootstrap, selectedCountry }) => {
  const [tab, setTab] = useState<'requests' | 'balances' | 'policies'>('requests');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [requests, setRequests] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [policies, setPolicies] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [applyOpen, setApplyOpen] = useState(false);
  const [reviewReq, setReviewReq] = useState<{ req: any; decision: 'Approved' | 'Rejected' } | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState<any>({
    employee_id: user.employee_id || '',
    policy_id: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    half_day: false,
    reason: '',
  });

  const canApprove = ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN', 'MANAGER'].includes(user.role);

  const load = async () => {
    const [r1, r2, r3] = await Promise.all([
      api(`/api/leaves/requests?country=${selectedCountry}&status=${statusFilter}`),
      api(`/api/leaves/balances?country=${selectedCountry}`),
      api(`/api/leaves/policies?country=${selectedCountry}`),
    ]);
    setRequests(r1.requests);
    setBalances(r2.balances);
    setPolicies(r3.policies);

    if (canApprove) {
      const emps = await api<{ employees: Employee[] }>(`/api/employees?country=${selectedCountry}&status=Active`);
      setEmployees(emps.employees);
    }
  };

  useEffect(() => { load(); }, [selectedCountry, statusFilter]);

  const selectedEmployeeCountry = user.role === 'EMPLOYEE'
    ? user.employee?.country_code
    : employees.find(e => String(e.id) === String(form.employee_id))?.country_code;

  const availablePolicies = policies.filter(p => !selectedEmployeeCountry || p.country_code === selectedEmployeeCountry);

  const openApply = () => {
    setError('');
    const empId = user.role === 'EMPLOYEE' ? user.employee_id : (employees[0]?.id || '');
    const empCC = user.role === 'EMPLOYEE' ? user.employee?.country_code : employees[0]?.country_code;
    const defaultPol = policies.find(p => p.country_code === empCC)?.id || policies[0]?.id || '';
    setForm({
      employee_id: empId,
      policy_id: defaultPol,
      start_date: new Date().toISOString().slice(0, 10),
      end_date: new Date().toISOString().slice(0, 10),
      half_day: false,
      reason: '',
    });
    setApplyOpen(true);
  };

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api('/api/leaves/requests', { method: 'POST', body: JSON.stringify(form) });
      setApplyOpen(false);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewReq) return;
    await api(`/api/leaves/requests/${reviewReq.req.id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: reviewReq.decision, comment: reviewComment }),
    });
    setReviewReq(null);
    setReviewComment('');
    load();
  };

  const pendingCount = requests.filter(r => r.status === 'Pending').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Leave Management</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Country-specific leave policies, balances, applications, and manager/HR approval workflows.
          </p>
        </div>
        <button
          onClick={openApply}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-[12px] font-medium rounded-md cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Apply for Leave
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between border-b border-slate-200 px-3 gap-2">
          <div className="flex">
            {([
              ['requests', `Applications (${requests.length})`],
              ['balances', 'Employee Balances'],
              ['policies', 'Country Leave Policies'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-3.5 py-3 text-[12px] font-medium border-b-2 cursor-pointer ${
                  tab === id ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
                {id === 'requests' && pendingCount > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 rounded-full">
                    {pendingCount}
                  </span>
                )}
              </button>
            ))}
          </div>
          {tab === 'requests' && (
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-2.5 py-1 text-[12px] border border-slate-200 rounded-md my-1.5">
              <option value="ALL">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          )}
        </div>

        {tab === 'requests' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="text-left py-2.5 px-3 font-semibold">Employee</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Country</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Leave Type</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Date Range</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Days</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Reason</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Status</th>
                  {canApprove && <th className="text-right py-2.5 px-3 font-semibold">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-slate-500">No leave requests found.</td></tr>
                ) : requests.map(lr => (
                  <tr key={lr.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar initials={lr.avatar_initials} color={lr.avatar_color} size="sm" />
                        <div>
                          <div className="font-medium text-slate-900">{lr.full_name}</div>
                          <div className="text-[11px] text-slate-500">{lr.department_name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3"><CountryBadge code={lr.country_code} /></td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-800">{lr.policy_name}</div>
                      <div className="text-[10px] text-slate-400">{lr.is_paid ? 'Paid Leave' : 'Unpaid (LOP)'}</div>
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDate(lr.start_date)} → {formatDate(lr.end_date)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums">{lr.total_days}</td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-[220px] truncate" title={lr.reason}>{lr.reason}</td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={lr.status} />
                      {lr.reviewed_by && <div className="text-[10px] text-slate-400 mt-0.5">by {lr.reviewed_by}</div>}
                    </td>
                    {canApprove && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {lr.status === 'Pending' ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              onClick={() => setReviewReq({ req: lr, decision: 'Approved' })}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded hover:bg-emerald-100 cursor-pointer"
                            >
                              <Check className="w-3 h-3" /> Approve
                            </button>
                            <button
                              onClick={() => setReviewReq({ req: lr, decision: 'Rejected' })}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-rose-50 text-rose-800 border border-rose-200 rounded hover:bg-rose-100 cursor-pointer"
                            >
                              <X className="w-3 h-3" /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Reviewed</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'balances' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="text-left py-2.5 px-3 font-semibold">Employee</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Country</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Policy</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Allocated</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Used</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Pending</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {balances.slice(0, 60).map(b => (
                  <tr key={b.id} className="hover:bg-slate-50/50">
                    <td className="py-2 px-3">
                      <span className="font-medium text-slate-900">{b.full_name}</span>
                    </td>
                    <td className="py-2 px-3"><CountryBadge code={b.country_code} /></td>
                    <td className="py-2 px-3 text-slate-700">{b.policy_name}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{b.allocated}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-600">{b.used}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-amber-700">{b.pending}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-900">{Math.max(0, b.allocated - b.used - b.pending)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'policies' && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {policies.map(p => (
              <div key={p.id} className="border border-slate-200 rounded-lg p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">{p.code}</span>
                  <CountryBadge code={p.country_code} />
                </div>
                <div className="text-[14px] font-semibold text-slate-900 mt-2">{p.name}</div>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{p.description}</p>
                <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px]">
                  <div><span className="text-slate-400">Annual Quota:</span> <strong className="tabular-nums">{p.annual_quota}d</strong></div>
                  <div><span className="text-slate-400">Carry Forward:</span> <strong className="tabular-nums">{p.carry_forward_limit}d</strong></div>
                  <div><span className="text-slate-400">Type:</span> <strong>{p.is_paid ? 'Paid' : 'Unpaid'}</strong></div>
                  <div><span className="text-slate-400">Notice:</span> <strong className="tabular-nums">{p.min_notice_days}d</strong></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Apply Leave Modal */}
      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="Submit Leave Application" size="md">
        <form onSubmit={submitLeave} className="space-y-3.5">
          {canApprove && (
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Employee</label>
              <select
                required
                value={form.employee_id}
                onChange={e => {
                  const emp = employees.find(x => String(x.id) === e.target.value);
                  const pol = policies.find(p => p.country_code === emp?.country_code)?.id || '';
                  setForm({ ...form, employee_id: e.target.value, policy_id: pol });
                }}
                className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md"
              >
                {employees.map(e => (
                  <option key={e.id} value={e.id}>{e.full_name} ({e.country_code})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Leave Policy</label>
            <select required value={form.policy_id} onChange={e => setForm({ ...form, policy_id: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              {availablePolicies.map(p => (
                <option key={p.id} value={p.id}>{p.name} ({p.country_code} · {p.is_paid ? 'Paid' : 'Unpaid'})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Start Date</label>
              <input required type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">End Date</label>
              <input required type="date" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-[12px] text-slate-700 cursor-pointer">
            <input type="checkbox" checked={form.half_day} onChange={e => setForm({ ...form, half_day: e.target.checked })} />
            Half-day leave (0.5 day)
          </label>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Reason *</label>
            <textarea required rows={3} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" placeholder="Brief reason for your leave application" />
          </div>
          {error && <div className="text-[12px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-3 py-2">{error}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApplyOpen(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Submit Request</button>
          </div>
        </form>
      </Modal>

      {/* Review Modal */}
      <Modal
        open={Boolean(reviewReq)}
        onClose={() => setReviewReq(null)}
        title={`${reviewReq?.decision} Leave Request`}
        subtitle={`${reviewReq?.req.full_name} · ${reviewReq?.req.policy_name} (${reviewReq?.req.total_days} day${reviewReq?.req.total_days === 1 ? '' : 's'})`}
        size="md"
      >
        <form onSubmit={submitReview} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Reviewer Comment (optional)</label>
            <textarea rows={3} value={reviewComment} onChange={e => setReviewComment(e.target.value)} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" placeholder="Approval confirmation or reschedule note..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewReq(null)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-[12px] font-medium text-white rounded-md cursor-pointer ${reviewReq?.decision === 'Approved' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-rose-700 hover:bg-rose-800'}`}
            >
              Confirm {reviewReq?.decision}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
