import React, { useEffect, useState } from 'react';
import { Calculator, Download, CheckCircle2, Send, Banknote, RotateCcw, FileText, SlidersHorizontal, ArrowLeft } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData, PayrollLineItem, PayrollRun } from '../types';
import { formatDate, formatMoney, formatPeriod } from '../lib/format';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { PayslipDocument } from '../components/PayslipDocument';

interface PayrollPageProps {
  user: AuthUser;
  bootstrap: BootstrapData;
  selectedCountry: string;
}

export const PayrollPage: React.FC<PayrollPageProps> = ({ user, bootstrap, selectedCountry }) => {
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [runDetail, setRunDetail] = useState<{ run: any; items: PayrollLineItem[] } | null>(null);
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [newRunForm, setNewRunForm] = useState({
    country_code: selectedCountry !== 'ALL' ? selectedCountry : (user.country_scope !== 'ALL' ? user.country_scope : 'IN'),
    period_year: bootstrap.organization.current_period_year,
    period_month: bootstrap.organization.current_period_month,
  });
  const [readiness, setReadiness] = useState<any | null>(null);
  const [adjItem, setAdjItem] = useState<PayrollLineItem | null>(null);
  const [adjForm, setAdjForm] = useState({ bonus_amount: 0, manual_deduction: 0, absent_lop_days: 0, overtime_hours: 0, override_note: '' });
  const [statusItem, setStatusItem] = useState<PayrollLineItem | null>(null);
  const [statusForm, setStatusForm] = useState({ payment_status: 'Pending', payment_remark: '' });
  const [previewPayslip, setPreviewPayslip] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const canRun = ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN'].includes(user.role);

  const loadRuns = async () => {
    const res = await api<{ runs: PayrollRun[] }>(`/api/payroll/runs?country=${selectedCountry}`);
    setRuns(res.runs);
  };

  const loadRunDetail = async (id: number) => {
    const res = await api(`/api/payroll/runs/${id}`);
    setRunDetail(res);
  };

  useEffect(() => {
    loadRuns();
    setActiveRunId(null);
    setRunDetail(null);
  }, [selectedCountry]);

  useEffect(() => {
    if (activeRunId) loadRunDetail(activeRunId);
  }, [activeRunId]);

  useEffect(() => {
    if (!runModalOpen) return;
    api(`/api/payroll/readiness?country=${newRunForm.country_code}&year=${newRunForm.period_year}&month=${newRunForm.period_month}`)
      .then(setReadiness)
      .catch(() => setReadiness(null));
  }, [runModalOpen, newRunForm]);

  const executeCalculate = async () => {
    setBusy(true);
    try {
      const res = await api<{ run: PayrollRun }>('/api/payroll/runs/calculate', {
        method: 'POST',
        body: JSON.stringify(newRunForm),
      });
      setRunModalOpen(false);
      await loadRuns();
      setActiveRunId(res.run.id);
    } finally {
      setBusy(false);
    }
  };

  const transition = async (action: string) => {
    if (!runDetail) return;
    setBusy(true);
    try {
      await api(`/api/payroll/runs/${runDetail.run.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await loadRuns();
      await loadRunDetail(runDetail.run.id);
    } finally {
      setBusy(false);
    }
  };

  const openAdjust = (item: PayrollLineItem) => {
    setAdjItem(item);
    setAdjForm({
      bonus_amount: item.bonus_amount,
      manual_deduction: item.manual_deduction,
      absent_lop_days: item.absent_lop_days,
      overtime_hours: item.overtime_hours,
      override_note: item.override_note || '',
    });
  };

  const saveAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjItem || !runDetail) return;
    await api(`/api/payroll/items/${adjItem.id}`, { method: 'PATCH', body: JSON.stringify(adjForm) });
    setAdjItem(null);
    loadRunDetail(runDetail.run.id);
    loadRuns();
  };

  const saveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusItem || !runDetail) return;
    await api(`/api/payroll/items/${statusItem.id}/payment-status`, {
      method: 'PATCH',
      body: JSON.stringify(statusForm),
    });
    setStatusItem(null);
    loadRunDetail(runDetail.run.id);
  };

  const openPayslip = async (itemId: number) => {
    const res = await api(`/api/payslips/${itemId}`);
    setPreviewPayslip(res.payslip);
  };

  // Run Detail View
  if (activeRunId && runDetail) {
    const { run, items } = runDetail;
    const isLocked = run.status === 'Approved' || run.status === 'Disbursed';
    return (
      <div className="space-y-4">
        <button onClick={() => setActiveRunId(null)} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Payroll Runs
        </button>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">
                  {formatPeriod(run.period_year, run.period_month)} Payroll
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">{run.run_code}</span>
                <CountryBadge code={run.country_code} showCurrency size="md" />
                <StatusBadge status={run.status} />
              </div>
              <p className="text-[12px] text-slate-500 mt-1">
                {run.legal_entity_name} · Strictly isolated {run.currency_code} payroll calculation
                {run.approved_by ? ` · Approved by ${run.approved_by}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/payroll/runs/${run.id}/export`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-white border border-slate-200 hover:border-slate-300 rounded-md text-slate-700"
              >
                <Download className="w-3.5 h-3.5" /> Bank Export ({run.currency_code})
              </a>
              {canRun && ['Draft', 'Calculated'].includes(run.status) && (
                <button disabled={busy} onClick={() => transition('submit')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-md cursor-pointer">
                  <Send className="w-3.5 h-3.5" /> Submit for Approval
                </button>
              )}
              {canRun && run.status === 'Pending Approval' && (
                <>
                  <button disabled={busy} onClick={() => transition('reopen')} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-white border border-slate-300 text-slate-700 rounded-md cursor-pointer">
                    <RotateCcw className="w-3.5 h-3.5" /> Return
                  </button>
                  <button disabled={busy} onClick={() => transition('approve')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-md cursor-pointer">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve Payroll
                  </button>
                </>
              )}
              {canRun && run.status === 'Approved' && (
                <button disabled={busy} onClick={() => transition('disburse')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-[#0F172A] hover:bg-slate-800 text-white rounded-md cursor-pointer">
                  <Banknote className="w-3.5 h-3.5" /> Mark Disbursed & Release Payslips
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-5 pt-4 border-t border-slate-100">
            <SummaryStat label="Employees" value={String(run.total_employees)} />
            <SummaryStat label={`Gross Earnings (${run.currency_code})`} value={formatMoney(run.total_gross, run.currency_code)} />
            <SummaryStat label={`Total Deductions (${run.currency_code})`} value={formatMoney(run.total_deductions, run.currency_code)} cls="text-rose-700" />
            <SummaryStat label={`Net Payable (${run.currency_code})`} value={formatMoney(run.total_net, run.currency_code, { showCode: true })} cls="text-slate-900 font-bold" />
            <SummaryStat label="Employer Contributions" value={formatMoney(run.total_employer_contrib, run.currency_code)} cls="text-slate-600" />
          </div>
        </div>

        {/* Payroll Items Table */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="text-left py-2.5 px-3 font-semibold">Employee</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Paid / Work</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Gross</th>
                  <th className="text-right py-2.5 px-3 font-semibold">LOP</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Deductions</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Net Pay ({run.currency_code})</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Status</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map(it => (
                  <tr key={it.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar initials={it.avatar_initials || 'NX'} color={it.avatar_color} size="sm" />
                        <div>
                          <div className="font-medium text-slate-900">{it.full_name}</div>
                          <div className="text-[11px] text-slate-500">{it.department_name} · {it.employment_type}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">{it.paid_days} / {it.working_days}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatMoney(it.gross_earnings, it.currency_code)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">
                      {it.lop_deduction > 0 ? formatMoney(it.lop_deduction, it.currency_code) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-rose-700">{formatMoney(it.total_deductions, it.currency_code)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">{formatMoney(it.net_pay, it.currency_code)}</td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        disabled={!canRun}
                        onClick={() => {
                          setStatusItem(it);
                          setStatusForm({ payment_status: it.payment_status, payment_remark: (it as any).payment_remark || '' });
                        }}
                        className={canRun ? 'cursor-pointer' : ''}
                        title={canRun ? 'Click to update payment status' : undefined}
                      >
                        <StatusBadge status={it.payment_status} />
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {canRun && !isLocked && (
                          <button onClick={() => openAdjust(it)} className="text-slate-600 hover:text-slate-900 font-medium inline-flex items-center gap-1 cursor-pointer">
                            <SlidersHorizontal className="w-3 h-3" /> Adjust
                          </button>
                        )}
                        <button onClick={() => openPayslip(it.id)} className="text-blue-600 hover:text-blue-800 font-medium inline-flex items-center gap-1 cursor-pointer">
                          <FileText className="w-3 h-3" /> Payslip
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Adjust Item Modal */}
        <Modal
          open={Boolean(adjItem)}
          onClose={() => setAdjItem(null)}
          title={`Adjust Salary — ${adjItem?.full_name || ''}`}
          subtitle={`${run.run_code} · Currency locked to ${run.currency_code}`}
          size="md"
        >
          <form onSubmit={saveAdjust} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Bonus / Variable ({run.currency_code})</label>
                <input type="number" min="0" value={adjForm.bonus_amount} onChange={e => setAdjForm({ ...adjForm, bonus_amount: Number(e.target.value) })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Other Deduction ({run.currency_code})</label>
                <input type="number" min="0" value={adjForm.manual_deduction} onChange={e => setAdjForm({ ...adjForm, manual_deduction: Number(e.target.value) })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">LOP / Unpaid Days</label>
                <input type="number" step="0.5" min="0" value={adjForm.absent_lop_days} onChange={e => setAdjForm({ ...adjForm, absent_lop_days: Number(e.target.value) })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Overtime Hours</label>
                <input type="number" step="0.5" min="0" value={adjForm.overtime_hours} onChange={e => setAdjForm({ ...adjForm, overtime_hours: Number(e.target.value) })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Adjustment Audit Note</label>
              <input value={adjForm.override_note} onChange={e => setAdjForm({ ...adjForm, override_note: e.target.value })} placeholder="Reason for bonus/deduction override" className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdjItem(null)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
              <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Recalculate Item</button>
            </div>
          </form>
        </Modal>

        <Modal
          open={Boolean(statusItem)}
          onClose={() => setStatusItem(null)}
          title={`Update Payment Status — ${statusItem?.full_name || ''}`}
          subtitle="Reflected directly in the Remark section of the employee's official salary slip."
          size="md"
        >
          <form onSubmit={saveStatus} className="space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Payment Status</label>
              <select value={statusForm.payment_status} onChange={e => setStatusForm({ ...statusForm, payment_status: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
                <option value="Paid">Paid</option>
                <option value="Pending">Pending</option>
                <option value="On Hold">On Hold</option>
                <option value="Failed">Failed</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Remark / Bank Reference (optional)</label>
              <input value={statusForm.payment_remark} onChange={e => setStatusForm({ ...statusForm, payment_remark: e.target.value })} placeholder="e.g. NEFT/IBFT Ref or Hold reason" className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setStatusItem(null)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
              <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Save Status</button>
            </div>
          </form>
        </Modal>

        <Modal
          open={Boolean(previewPayslip)}
          onClose={() => setPreviewPayslip(null)}
          title="Payslip Preview"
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
  }

  // Payroll Runs List View
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Payroll Processing</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            India (INR ₹) and Pakistan (PKR ₨) runs are strictly segregated with independent statutory deductions and bank exports.
          </p>
        </div>
        {canRun && (
          <button
            onClick={() => setRunModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-[12px] font-medium rounded-md cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5" /> Run / Recalculate Payroll
          </button>
        )}
      </div>

      {/* Runs Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="text-left py-2.5 px-3 font-semibold">Run Code</th>
                <th className="text-left py-2.5 px-3 font-semibold">Period</th>
                <th className="text-left py-2.5 px-3 font-semibold">Country & Currency</th>
                <th className="text-right py-2.5 px-3 font-semibold">Employees</th>
                <th className="text-right py-2.5 px-3 font-semibold">Gross Total</th>
                <th className="text-right py-2.5 px-3 font-semibold">Deductions</th>
                <th className="text-right py-2.5 px-3 font-semibold">Net Payable</th>
                <th className="text-left py-2.5 px-3 font-semibold">Status</th>
                <th className="text-left py-2.5 px-3 font-semibold">Disbursed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.map(r => (
                <tr key={r.id} onClick={() => setActiveRunId(r.id)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="py-3 px-3 font-mono font-medium text-blue-700">{r.run_code}</td>
                  <td className="py-3 px-3 font-medium text-slate-900">{formatPeriod(r.period_year, r.period_month)}</td>
                  <td className="py-3 px-3"><CountryBadge code={r.country_code} showCurrency /></td>
                  <td className="py-3 px-3 text-right tabular-nums">{r.total_employees}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatMoney(r.total_gross, r.currency_code)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-rose-700">{formatMoney(r.total_deductions, r.currency_code)}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-semibold text-slate-900">
                    {formatMoney(r.total_net, r.currency_code, { showCode: true })}
                  </td>
                  <td className="py-3 px-3"><StatusBadge status={r.status} /></td>
                  <td className="py-3 px-3 text-slate-500 tabular-nums">{r.disbursed_at ? formatDate(r.disbursed_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Calculate Payroll Run Modal */}
      <Modal
        open={runModalOpen}
        onClose={() => setRunModalOpen(false)}
        title="Calculate Country-Specific Payroll Run"
        subtitle="Select a single country entity and pay period. Attendance, LOP, and statutory slabs are computed automatically."
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Country Entity (Single Currency)</label>
              <select
                value={newRunForm.country_code}
                disabled={user.country_scope !== 'ALL'}
                onChange={e => setNewRunForm({ ...newRunForm, country_code: e.target.value })}
                className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md"
              >
                {bootstrap.countries.map(c => (
                  <option key={c.code} value={c.code}>{c.name} — {c.currency_code} ({c.currency_symbol})</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Month</label>
                <select value={newRunForm.period_month} onChange={e => setNewRunForm({ ...newRunForm, period_month: Number(e.target.value) })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <option key={i + 1} value={i + 1}>{new Date(2026, i, 1).toLocaleString('en-US', { month: 'long' })}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Year</label>
                <select value={newRunForm.period_year} onChange={e => setNewRunForm({ ...newRunForm, period_year: Number(e.target.value) })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
                  <option value={2026}>2026</option><option value={2027}>2027</option>
                </select>
              </div>
            </div>
          </div>

          {readiness && (
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 text-[12px] space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Pre-Run Readiness Checklist</div>
              <div className="flex justify-between"><span>Eligible Active Employees</span><strong className="tabular-nums">{readiness.active_employees}</strong></div>
              <div className="flex justify-between"><span>Working Days (Excl. Holidays)</span><strong className="tabular-nums">{readiness.working_days}</strong></div>
              <div className="flex justify-between"><span>Attendance Logs Recorded</span><strong className="tabular-nums">{readiness.attendance_entries}</strong></div>
              <div className="flex justify-between"><span>Pending Leave Applications</span><strong className={`tabular-nums ${readiness.pending_leaves > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{readiness.pending_leaves}</strong></div>
              <div className="flex justify-between"><span>Missing Bank Accounts</span><strong className="tabular-nums">{readiness.missing_bank_details}</strong></div>
              {readiness.existing_run && (
                <div className="pt-2 mt-2 border-t border-slate-200 text-[11px] text-blue-700">
                  Existing run <strong>{readiness.existing_run.run_code}</strong> ({readiness.existing_run.status}) will be recalculated if not disbursed.
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRunModalOpen(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button
              disabled={busy || readiness?.existing_run?.status === 'Disbursed'}
              onClick={executeCalculate}
              className="px-4 py-1.5 text-[12px] bg-[#0F172A] hover:bg-slate-800 disabled:opacity-50 text-white rounded-md cursor-pointer"
            >
              {busy ? 'Calculating...' : 'Calculate Payroll'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

const SummaryStat: React.FC<{ label: string; value: string; cls?: string }> = ({ label, value, cls = 'text-slate-900' }) => (
  <div className="bg-slate-50 border border-slate-200/80 rounded-md p-3">
    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-medium">{label}</div>
    <div className={`text-[16px] font-semibold tabular-nums mt-0.5 ${cls}`}>{value}</div>
  </div>
);
