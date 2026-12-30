import React, { useEffect, useState } from 'react';
import { ArrowLeft, Mail, Phone, MapPin, Building2, FileText, Plus, CheckCircle2, Edit3 } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData, Employee } from '../types';
import { formatDate, formatMoney, formatPeriod } from '../lib/format';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { PayslipDocument } from '../components/PayslipDocument';

interface EmployeeProfilePageProps {
  employeeId: number;
  user: AuthUser;
  bootstrap: BootstrapData;
  onBack: () => void;
}

export const EmployeeProfilePage: React.FC<EmployeeProfilePageProps> = ({
  employeeId,
  user,
  bootstrap,
  onBack,
}) => {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'compensation' | 'attendance' | 'leaves' | 'payslips' | 'documents'>('overview');
  const [docModal, setDocModal] = useState(false);
  const [docForm, setDocForm] = useState({ doc_type: 'Identity Document', doc_name: '', notes: '' });
  const [editModal, setEditModal] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [revModal, setRevModal] = useState(false);
  const [revForm, setRevForm] = useState({ monthly_gross_ctc: '', salary_structure_id: '', effective_from: new Date().toISOString().slice(0, 10), revision_reason: '' });
  const [previewPayslip, setPreviewPayslip] = useState<any | null>(null);

  const canEdit = ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN'].includes(user.role);

  const load = () => {
    setLoading(true);
    api(`/api/employees/${employeeId}`)
      .then(res => {
        setData(res);
        setEditForm(res.employee);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [employeeId]);

  if (loading || !data) {
    return <div className="py-12 text-center text-[13px] text-slate-500">Loading employee profile...</div>;
  }

  const emp: Employee = data.employee;

  const openPayslip = async (itemId: number) => {
    const res = await api(`/api/payslips/${itemId}`);
    setPreviewPayslip(res.payslip);
  };

  const addDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    await api(`/api/employees/${employeeId}/documents`, { method: 'POST', body: JSON.stringify(docForm) });
    setDocModal(false);
    setDocForm({ doc_type: 'Identity Document', doc_name: '', notes: '' });
    load();
  };

  const verifyDoc = async (docId: number) => {
    await api(`/api/employees/${employeeId}/documents/${docId}`, { method: 'PATCH', body: JSON.stringify({ status: 'Verified' }) });
    load();
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api(`/api/employees/${employeeId}`, { method: 'PUT', body: JSON.stringify(editForm) });
    setEditModal(false);
    load();
  };

  const saveRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    await api(`/api/employees/${employeeId}/salary-revisions`, {
      method: 'POST',
      body: JSON.stringify({
        monthly_gross_ctc: Number(revForm.monthly_gross_ctc),
        salary_structure_id: revForm.salary_structure_id ? Number(revForm.salary_structure_id) : undefined,
        effective_from: revForm.effective_from,
        revision_reason: revForm.revision_reason || 'Compensation revision',
      }),
    });
    setRevModal(false);
    load();
  };

  const empCountryStructs = bootstrap.salary_structures.filter(s => s.country_code === emp.country_code);
  const selectedRevStruct = empCountryStructs.find(s => String(s.id) === String(revForm.salary_structure_id)) || empCountryStructs.find(s => s.id === emp.salary_structure_id) || empCountryStructs[0];

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Employee Directory
      </button>

      {/* Profile Header Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-4">
          <Avatar initials={emp.avatar_initials} color={emp.avatar_color} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">{emp.full_name}</h1>
              <StatusBadge status={emp.employment_status} />
              <CountryBadge code={emp.country_code} showCurrency />
            </div>
            <div className="text-[13px] text-slate-600 mt-0.5">
              {emp.designation} · {emp.department_name} · {emp.employment_type} ({emp.work_mode})
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> {emp.email}</span>
              <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {emp.phone}</span>
              <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {emp.work_location}</span>
              <span className="inline-flex items-center gap-1"><Building2 className="w-3.5 h-3.5" /> {emp.legal_entity_name}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right pr-3 border-r border-slate-200">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Monthly Gross ({emp.currency_code})</div>
            <div className="text-[20px] font-bold text-slate-900 tabular-nums">{formatMoney(emp.monthly_gross_ctc, emp.currency_code)}</div>
          </div>
          {canEdit && (
            <button onClick={() => setEditModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium bg-white border border-slate-200 hover:border-slate-300 rounded-md text-slate-700 cursor-pointer">
              <Edit3 className="w-3.5 h-3.5" /> Edit Profile
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex overflow-x-auto border-b border-slate-200 px-2">
          {([
            ['overview', 'Profile Details'],
            ['compensation', 'Compensation & Bank'],
            ['attendance', 'Attendance History'],
            ['leaves', 'Leave Balances & History'],
            ['payslips', 'Payslips'],
            ['documents', 'Official Documents'],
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
          {tab === 'overview' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Section title="Employment Lifecycle">
                <KV k="Date of Joining" v={formatDate(emp.date_of_joining)} />
                <KV k="Employment Type" v={emp.employment_type} />
                <KV k="Probation Period" v={`${emp.probation_months} months`} />
                <KV k="Confirmation Date" v={formatDate(emp.confirmation_date)} />
                <KV k="Notice Period" v={`${emp.notice_period_days} days`} />
                <KV k="Reporting Manager" v={emp.manager_name || 'Executive / Board'} />
                {emp.date_of_exit && <KV k="Date of Exit" v={formatDate(emp.date_of_exit)} />}
              </Section>
              <Section title="Personal Information">
                <KV k="Date of Birth" v={formatDate(emp.date_of_birth)} />
                <KV k="Gender" v={emp.gender || '—'} />
                <KV k="Address" v={emp.address_line || '—'} />
                <KV k="City / State" v={[emp.city, emp.state_province].filter(Boolean).join(', ') || '—'} />
                <KV k="Postal Code" v={emp.postal_code || '—'} />
              </Section>
              <Section title="Emergency Contact">
                <KV k="Contact Name" v={emp.emergency_contact_name || '—'} />
                <KV k="Relationship" v={emp.emergency_contact_relation || '—'} />
                <KV k="Phone Number" v={emp.emergency_contact_phone || '—'} />
                {data.direct_reports?.length > 0 && (
                  <div className="pt-3 mt-3 border-t border-slate-100">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Direct Reports ({data.direct_reports.length})
                    </div>
                    <div className="space-y-1.5">
                      {data.direct_reports.map((dr: any) => (
                        <div key={dr.id} className="text-[12px] text-slate-700 flex justify-between">
                          <span className="font-medium">{dr.full_name}</span>
                          <span className="text-slate-400 text-[11px] truncate max-w-[140px]">{dr.designation}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Section>
            </div>
          )}

          {tab === 'compensation' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Section title={`Automated Percentage Breakup (${emp.currency_code})`}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="text-[12px] text-slate-600">
                      Structure: <strong className="text-slate-900">{emp.salary_structure_name || 'Standard'}</strong>
                    </div>
                    {canEdit && (
                      <button
                        onClick={() => {
                          setRevForm({
                            monthly_gross_ctc: String(emp.monthly_gross_ctc || ''),
                            salary_structure_id: String(emp.salary_structure_id || empCountryStructs[0]?.id || ''),
                            effective_from: new Date().toISOString().slice(0, 10),
                            revision_reason: '',
                          });
                          setRevModal(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#0F172A] text-white rounded-md cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Record Salary Revision
                      </button>
                    )}
                  </div>
                  <div className="mt-2 border border-slate-200 rounded-md overflow-hidden">
                    <table className="w-full text-[12px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                        <tr><th className="text-left py-2 px-3">Component</th><th className="text-right py-2 px-3">% of Gross</th><th className="text-right py-2 px-3">Monthly Amount</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(data.employee.salary_breakup?.items || emp.salary_components || []).map((c: any, i: number) => (
                          <tr key={i}>
                            <td className="py-2 px-3 text-slate-800">{c.label}</td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-500">{c.percent}%</td>
                            <td className="py-2 px-3 text-right tabular-nums font-medium">
                              {formatMoney(c.amount ?? ((emp.monthly_gross_ctc || 0) * c.percent / 100), emp.currency_code, { decimals: 2 })}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-semibold border-t border-slate-200">
                          <td className="py-2 px-3">Gross Salary</td>
                          <td className="py-2 px-3 text-right tabular-nums">100.00%</td>
                          <td className="py-2 px-3 text-right tabular-nums">{formatMoney(emp.monthly_gross_ctc, emp.currency_code, { decimals: 2 })}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </Section>
                <Section title="Bank & Statutory Identifiers">
                  <KV k="Legal Entity" v={emp.legal_entity_name || '—'} />
                  <KV k="Bank Name" v={emp.bank_name || '—'} />
                  <KV k="Account / IBAN" v={emp.bank_account_no || '—'} />
                  <KV k={emp.bank_routing_label || 'Routing Code'} v={emp.bank_routing_code || '—'} />
                  <KV k={emp.tax_id_label || 'Tax ID'} v={emp.tax_id || '—'} />
                </Section>
              </div>

              {/* Salary Revision History */}
              <Section title={`Salary & Structure Revision History (${data.salary_revisions?.length || 0})`}>
                {!data.salary_revisions?.length ? (
                  <div className="text-[12px] text-slate-500">No historical revisions logged yet.</div>
                ) : (
                  <div className="border border-slate-200 rounded-md overflow-x-auto">
                    <table className="w-full text-[12px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="text-left py-2 px-3">Effective From</th>
                          <th className="text-left py-2 px-3">Structure</th>
                          <th className="text-right py-2 px-3">Gross ({emp.currency_code})</th>
                          <th className="text-left py-2 px-3">Allocation</th>
                          <th className="text-left py-2 px-3">Reason</th>
                          <th className="text-left py-2 px-3">By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.salary_revisions.map((r: any) => (
                          <tr key={r.id}>
                            <td className="py-2 px-3 font-medium tabular-nums whitespace-nowrap">{formatDate(r.effective_from)}</td>
                            <td className="py-2 px-3 text-slate-700">{r.structure_name}</td>
                            <td className="py-2 px-3 text-right font-semibold tabular-nums whitespace-nowrap">{formatMoney(r.monthly_gross_ctc, r.currency_code, { decimals: 2 })}</td>
                            <td className="py-2 px-3 text-[11px] text-slate-500">{r.components_snapshot.map((c: any) => `${c.label} ${c.percent}%`).join(', ')}</td>
                            <td className="py-2 px-3 text-slate-600">{r.revision_reason}</td>
                            <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{r.created_by}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>
            </div>
          )}

          {tab === 'attendance' && (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="text-left py-2 px-3">Date</th>
                    <th className="text-left py-2 px-3">Status</th>
                    <th className="text-left py-2 px-3">Check In</th>
                    <th className="text-left py-2 px-3">Check Out</th>
                    <th className="text-right py-2 px-3">Hours</th>
                    <th className="text-left py-2 px-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recent_attendance.map((a: any) => (
                    <tr key={a.id}>
                      <td className="py-2 px-3 tabular-nums font-medium">{formatDate(a.work_date)}</td>
                      <td className="py-2 px-3"><StatusBadge status={a.status} /></td>
                      <td className="py-2 px-3 tabular-nums text-slate-600">{a.check_in || '—'}</td>
                      <td className="py-2 px-3 tabular-nums text-slate-600">{a.check_out || '—'}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{a.work_hours ? `${a.work_hours}h` : '—'}</td>
                      <td className="py-2 px-3 text-slate-500">{a.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'leaves' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {data.leave_balances.map((b: any) => (
                  <div key={b.id} className="border border-slate-200 rounded-md p-3">
                    <div className="text-[11px] font-medium text-slate-500 truncate">{b.policy_name}</div>
                    <div className="text-[20px] font-semibold text-slate-900 mt-1 tabular-nums">
                      {Math.max(0, b.allocated - b.used - b.pending)}
                      <span className="text-[11px] font-normal text-slate-400"> / {b.allocated}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">Used: {b.used} · Pending: {b.pending}</div>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <th className="text-left py-2 px-3">Policy</th>
                      <th className="text-left py-2 px-3">Dates</th>
                      <th className="text-right py-2 px-3">Days</th>
                      <th className="text-left py-2 px-3">Reason</th>
                      <th className="text-left py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.leave_requests.map((lr: any) => (
                      <tr key={lr.id}>
                        <td className="py-2 px-3 font-medium">{lr.policy_name}</td>
                        <td className="py-2 px-3 tabular-nums text-slate-600">{formatDate(lr.start_date)} → {formatDate(lr.end_date)}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{lr.total_days}</td>
                        <td className="py-2 px-3 text-slate-600">{lr.reason}</td>
                        <td className="py-2 px-3"><StatusBadge status={lr.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'payslips' && (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="text-left py-2 px-3">Period</th>
                    <th className="text-left py-2 px-3">Run Ref</th>
                    <th className="text-right py-2 px-3">Gross</th>
                    <th className="text-right py-2 px-3">Deductions</th>
                    <th className="text-right py-2 px-3">Net Pay</th>
                    <th className="text-left py-2 px-3">Status</th>
                    <th className="text-right py-2 px-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.payslips.map((ps: any) => (
                    <tr key={ps.id}>
                      <td className="py-2.5 px-3 font-medium">{formatPeriod(ps.period_year, ps.period_month)}</td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-500">{ps.run_code}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatMoney(ps.gross_earnings, ps.currency_code)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-rose-700">{formatMoney(ps.total_deductions, ps.currency_code)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatMoney(ps.net_pay, ps.currency_code, { showCode: true })}</td>
                      <td className="py-2.5 px-3"><StatusBadge status={ps.payment_status} /></td>
                      <td className="py-2.5 px-3 text-right">
                        <button onClick={() => openPayslip(ps.id)} className="text-blue-600 hover:text-blue-800 font-medium inline-flex items-center gap-1 cursor-pointer">
                          <FileText className="w-3.5 h-3.5" /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'documents' && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button onClick={() => setDocModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F172A] text-white text-[12px] font-medium rounded-md cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Register Document
                </button>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                {data.documents.map((d: any) => (
                  <div key={d.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-medium text-slate-900">{d.doc_type}</div>
                      <div className="text-[11px] text-slate-500">{d.doc_name} · Uploaded {formatDate(d.uploaded_at)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={d.status} />
                      {canEdit && d.status !== 'Verified' && (
                        <button onClick={() => verifyDoc(d.id)} className="text-[11px] text-emerald-700 hover:text-emerald-900 font-medium inline-flex items-center gap-1 cursor-pointer">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add Document Modal */}
      <Modal open={docModal} onClose={() => setDocModal(false)} title="Register Official Document" size="md">
        <form onSubmit={addDocument} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Document Type</label>
            <select value={docForm.doc_type} onChange={e => setDocForm({ ...docForm, doc_type: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              <option>Identity Document</option>
              <option>Offer Letter</option>
              <option>Experience Letter</option>
              <option>Tax Declaration</option>
              <option>Education Certificate</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">File / Document Name</label>
            <input required value={docForm.doc_name} onChange={e => setDocForm({ ...docForm, doc_name: e.target.value })} placeholder="e.g. Passport_Scan.pdf" className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Notes</label>
            <input value={docForm.notes} onChange={e => setDocForm({ ...docForm, notes: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDocModal(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Save Document</button>
          </div>
        </form>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal open={editModal} onClose={() => setEditModal(false)} title={`Edit Profile — ${emp.full_name}`} size="lg">
        <form onSubmit={saveEdit} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Designation</label>
            <input value={editForm.designation || ''} onChange={e => setEditForm({ ...editForm, designation: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Department</label>
            <select value={editForm.department_id || ''} onChange={e => setEditForm({ ...editForm, department_id: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              {bootstrap.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Employment Status</label>
            <select value={editForm.employment_status || 'Active'} onChange={e => setEditForm({ ...editForm, employment_status: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              <option>Active</option><option>On Probation</option><option>Inactive</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Monthly Gross ({emp.currency_code})</label>
            <input type="number" value={editForm.monthly_gross_ctc || ''} onChange={e => setEditForm({ ...editForm, monthly_gross_ctc: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Work Location</label>
            <input value={editForm.work_location || ''} onChange={e => setEditForm({ ...editForm, work_location: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Work Mode</label>
            <select value={editForm.work_mode || 'Hybrid'} onChange={e => setEditForm({ ...editForm, work_mode: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              <option>Hybrid</option><option>Onsite</option><option>Remote</option>
            </select>
          </div>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setEditModal(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Save Changes</button>
          </div>
        </form>
      </Modal>

      {/* Record Salary Revision Modal with Live Breakup */}
      <Modal open={revModal} onClose={() => setRevModal(false)} title={`Record Salary Revision — ${emp.full_name}`} subtitle="Revisions apply from their effective date; past disbursed payrolls remain unchanged." size="lg">
        <form onSubmit={saveRevision} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">New Gross Monthly ({emp.currency_code})</label>
              <input required type="number" min="1" value={revForm.monthly_gross_ctc} onChange={e => setRevForm({ ...revForm, monthly_gross_ctc: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums font-semibold" />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Salary Structure</label>
              <select value={revForm.salary_structure_id} onChange={e => setRevForm({ ...revForm, salary_structure_id: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
                {empCountryStructs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Effective From</label>
              <input required type="date" value={revForm.effective_from} onChange={e => setRevForm({ ...revForm, effective_from: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
          </div>
          {selectedRevStruct && Number(revForm.monthly_gross_ctc) > 0 && (
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="bg-slate-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                Live Auto-Calculated Breakup ({selectedRevStruct.name})
              </div>
              <table className="w-full text-[12px]">
                <tbody className="divide-y divide-slate-100">
                  {selectedRevStruct.components.map((c, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 px-3 text-slate-700">{c.label}</td>
                      <td className="py-1.5 px-3 text-right tabular-nums text-slate-500">{c.percent}%</td>
                      <td className="py-1.5 px-3 text-right tabular-nums font-medium">{formatMoney((Number(revForm.monthly_gross_ctc) * c.percent) / 100, emp.currency_code, { decimals: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Revision Reason</label>
            <input value={revForm.revision_reason} onChange={e => setRevForm({ ...revForm, revision_reason: e.target.value })} placeholder="e.g. Annual appraisal / Promotion" className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRevModal(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Save Revision</button>
          </div>
        </form>
      </Modal>

      {/* Payslip Preview Modal */}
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
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div>
    <h3 className="text-[12px] font-semibold uppercase tracking-wider text-slate-500 mb-3 pb-1.5 border-b border-slate-100">{title}</h3>
    <div className="space-y-2">{children}</div>
  </div>
);

const KV: React.FC<{ k: string; v: string }> = ({ k, v }) => (
  <div className="flex justify-between gap-3 text-[12px]">
    <span className="text-slate-500 shrink-0">{k}</span>
    <span className="font-medium text-slate-900 text-right tabular-nums">{v}</span>
  </div>
);
