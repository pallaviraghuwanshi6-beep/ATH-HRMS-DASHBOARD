import React, { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  CalendarOff,
  Clock,
  AlertCircle,
  Wallet,
  CalendarDays,
  Cake,
  Award,
  ArrowLeftRight,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatPeriod, formatRelativeTime } from '../lib/format';
import { KpiCard } from '../components/KpiCard';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { NavTab } from '../types';

interface OverviewProps {
  selectedCountry: string;
  onTabChange: (tab: NavTab) => void;
  onOpenEmployee: (empId: number) => void;
}

export const OverviewPage: React.FC<OverviewProps> = ({ selectedCountry, onTabChange, onOpenEmployee }) => {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [showFxView, setShowFxView] = useState(false);
  const [fxBase, setFxBase] = useState<'USD' | 'INR' | 'PKR'>('USD');
  const [payrollChartCountry, setPayrollChartCountry] = useState<'IN' | 'PK'>('IN');

  useEffect(() => {
    setLoading(true);
    api(`/api/dashboard/overview?country=${selectedCountry}`)
      .then(res => {
        setData(res);
        if (selectedCountry === 'PK') setPayrollChartCountry('PK');
        if (selectedCountry === 'IN') setPayrollChartCountry('IN');
      })
      .finally(() => setLoading(false));
  }, [selectedCountry]);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 bg-slate-200/70 rounded animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const k = data.kpis;
  const payrollByCountry: any[] = data.payroll_by_country || [];
  const inRun = payrollByCountry.find(p => p.country_code === 'IN');
  const pkRun = payrollByCountry.find(p => p.country_code === 'PK');

  // Explicit FX rates lookup (NEVER silently applied!)
  const fxRates: any[] = data.fx_rates || [];
  const usdToInr = fxRates.find(r => r.base_currency === 'USD' && r.quote_currency === 'INR')?.rate || 84.5;
  const usdToPkr = fxRates.find(r => r.base_currency === 'USD' && r.quote_currency === 'PKR')?.rate || 278.4;
  const fxDate = fxRates.find(r => r.base_currency === 'USD')?.effective_date || data.today;

  const convertAmount = (amount: number, fromCurrency: string, toCurrency: string) => {
    const usd = fromCurrency === 'INR' ? amount / usdToInr : fromCurrency === 'PKR' ? amount / usdToPkr : amount;
    if (toCurrency === 'USD') return usd;
    if (toCurrency === 'INR') return usd * usdToInr;
    return usd * usdToPkr;
  };

  const consolidatedFxTotal = payrollByCountry.reduce((sum, r) => sum + convertAmount(r.total_net, r.currency_code, fxBase), 0);

  const activePayrollSeries = selectedCountry === 'ALL' ? payrollChartCountry : (selectedCountry as 'IN' | 'PK');
  const activeCurrency = activePayrollSeries === 'PK' ? 'PKR' : 'INR';

  const payrollChartData = (data.payroll_trends || []).map((pt: any) => ({
    label: pt.label,
    gross: pt[`${activePayrollSeries}_gross`] || 0,
    net: pt[`${activePayrollSeries}_net`] || 0,
  }));

  const currentMonthPayrollCardValue = selectedCountry === 'IN'
    ? (inRun ? formatMoney(inRun.total_net, 'INR', { showCode: false }) : '—')
    : selectedCountry === 'PK'
    ? (pkRun ? formatMoney(pkRun.total_net, 'PKR', { showCode: false }) : '—')
    : 'Separated';

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">
            HR Operations Overview
          </h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Live snapshot for {formatPeriod(data.period.year, data.period.month)} · Scope:{' '}
            <span className="font-medium text-slate-700">
              {selectedCountry === 'ALL' ? 'All Countries (India INR & Pakistan PKR)' : selectedCountry === 'IN' ? 'India (INR ₹)' : 'Pakistan (PKR ₨)'}
            </span>
          </p>
        </div>

        {/* Optional FX Consolidated View Toggle */}
        {selectedCountry === 'ALL' && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowFxView(v => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium border transition-colors cursor-pointer ${
                showFxView
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {showFxView ? 'Hide FX Reference View' : 'Optional FX Consolidated View'}
            </button>
          </div>
        )}
      </div>

      {/* Explicit Separate-Currency Banner for All Countries */}
      {selectedCountry === 'ALL' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {inRun && (
            <div className="bg-white border border-slate-200 border-l-[3px] border-l-teal-700 rounded-lg p-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <CountryBadge code="IN" showCurrency />
                  <StatusBadge status={inRun.status} />
                </div>
                <div className="mt-2 text-[22px] font-semibold text-slate-900 tabular-nums">
                  {formatMoney(inRun.total_net, 'INR', { showCode: true })}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Net Payroll · Gross {formatMoney(inRun.total_gross, 'INR')} · {inRun.total_employees} employees ({inRun.run_code})
                </div>
              </div>
              <button
                onClick={() => onTabChange('payroll')}
                className="text-[12px] font-medium text-teal-800 hover:text-teal-950 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-3 py-1.5 rounded-md cursor-pointer shrink-0"
              >
                Open Run
              </button>
            </div>
          )}

          {pkRun && (
            <div className="bg-white border border-slate-200 border-l-[3px] border-l-blue-700 rounded-lg p-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <CountryBadge code="PK" showCurrency />
                  <StatusBadge status={pkRun.status} />
                </div>
                <div className="mt-2 text-[22px] font-semibold text-slate-900 tabular-nums">
                  {formatMoney(pkRun.total_net, 'PKR', { showCode: true })}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Net Payroll · Gross {formatMoney(pkRun.total_gross, 'PKR')} · {pkRun.total_employees} employees ({pkRun.run_code})
                </div>
              </div>
              <button
                onClick={() => onTabChange('payroll')}
                className="text-[12px] font-medium text-blue-800 hover:text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-md cursor-pointer shrink-0"
              >
                Open Run
              </button>
            </div>
          )}
        </div>
      )}

      {/* Optional FX Conversion Reference Panel */}
      {selectedCountry === 'ALL' && showFxView && (
        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <div>
                <div className="text-[12px] font-semibold text-amber-950">
                  Indicative FX Consolidated View — Underlying payroll records remain strictly INR & PKR
                </div>
                <div className="text-[11px] text-amber-800 mt-0.5 tabular-nums">
                  Reference rates effective {formatDate(fxDate)}: 1 USD = ₹{usdToInr.toFixed(2)} = ₨{usdToPkr.toFixed(2)} (Cross: 1 INR ≈ ₨{(usdToPkr / usdToInr).toFixed(4)}). Never silently converts salaries.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex bg-white border border-amber-300 rounded-md overflow-hidden text-[11px] font-medium">
                {(['USD', 'INR', 'PKR'] as const).map(cur => (
                  <button
                    key={cur}
                    onClick={() => setFxBase(cur)}
                    className={`px-2.5 py-1 cursor-pointer ${fxBase === cur ? 'bg-amber-700 text-white' : 'text-amber-900 hover:bg-amber-100'}`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-amber-700 font-semibold">Combined Est. Net</div>
                <div className="text-[18px] font-bold text-amber-950 tabular-nums">
                  {formatMoney(consolidatedFxTotal, fxBase, { showCode: true })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* All 10 Dynamic KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <KpiCard label="Total Employees" value={k.total_employees} sublabel="Across active & exited records" icon={<Users className="w-4 h-4" />} onClick={() => onTabChange('employees')} />
        <KpiCard label="Active Employees" value={k.active_employees} sublabel="On active payroll or probation" icon={<CheckCircle2 className="w-4 h-4" />} accent="success" onClick={() => onTabChange('employees')} />
        <KpiCard label="Present Today" value={k.present_today} sublabel={`Logged for ${formatDate(data.today)}`} icon={<UserCheck className="w-4 h-4" />} accent="success" onClick={() => onTabChange('attendance')} />
        <KpiCard label="Absent Today" value={k.absent_today} sublabel="Unplanned absence logged" icon={<UserX className="w-4 h-4" />} accent={k.absent_today > 0 ? 'danger' : 'default'} onClick={() => onTabChange('attendance')} />
        <KpiCard label="Employees on Leave" value={k.on_leave_today} sublabel="Approved leave today" icon={<CalendarOff className="w-4 h-4" />} accent="info" onClick={() => onTabChange('leaves')} />
        <KpiCard label="Pending Leave Apps" value={k.pending_leave_applications} sublabel="Awaiting review decision" icon={<Clock className="w-4 h-4" />} accent={k.pending_leave_applications > 0 ? 'warning' : 'default'} onClick={() => onTabChange('leaves')} />
        <KpiCard
          label="Current Month Payroll"
          value={currentMonthPayrollCardValue}
          sublabel={selectedCountry === 'ALL' ? 'INR & PKR shown separately above' : `${activeCurrency} net payable`}
          icon={<Wallet className="w-4 h-4" />}
          accent="info"
          onClick={() => onTabChange('payroll')}
        />
        <KpiCard label="Pending Payroll Runs" value={k.pending_payroll_approvals} sublabel="Calculated / awaiting approval" icon={<AlertCircle className="w-4 h-4" />} accent={k.pending_payroll_approvals > 0 ? 'warning' : 'default'} onClick={() => onTabChange('payroll')} />
        <KpiCard label="Upcoming Holidays" value={k.upcoming_holidays_count} sublabel={data.upcoming_holidays?.[0] ? `Next: ${data.upcoming_holidays[0].name}` : 'None scheduled'} icon={<CalendarDays className="w-4 h-4" />} onClick={() => onTabChange('holidays')} />
        <KpiCard label="Missing Attendance" value={k.missing_attendance_today} sublabel="No check-in logged today" icon={<AlertCircle className="w-4 h-4" />} accent={k.missing_attendance_today > 0 ? 'danger' : 'success'} onClick={() => onTabChange('attendance')} />
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Monthly Attendance Trends */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">Monthly Attendance Trends</h2>
              <p className="text-[11px] text-slate-500">Total employee-days logged over the last 5 months</p>
            </div>
          </div>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.attendance_trends} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #E2E8F0' }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="present" name="Present / Remote" stroke="#0F766E" fill="#0F766E" fillOpacity={0.12} strokeWidth={2} />
                <Area type="monotone" dataKey="on_leave" name="On Leave" stroke="#6366F1" fill="#6366F1" fillOpacity={0.08} strokeWidth={1.8} />
                <Area type="monotone" dataKey="absent" name="Absent" stroke="#DC2626" fill="#DC2626" fillOpacity={0.08} strokeWidth={1.8} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Today Present vs Absent Distribution */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h2 className="text-[14px] font-semibold text-slate-900">Today's Workforce Status</h2>
          <p className="text-[11px] text-slate-500">Real-time attendance distribution ({formatDate(data.today)})</p>
          <div className="h-[195px] mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.today_distribution} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2}>
                  {data.today_distribution.map((entry: any, idx: number) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #E2E8F0' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-1 text-[11px]">
            {data.today_distribution.map((d: any) => (
              <div key={d.name} className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 truncate">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                  <span className="truncate">{d.name}</span>
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">{d.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Monthly Payroll Expenditure (strictly single-currency toggle!) */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">
                Monthly Payroll Expenditure — {activePayrollSeries === 'IN' ? 'India (INR ₹)' : 'Pakistan (PKR ₨)'}
              </h2>
              <p className="text-[11px] text-slate-500">Strictly single-currency series; currencies are never summed on one axis</p>
            </div>
            {selectedCountry === 'ALL' && (
              <div className="inline-flex bg-slate-100 border border-slate-200 rounded-md p-0.5 text-[11px] font-medium shrink-0">
                <button
                  onClick={() => setPayrollChartCountry('IN')}
                  className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${payrollChartCountry === 'IN' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'}`}
                >
                  India · INR ₹
                </button>
                <button
                  onClick={() => setPayrollChartCountry('PK')}
                  className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${payrollChartCountry === 'PK' ? 'bg-white text-blue-800 shadow-xs' : 'text-slate-600'}`}
                >
                  Pakistan · PKR ₨
                </button>
              </div>
            )}
          </div>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={payrollChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatMoney(v, activeCurrency, { compact: true })}
                />
                <Tooltip
                  formatter={(val: any) => formatMoney(Number(val), activeCurrency, { showCode: true })}
                  contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #E2E8F0' }}
                />
                <Legend iconType="square" wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="gross" name={`Gross (${activeCurrency})`} fill={activePayrollSeries === 'IN' ? '#0F766E' : '#1E3A8A'} radius={[3, 3, 0, 0]} />
                <Bar dataKey="net" name={`Net Payable (${activeCurrency})`} fill={activePayrollSeries === 'IN' ? '#5EEAD4' : '#60A5FA'} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Department Distribution */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h2 className="text-[14px] font-semibold text-slate-900">Department Headcount</h2>
          <p className="text-[11px] text-slate-500">Active workforce by department</p>
          <div className="h-[240px] mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.department_distribution} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={108} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #E2E8F0' }} />
                {selectedCountry === 'ALL' ? (
                  <>
                    <Bar dataKey="india_count" name="India" stackId="a" fill="#0F766E" />
                    <Bar dataKey="pakistan_count" name="Pakistan" stackId="a" fill="#1D4ED8" radius={[0, 3, 3, 0]} />
                  </>
                ) : (
                  <Bar dataKey="count" name="Employees" fill="#334155" radius={[0, 3, 3, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Operational Row: Leave Utilisation, Upcoming Holidays, Celebrations, Pending Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Pending Leave Approvals Queue */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-semibold text-slate-900">Pending Leave Queue</h2>
            <button onClick={() => onTabChange('leaves')} className="text-[11px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer">
              Review all
            </button>
          </div>
          {data.pending_leaves_preview.length === 0 ? (
            <div className="text-[12px] text-slate-500 py-8 text-center">No pending leave applications.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.pending_leaves_preview.map((lr: any) => (
                <div key={lr.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Avatar initials={lr.avatar_initials} color={lr.avatar_color} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-slate-900 truncate">{lr.full_name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {lr.policy_code} · {lr.total_days}d · {formatDate(lr.start_date)}
                      </div>
                    </div>
                  </div>
                  <CountryBadge code={lr.country_code} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Birthdays & Anniversaries */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h2 className="text-[14px] font-semibold text-slate-900 mb-3">Upcoming Milestones</h2>
          {data.celebrations.length === 0 ? (
            <div className="text-[12px] text-slate-500 py-8 text-center">No milestones in the next 35 days.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.celebrations.slice(0, 5).map((c: any, idx: number) => (
                <button
                  key={`${c.employee_id}-${c.type}-${idx}`}
                  onClick={() => onOpenEmployee(c.employee_id)}
                  className="w-full py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 rounded px-1 -mx-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar initials={c.avatar_initials} color={c.avatar_color} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-slate-900 truncate">{c.full_name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        {c.type === 'birthday' ? (
                          <><Cake className="w-3 h-3 text-rose-500" /> Birthday</>
                        ) : (
                          <><Award className="w-3 h-3 text-amber-600" /> {c.years} yr Anniversary</>
                        )}
                        <span>· {formatDate(c.date)}</span>
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0 tabular-nums">
                    {c.days_away === 0 ? 'Today' : `In ${c.days_away}d`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Holidays & Recent Audit */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-semibold text-slate-900">Upcoming Holidays</h2>
            <button onClick={() => onTabChange('holidays')} className="text-[11px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer">
              Calendar
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.upcoming_holidays.slice(0, 5).map((h: any) => (
              <div key={h.id} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-slate-900 truncate">{h.name}</div>
                  <div className="text-[11px] text-slate-500">{formatDate(h.holiday_date)} · {h.holiday_type}</div>
                </div>
                <CountryBadge code={h.country_code} />
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Recent Activity</div>
            <div className="space-y-1.5">
              {data.recent_activity.slice(0, 3).map((act: any) => (
                <div key={act.id} className="text-[11px] text-slate-600 flex items-center justify-between gap-2">
                  <span className="truncate">
                    <span className="font-medium text-slate-800">{act.actor_name}</span> · {act.action.replace(/_/g, ' ').toLowerCase()}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">{formatRelativeTime(act.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
