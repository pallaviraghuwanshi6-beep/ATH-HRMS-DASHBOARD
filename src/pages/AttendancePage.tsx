import React, { useEffect, useState } from 'react';
import { Calendar, CheckSquare, Edit3, Grid, List, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData } from '../types';
import { formatDate, formatPeriod } from '../lib/format';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';

interface AttendancePageProps {
  user: AuthUser;
  bootstrap: BootstrapData;
  selectedCountry: string;
}

const MATRIX_DOT: Record<string, { label: string; cls: string }> = {
  Present: { label: 'P', cls: 'bg-emerald-100 text-emerald-800' },
  Remote: { label: 'W', cls: 'bg-blue-100 text-blue-800' },
  Late: { label: 'L', cls: 'bg-amber-100 text-amber-800' },
  'Half Day': { label: 'H', cls: 'bg-orange-100 text-orange-800' },
  'On Leave': { label: 'LV', cls: 'bg-indigo-100 text-indigo-800' },
  Absent: { label: 'A', cls: 'bg-rose-100 text-rose-800' },
  Holiday: { label: 'HO', cls: 'bg-slate-200 text-slate-600' },
  Weekend: { label: '', cls: 'bg-slate-50 text-slate-300' },
};

export const AttendancePage: React.FC<AttendancePageProps> = ({ user, bootstrap, selectedCountry }) => {
  const [view, setView] = useState<'daily' | 'monthly'>('daily');
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [dailyData, setDailyData] = useState<any | null>(null);
  const [monthlyData, setMonthlyData] = useState<any | null>(null);
  const [monthYear, setMonthYear] = useState({ year: bootstrap.organization.current_period_year, month: bootstrap.organization.current_period_month });
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [editRec, setEditRec] = useState<any | null>(null);
  const [markForm, setMarkForm] = useState({ status: 'Present', check_in: '09:00', check_out: '18:00', notes: '' });
  const [loading, setLoading] = useState(true);

  const canManage = ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN', 'MANAGER'].includes(user.role);
  const isHr = ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN'].includes(user.role);

  const loadDaily = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ date, country: selectedCountry, department_id: deptFilter, status: statusFilter });
      const res = await api(`/api/attendance/daily?${qs}`);
      setDailyData(res);
      setSelectedIds([]);
    } finally {
      setLoading(false);
    }
  };

  const loadMonthly = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ year: String(monthYear.year), month: String(monthYear.month), country: selectedCountry });
      const res = await api(`/api/attendance/monthly?${qs}`);
      setMonthlyData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (view === 'daily') loadDaily();
    else loadMonthly();
  }, [view, date, selectedCountry, deptFilter, statusFilter, monthYear]);

  const openRegularize = (rec: any) => {
    setEditRec(rec);
    setMarkForm({
      status: rec.status === 'Missing' ? 'Present' : rec.status,
      check_in: rec.check_in || '09:00',
      check_out: rec.check_out || '18:00',
      notes: rec.notes || '',
    });
  };

  const saveRegularize = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/attendance/mark', {
      method: 'POST',
      body: JSON.stringify({ employee_id: editRec.employee_id, work_date: date, ...markForm }),
    });
    setEditRec(null);
    loadDaily();
  };

  const bulkMark = async (status: string) => {
    if (selectedIds.length === 0) return;
    await api('/api/attendance/bulk-mark', {
      method: 'POST',
      body: JSON.stringify({ employee_ids: selectedIds, work_date: date, status }),
    });
    loadDaily();
  };

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const summary = dailyData?.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Attendance Management</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Track daily check-ins, detect missing logs, regularize entries, and review monthly matrices.
          </p>
        </div>
        <div className="inline-flex bg-white border border-slate-200 rounded-md p-0.5 text-[12px] font-medium">
          <button
            onClick={() => setView('daily')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded cursor-pointer ${view === 'daily' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
          >
            <List className="w-3.5 h-3.5" /> Daily Register
          </button>
          <button
            onClick={() => setView('monthly')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded cursor-pointer ${view === 'monthly' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
          >
            <Grid className="w-3.5 h-3.5" /> Monthly Matrix
          </button>
        </div>
      </div>

      {view === 'daily' && (
        <>
          {/* Summary Pills */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {[
                ['Total Active', summary.total, 'ALL', 'text-slate-900'],
                ['Present', summary.present, 'Present', 'text-emerald-700'],
                ['Remote', summary.remote, 'Remote', 'text-blue-700'],
                ['Late', summary.late, 'Late', 'text-amber-700'],
                ['On Leave', summary.on_leave, 'On Leave', 'text-indigo-700'],
                ['Absent', summary.absent, 'Absent', 'text-rose-700'],
                ['Missing Log', summary.missing, 'Missing', 'text-rose-700'],
              ].map(([label, val, filterKey, cls]) => (
                <button
                  key={String(label)}
                  onClick={() => setStatusFilter(String(filterKey))}
                  className={`bg-white border rounded-lg p-3 text-left transition-colors cursor-pointer ${
                    statusFilter === filterKey ? 'border-blue-500 ring-1 ring-blue-500/30' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-[11px] text-slate-500 font-medium">{label}</div>
                  <div className={`text-[20px] font-semibold tabular-nums mt-0.5 ${cls}`}>{val}</div>
                </button>
              ))}
            </div>
          )}

          {/* Missing Attendance Alert */}
          {summary && summary.missing > 0 && canManage && (
            <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-2.5 flex items-center justify-between gap-3 text-[12px] text-amber-900">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  <strong>{summary.missing} active employee{summary.missing === 1 ? '' : 's'}</strong> have missing attendance logs on {formatDate(date)}. Regularize before payroll cut-off.
                </span>
              </div>
              <button onClick={() => setStatusFilter('Missing')} className="text-amber-900 font-semibold underline cursor-pointer shrink-0">
                Filter Missing
              </button>
            </div>
          )}

          {/* Filter & Bulk Action Toolbar */}
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 border border-slate-200 rounded-md px-2.5 py-1.5 bg-white text-[12px]">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <input type="date" value={date} onChange={e => setDate(e.target.value)} className="focus:outline-none text-[12px]" />
              </div>
              <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
                <option value="ALL">All Departments</option>
                {bootstrap.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
                <option value="ALL">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Remote">Remote</option>
                <option value="Late">Late</option>
                <option value="Half Day">Half Day</option>
                <option value="On Leave">On Leave</option>
                <option value="Absent">Absent</option>
                <option value="Missing">Missing</option>
              </select>
            </div>

            {isHr && selectedIds.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-600 font-medium inline-flex items-center gap-1">
                  <CheckSquare className="w-3.5 h-3.5" /> {selectedIds.length} selected:
                </span>
                <button onClick={() => bulkMark('Present')} className="px-2.5 py-1 text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded hover:bg-emerald-100 cursor-pointer">Mark Present</button>
                <button onClick={() => bulkMark('Remote')} className="px-2.5 py-1 text-[11px] font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer">Mark Remote</button>
                <button onClick={() => bulkMark('Absent')} className="px-2.5 py-1 text-[11px] font-medium bg-rose-50 text-rose-800 border border-rose-200 rounded hover:bg-rose-100 cursor-pointer">Mark Absent</button>
              </div>
            )}
          </div>

          {/* Daily Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    {isHr && (
                      <th className="py-2.5 px-3 w-9">
                        <input
                          type="checkbox"
                          checked={dailyData?.records?.length > 0 && selectedIds.length === dailyData.records.length}
                          onChange={e => setSelectedIds(e.target.checked ? dailyData.records.map((r: any) => r.employee_id) : [])}
                        />
                      </th>
                    )}
                    <th className="text-left py-2.5 px-3 font-semibold">Employee</th>
                    <th className="text-left py-2.5 px-3 font-semibold">Country</th>
                    <th className="text-left py-2.5 px-3 font-semibold">Department</th>
                    <th className="text-left py-2.5 px-3 font-semibold">Status</th>
                    <th className="text-left py-2.5 px-3 font-semibold">Check In</th>
                    <th className="text-left py-2.5 px-3 font-semibold">Check Out</th>
                    <th className="text-right py-2.5 px-3 font-semibold">Hours / OT</th>
                    <th className="text-left py-2.5 px-3 font-semibold">Source</th>
                    {canManage && <th className="text-right py-2.5 px-3 font-semibold">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={10} className="py-10 text-center text-slate-500">Loading attendance register...</td></tr>
                  ) : dailyData?.records?.map((r: any) => (
                    <tr key={r.employee_id} className={r.status === 'Missing' ? 'bg-rose-50/30' : 'hover:bg-slate-50/60'}>
                      {isHr && (
                        <td className="py-2.5 px-3">
                          <input type="checkbox" checked={selectedIds.includes(r.employee_id)} onChange={() => toggleSelect(r.employee_id)} />
                        </td>
                      )}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar initials={r.avatar_initials} color={r.avatar_color} size="sm" />
                          <div>
                            <div className="font-medium text-slate-900">{r.full_name}</div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{r.designation}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3"><CountryBadge code={r.country_code} /></td>
                      <td className="py-2.5 px-3 text-slate-600">{r.department_name}</td>
                      <td className="py-2.5 px-3"><StatusBadge status={r.status} /></td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-700">{r.check_in || '—'}</td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-700">{r.check_out || '—'}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {r.work_hours ? `${r.work_hours}h` : '—'}
                        {r.overtime_hours > 0 && <span className="ml-1 text-[10px] text-blue-700 font-semibold">(+{r.overtime_hours}h)</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                        {r.source || '—'}
                        {Boolean(r.is_regularized) && <span className="ml-1 text-[10px] text-amber-700">(Reg.)</span>}
                      </td>
                      {canManage && (
                        <td className="py-2.5 px-3 text-right">
                          <button onClick={() => openRegularize(r)} className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer">
                            <Edit3 className="w-3 h-3" /> {r.status === 'Missing' ? 'Mark' : 'Edit'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {view === 'monthly' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <select
                value={monthYear.month}
                onChange={e => setMonthYear({ ...monthYear, month: Number(e.target.value) })}
                className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md"
              >
                {Array.from({ length: 12 }).map((_, i) => (
                  <option key={i + 1} value={i + 1}>{new Date(2026, i, 1).toLocaleString('en-US', { month: 'long' })}</option>
                ))}
              </select>
              <select
                value={monthYear.year}
                onChange={e => setMonthYear({ ...monthYear, year: Number(e.target.value) })}
                className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md"
              >
                <option value={2025}>2025</option>
                <option value={2026}>2026</option>
                <option value={2027}>2027</option>
              </select>
              <span className="text-[12px] font-medium text-slate-600 ml-1">
                {formatPeriod(monthYear.year, monthYear.month)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              {Object.entries(MATRIX_DOT).filter(([k]) => k !== 'Weekend').map(([k, v]) => (
                <span key={k} className={`px-1.5 py-0.5 rounded font-semibold ${v.cls}`}>{v.label} = {k}</span>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="sticky left-0 bg-slate-50 z-10 text-left py-2 px-3 min-w-[180px] border-r border-slate-200 font-semibold text-slate-600">Employee</th>
                  {monthlyData?.days?.map((dy: any) => (
                    <th key={dy.day} className={`py-1.5 px-1 text-center min-w-[26px] ${dy.is_weekend ? 'bg-slate-100 text-slate-400' : 'text-slate-600'}`}>
                      <div>{dy.day}</div>
                      <div className="text-[9px] font-normal">{dy.weekday[0]}</div>
                    </th>
                  ))}
                  <th className="py-2 px-2 text-right font-semibold text-emerald-700 border-l border-slate-200">P</th>
                  <th className="py-2 px-2 text-right font-semibold text-rose-700">A</th>
                  <th className="py-2 px-2 text-right font-semibold text-indigo-700">LV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading || !monthlyData ? (
                  <tr><td colSpan={36} className="py-10 text-center text-slate-500">Loading matrix...</td></tr>
                ) : monthlyData.matrix.map((row: any) => (
                  <tr key={row.id} className="hover:bg-slate-50/50">
                    <td className="sticky left-0 bg-white z-10 py-1.5 px-3 border-r border-slate-200">
                      <div className="font-medium text-slate-900 truncate max-w-[160px]">{row.full_name}</div>
                      <div className="text-[10px] text-slate-400 truncate max-w-[160px]">{row.department_name} · {row.country_code}</div>
                    </td>
                    {monthlyData.days.map((dy: any) => {
                      const st = row.cells[dy.day];
                      const meta = st ? MATRIX_DOT[st] : null;
                      return (
                        <td key={dy.day} className={`text-center py-1 px-0.5 ${dy.is_weekend ? 'bg-slate-50' : ''}`} title={`${row.full_name} · ${dy.date}: ${st || 'No Log'}`}>
                          {meta && meta.label ? (
                            <span className={`inline-block w-5 leading-5 rounded text-[9px] font-semibold ${meta.cls}`}>
                              {meta.label}
                            </span>
                          ) : <span className="text-slate-200">·</span>}
                        </td>
                      );
                    })}
                    <td className="py-1.5 px-2 text-right font-semibold tabular-nums text-emerald-800 border-l border-slate-200">{row.totals.present}</td>
                    <td className="py-1.5 px-2 text-right font-semibold tabular-nums text-rose-700">{row.totals.absent}</td>
                    <td className="py-1.5 px-2 text-right font-semibold tabular-nums text-indigo-700">{row.totals.on_leave}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Regularize / Mark Attendance Modal */}
      <Modal
        open={Boolean(editRec)}
        onClose={() => setEditRec(null)}
        title={`Attendance — ${editRec?.full_name || ''}`}
        subtitle={`${editRec?.department_name || ''} · ${formatDate(date)}`}
        size="md"
      >
        <form onSubmit={saveRegularize} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Status</label>
            <select value={markForm.status} onChange={e => setMarkForm({ ...markForm, status: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              <option>Present</option><option>Remote</option><option>Late</option><option>Half Day</option><option>On Leave</option><option>Absent</option>
            </select>
          </div>
          {!['Absent', 'On Leave'].includes(markForm.status) && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Check In</label>
                <input type="time" value={markForm.check_in} onChange={e => setMarkForm({ ...markForm, check_in: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Check Out</label>
                <input type="time" value={markForm.check_out} onChange={e => setMarkForm({ ...markForm, check_out: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
              </div>
            </div>
          )}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Regularization Note</label>
            <input value={markForm.notes} onChange={e => setMarkForm({ ...markForm, notes: e.target.value })} placeholder="Reason for manual adjustment" className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditRec(null)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Save Attendance</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
