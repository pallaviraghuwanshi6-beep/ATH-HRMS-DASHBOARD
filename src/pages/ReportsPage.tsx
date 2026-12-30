import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { api } from '../lib/api';
import { formatMoney, formatPeriod } from '../lib/format';
import { CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';

export const ReportsPage: React.FC<{ selectedCountry: string }> = ({ selectedCountry }) => {
  const [data, setData] = useState<any | null>(null);
  const [year, setYear] = useState(new Date().getFullYear());
  const [tab, setTab] = useState<'statutory' | 'headcount' | 'attendance' | 'leave'>('statutory');

  useEffect(() => {
    api(`/api/reports/summary?country=${selectedCountry}&year=${year}`).then(setData);
  }, [selectedCountry, year]);

  if (!data) return <div className="py-12 text-center text-[13px] text-slate-500">Generating analytics...</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Reports & Analytics</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Country-segregated statutory payroll reports (EPF/ESI/PT/TDS for India · EOBI/PF/FBR for Pakistan) and workforce intelligence.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select value={year} onChange={e => setYear(Number(e.target.value))} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
            <option value={2026}>FY / Year 2026</option>
            <option value={2027}>FY / Year 2027</option>
          </select>
          <a href={`/api/employees/export?country=${selectedCountry}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-white border border-slate-200 hover:border-slate-300 rounded-md text-slate-700">
            <Download className="w-3.5 h-3.5" /> Export Roster CSV
          </a>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex border-b border-slate-200 px-3 overflow-x-auto">
          {([
            ['statutory', 'Payroll & Statutory Deductions'],
            ['headcount', 'Headcount Analysis'],
            ['attendance', 'Attendance Compliance'],
            ['leave', 'Leave Utilisation'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`px-4 py-3 text-[12px] font-medium border-b-2 whitespace-nowrap cursor-pointer ${
                tab === id ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-5">
          {tab === 'statutory' && (
            <div className="space-y-6">
              {data.statutory_by_country.map((c: any) => (
                <div key={c.country_code} className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CountryBadge code={c.country_code} showCurrency size="md" />
                      <span className="text-[13px] font-semibold text-slate-900">{c.country_name} YTD Payroll & Statutory Summary ({year})</span>
                    </div>
                    <div className="text-[11px] text-slate-500">All figures exclusively in <strong>{c.currency_code}</strong></div>
                  </div>
                  <div className="p-4 space-y-4">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <MiniStat label="YTD Gross" val={formatMoney(c.total_gross_ytd, c.currency_code)} />
                      <MiniStat label="YTD Deductions" val={formatMoney(c.total_deductions_ytd, c.currency_code)} cls="text-rose-700" />
                      <MiniStat label="YTD Net Payable" val={formatMoney(c.total_net_ytd, c.currency_code, { showCode: true })} />
                      <MiniStat label="YTD Employer Contrib." val={formatMoney(c.total_employer_contrib_ytd, c.currency_code)} />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Employee Deductions Breakdown</div>
                        <table className="w-full text-[12px] border border-slate-200 rounded">
                          <tbody className="divide-y divide-slate-100">
                            {c.employee_deduction_breakdown.map((d: any) => (
                              <tr key={d.code}>
                                <td className="py-2 px-3 text-slate-700">{d.label}</td>
                                <td className="py-2 px-3 text-right tabular-nums font-medium">{formatMoney(d.amount, c.currency_code)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Employer Statutory Liability</div>
                        <table className="w-full text-[12px] border border-slate-200 rounded">
                          <tbody className="divide-y divide-slate-100">
                            {c.employer_contribution_breakdown.map((e: any) => (
                              <tr key={e.code}>
                                <td className="py-2 px-3 text-slate-700">{e.label}</td>
                                <td className="py-2 px-3 text-right tabular-nums font-medium">{formatMoney(e.amount, c.currency_code)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Monthly Runs Register ({c.currency_code})</div>
                      <div className="overflow-x-auto border border-slate-200 rounded">
                        <table className="w-full text-[12px]">
                          <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="text-left py-2 px-3">Run</th>
                              <th className="text-left py-2 px-3">Period</th>
                              <th className="text-right py-2 px-3">Headcount</th>
                              <th className="text-right py-2 px-3">Gross</th>
                              <th className="text-right py-2 px-3">Net</th>
                              <th className="text-left py-2 px-3">Status</th>
                              <th className="text-right py-2 px-3">Export</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {c.runs.map((r: any) => (
                              <tr key={r.id}>
                                <td className="py-2 px-3 font-mono text-[11px]">{r.run_code}</td>
                                <td className="py-2 px-3">{formatPeriod(r.period_year, r.period_month, false)}</td>
                                <td className="py-2 px-3 text-right tabular-nums">{r.total_employees}</td>
                                <td className="py-2 px-3 text-right tabular-nums">{formatMoney(r.total_gross, c.currency_code)}</td>
                                <td className="py-2 px-3 text-right tabular-nums font-semibold">{formatMoney(r.total_net, c.currency_code)}</td>
                                <td className="py-2 px-3"><StatusBadge status={r.status} /></td>
                                <td className="py-2 px-3 text-right">
                                  <a href={`/api/payroll/runs/${r.id}/export`} className="text-blue-600 hover:underline text-[11px]">CSV</a>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'headcount' && (
            <div className="space-y-5">
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.headcount_by_department}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="india" name="India" fill="#0F766E" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="pakistan" name="Pakistan" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="exited" name="Exited / Inactive" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {tab === 'attendance' && (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="text-left py-2.5 px-3">Department</th>
                    <th className="text-right py-2.5 px-3">On Time / Remote</th>
                    <th className="text-right py-2.5 px-3">Late</th>
                    <th className="text-right py-2.5 px-3">On Leave</th>
                    <th className="text-right py-2.5 px-3">Absent</th>
                    <th className="text-right py-2.5 px-3">Avg Hours / Day</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.attendance_by_department.map((r: any) => (
                    <tr key={r.department}>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{r.department}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 font-medium">{r.on_time}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">{r.late}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-indigo-700">{r.on_leave}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-rose-700">{r.absent}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium">{r.avg_hours}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'leave' && (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="text-left py-2.5 px-3">Country</th>
                    <th className="text-left py-2.5 px-3">Policy</th>
                    <th className="text-right py-2.5 px-3">Total Allocated</th>
                    <th className="text-right py-2.5 px-3">Used Days</th>
                    <th className="text-right py-2.5 px-3">Pending</th>
                    <th className="text-right py-2.5 px-3">Utilisation %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.leave_summary.map((r: any, i: number) => {
                    const pct = r.total_allocated > 0 ? Math.round((r.total_used / r.total_allocated) * 100) : 0;
                    return (
                      <tr key={i}>
                        <td className="py-2.5 px-3"><CountryBadge code={r.country_code} /></td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{r.name} <span className="text-slate-400 text-[11px]">({r.code})</span></td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{r.total_allocated}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-medium">{r.total_used}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">{r.total_pending}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{pct}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const MiniStat: React.FC<{ label: string; val: string; cls?: string }> = ({ label, val, cls = 'text-slate-900' }) => (
  <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-medium">{label}</div>
    <div className={`text-[16px] font-semibold tabular-nums mt-0.5 ${cls}`}>{val}</div>
  </div>
);
