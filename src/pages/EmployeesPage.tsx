import React, { useEffect, useState } from 'react';
import { Plus, Download, Search, ChevronRight, ArrowUpDown } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData, Employee } from '../types';
import { formatDate, formatMoney } from '../lib/format';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';

interface EmployeesPageProps {
  user: AuthUser;
  bootstrap: BootstrapData;
  selectedCountry: string;
  onOpenEmployee: (empId: number) => void;
}

const EMP_TYPES = ['Full-Time', 'Part-Time', 'Intern', 'Contractual', 'Project-Based', 'Freelance'];
const EMP_STATUSES = ['Active', 'On Probation', 'Inactive'];

export const EmployeesPage: React.FC<EmployeesPageProps> = ({
  user,
  bootstrap,
  selectedCountry,
  onOpenEmployee,
}) => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('full_name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [modalOpen, setModalOpen] = useState(false);
  const [formTab, setFormTab] = useState<'basic' | 'employment' | 'bank' | 'contact'>('basic');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const canManage = ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN'].includes(user.role);
  const defaultCountry = selectedCountry !== 'ALL' ? selectedCountry : (user.country_scope !== 'ALL' ? user.country_scope : 'IN');

  const [form, setForm] = useState<any>({
    full_name: '', email: '', phone: '', date_of_birth: '', gender: 'Male',
    country_code: defaultCountry, department_id: bootstrap.departments[0]?.id || '',
    designation: '', manager_id: '', date_of_joining: new Date().toISOString().slice(0, 10),
    employment_type: 'Full-Time', employment_status: 'Active',
    work_location: defaultCountry === 'IN' ? 'Bengaluru HQ' : 'Lahore HQ',
    work_mode: 'Hybrid', probation_months: 3, notice_period_days: 30,
    monthly_gross_ctc: '', bank_name: '', bank_account_no: '', bank_routing_code: '',
    tax_id: '', emergency_contact_name: '', emergency_contact_relation: 'Spouse',
    emergency_contact_phone: '', address_line: '', city: '', state_province: '', postal_code: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        country: selectedCountry,
        search,
        department_id: deptFilter,
        employment_type: typeFilter,
        status: statusFilter,
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      const res = await api<{ employees: Employee[] }>(`/api/employees?${qs}`);
      setEmployees(res.employees);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [selectedCountry, deptFilter, typeFilter, statusFilter, sortBy, sortDir]);

  useEffect(() => {
    const t = setTimeout(load, 220);
    return () => clearTimeout(t);
  }, [search]);

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir('asc'); }
  };

  const openAddModal = () => {
    setFormError('');
    setFormTab('basic');
    setForm({
      full_name: '', email: '', phone: '', date_of_birth: '1994-06-15', gender: 'Male',
      country_code: defaultCountry, department_id: bootstrap.departments[0]?.id || '',
      designation: '', manager_id: '', date_of_joining: new Date().toISOString().slice(0, 10),
      employment_type: 'Full-Time', employment_status: 'Active',
      work_location: defaultCountry === 'IN' ? 'Bengaluru HQ' : 'Lahore HQ',
      work_mode: 'Hybrid', probation_months: 3, notice_period_days: 60,
      monthly_gross_ctc: defaultCountry === 'IN' ? '85000' : '180000',
      bank_name: '', bank_account_no: '', bank_routing_code: '', tax_id: '',
      emergency_contact_name: '', emergency_contact_relation: 'Spouse', emergency_contact_phone: '',
      address_line: '', city: '', state_province: '', postal_code: '',
    });
    setModalOpen(true);
  };

  const selectedFormCountry = bootstrap.countries.find(c => c.code === form.country_code);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      await api('/api/employees', { method: 'POST', body: JSON.stringify(form) });
      setModalOpen(false);
      load();
    } catch (err: any) {
      setFormError(err.message || 'Could not create employee.');
    } finally {
      setSaving(false);
    }
  };

  const countIN = employees.filter(e => e.country_code === 'IN').length;
  const countPK = employees.filter(e => e.country_code === 'PK').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Employee Directory</h1>
          <p className="text-[12px] text-slate-500 mt-0.5 tabular-nums">
            Showing {employees.length} employee{employees.length === 1 ? '' : 's'}
            {selectedCountry === 'ALL' ? ` (${countIN} India · ${countPK} Pakistan)` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/api/employees/export?country=${selectedCountry}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-[12px] font-medium rounded-md"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </a>
          {canManage && (
            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-[12px] font-medium rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Employee
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, email, designation, location..."
            className="w-full pl-8 pr-3 py-1.5 text-[12px] border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
          />
        </div>
        <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
          <option value="ALL">All Departments</option>
          {bootstrap.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
          <option value="ALL">All Employment Types</option>
          {EMP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
          <option value="ALL">All Statuses</option>
          {EMP_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase tracking-wider">
                <Th onClick={() => toggleSort('full_name')} label="Employee" />
                <th className="text-left py-2.5 px-3 font-semibold">Country</th>
                <Th onClick={() => toggleSort('department_name')} label="Department" />
                <th className="text-left py-2.5 px-3 font-semibold">Type & Mode</th>
                <Th onClick={() => toggleSort('date_of_joining')} label="Joined" />
                <Th onClick={() => toggleSort('monthly_gross_ctc')} label="Monthly Gross" align="right" />
                <Th onClick={() => toggleSort('employment_status')} label="Status" />
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="py-10 text-center text-slate-500">Loading employees...</td></tr>
              ) : employees.length === 0 ? (
                <tr><td colSpan={8} className="py-10 text-center text-slate-500">No employees match the selected filters.</td></tr>
              ) : employees.map(emp => (
                <tr
                  key={emp.id}
                  onClick={() => onOpenEmployee(emp.id)}
                  className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                >
                  <td className="py-2.5 px-4 min-w-[240px]">
                    <div className="flex items-center gap-3">
                      <Avatar initials={emp.avatar_initials} color={emp.avatar_color} size="sm" />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{emp.full_name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{emp.designation}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3"><CountryBadge code={emp.country_code} showCurrency /></td>
                  <td className="py-2.5 px-3">
                    <div className="text-slate-800">{emp.department_name}</div>
                    <div className="text-[11px] text-slate-400">{emp.work_location}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="text-slate-800">{emp.employment_type}</div>
                    <div className="text-[11px] text-slate-400">{emp.work_mode}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 tabular-nums whitespace-nowrap">{formatDate(emp.date_of_joining)}</td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatMoney(emp.monthly_gross_ctc, emp.currency_code)}
                    <span className="block text-[10px] font-medium text-slate-400">{emp.currency_code}</span>
                  </td>
                  <td className="py-2.5 px-3"><StatusBadge status={emp.employment_status} /></td>
                  <td className="py-2.5 px-2 text-slate-400"><ChevronRight className="w-4 h-4" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Employee Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Onboard New Employee"
        subtitle="Currency and statutory deductions are automatically locked to the selected country entity."
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-3.5 py-1.5 text-[12px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="add-emp-form" disabled={saving} className="px-4 py-1.5 text-[12px] font-medium text-white bg-[#0F172A] hover:bg-slate-800 rounded-md disabled:opacity-60 cursor-pointer">
              {saving ? 'Creating...' : 'Create Employee Profile'}
            </button>
          </>
        }
      >
        {/* Form Tabs */}
        <div className="flex gap-1 border-b border-slate-200 mb-4">
          {([
            ['basic', 'Personal & Country'],
            ['employment', 'Employment & Pay'],
            ['bank', 'Bank & Tax KYC'],
            ['contact', 'Address & Emergency'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFormTab(id)}
              className={`px-3 py-2 text-[12px] font-medium border-b-2 -mb-px cursor-pointer ${
                formTab === id ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form id="add-emp-form" onSubmit={handleSave} className="space-y-4">
          {formTab === 'basic' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <Field label="Full Name *">
                <input required value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} className="input" placeholder="e.g. Riya Deshpande" />
              </Field>
              <Field label="Official Email *">
                <input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="input" placeholder="riya@nexorahrms.com" />
              </Field>
              <Field label="Contact Number *">
                <input required value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className="input" placeholder="+91 98... or +92 300..." />
              </Field>
              <Field label="Assigned Country Entity *">
                <select
                  value={form.country_code}
                  disabled={user.country_scope !== 'ALL'}
                  onChange={e => {
                    const cc = e.target.value;
                    setForm({
                      ...form,
                      country_code: cc,
                      work_location: cc === 'IN' ? 'Bengaluru HQ' : cc === 'PK' ? 'Lahore HQ' : 'Regional Office',
                    });
                  }}
                  className="input"
                >
                  {bootstrap.countries.map(c => (
                    <option key={c.code} value={c.code}>{c.name} — {c.currency_code} ({c.currency_symbol})</option>
                  ))}
                </select>
              </Field>
              <Field label="Date of Birth">
                <input type="date" value={form.date_of_birth} onChange={e => setForm({ ...form, date_of_birth: e.target.value })} className="input" />
              </Field>
              <Field label="Gender">
                <select value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })} className="input">
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other / Prefer not to say</option>
                </select>
              </Field>
            </div>
          )}

          {formTab === 'employment' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <Field label="Department *">
                <select required value={form.department_id} onChange={e => setForm({ ...form, department_id: e.target.value })} className="input">
                  {bootstrap.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label="Designation *">
                <input required value={form.designation} onChange={e => setForm({ ...form, designation: e.target.value })} className="input" placeholder="e.g. Software Engineer" />
              </Field>
              <Field label="Employment Type">
                <select value={form.employment_type} onChange={e => setForm({ ...form, employment_type: e.target.value })} className="input">
                  {EMP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Employment Status">
                <select value={form.employment_status} onChange={e => setForm({ ...form, employment_status: e.target.value })} className="input">
                  {EMP_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="Date of Joining *">
                <input required type="date" value={form.date_of_joining} onChange={e => setForm({ ...form, date_of_joining: e.target.value })} className="input" />
              </Field>
              <Field label={`Monthly Gross Salary (${selectedFormCountry?.currency_code || 'INR'} ${selectedFormCountry?.currency_symbol || '₹'}) *`}>
                <input required type="number" min="1" value={form.monthly_gross_ctc} onChange={e => setForm({ ...form, monthly_gross_ctc: e.target.value })} className="input tabular-nums" />
              </Field>
              {(() => {
                const st = bootstrap.salary_structures.find(s => s.country_code === form.country_code && s.is_default) || bootstrap.salary_structures.find(s => s.country_code === form.country_code);
                const g = Number(form.monthly_gross_ctc) || 0;
                if (!st || g <= 0) return null;
                return (
                  <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-md p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Auto-Calculated Percentage Breakup — {st.name}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                      {st.components.map((c, idx) => (
                        <div key={idx} className="bg-white border border-slate-200 rounded px-2 py-1">
                          <div className="text-[10px] text-slate-500 truncate">{c.label} ({c.percent}%)</div>
                          <div className="font-semibold text-slate-900 tabular-nums">{formatMoney((g * c.percent) / 100, selectedFormCountry?.currency_code || 'INR', { decimals: 2 })}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <Field label="Work Location">
                <input value={form.work_location} onChange={e => setForm({ ...form, work_location: e.target.value })} className="input" />
              </Field>
              <Field label="Work Mode">
                <select value={form.work_mode} onChange={e => setForm({ ...form, work_mode: e.target.value })} className="input">
                  <option value="Hybrid">Hybrid</option>
                  <option value="Onsite">Onsite</option>
                  <option value="Remote">Remote</option>
                </select>
              </Field>
              <Field label="Probation Period (Months)">
                <input type="number" min="0" value={form.probation_months} onChange={e => setForm({ ...form, probation_months: e.target.value })} className="input" />
              </Field>
              <Field label="Notice Period (Days)">
                <input type="number" min="0" value={form.notice_period_days} onChange={e => setForm({ ...form, notice_period_days: e.target.value })} className="input" />
              </Field>
            </div>
          )}

          {formTab === 'bank' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <Field label="Bank Name">
                <input value={form.bank_name} onChange={e => setForm({ ...form, bank_name: e.target.value })} className="input" placeholder={form.country_code === 'IN' ? 'HDFC Bank' : 'HBL / Meezan Bank'} />
              </Field>
              <Field label="Account Number / IBAN">
                <input value={form.bank_account_no} onChange={e => setForm({ ...form, bank_account_no: e.target.value })} className="input tabular-nums" />
              </Field>
              <Field label={selectedFormCountry?.bank_routing_label || 'IFSC / Branch Code'}>
                <input value={form.bank_routing_code} onChange={e => setForm({ ...form, bank_routing_code: e.target.value })} className="input" />
              </Field>
              <Field label={selectedFormCountry?.tax_id_label || 'Tax ID'}>
                <input value={form.tax_id} onChange={e => setForm({ ...form, tax_id: e.target.value })} className="input" />
              </Field>
            </div>
          )}

          {formTab === 'contact' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <Field label="Emergency Contact Name">
                <input value={form.emergency_contact_name} onChange={e => setForm({ ...form, emergency_contact_name: e.target.value })} className="input" />
              </Field>
              <Field label="Relationship">
                <input value={form.emergency_contact_relation} onChange={e => setForm({ ...form, emergency_contact_relation: e.target.value })} className="input" />
              </Field>
              <Field label="Emergency Phone">
                <input value={form.emergency_contact_phone} onChange={e => setForm({ ...form, emergency_contact_phone: e.target.value })} className="input" />
              </Field>
              <Field label="City">
                <input value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} className="input" />
              </Field>
              <Field label="Address Line" span>
                <input value={form.address_line} onChange={e => setForm({ ...form, address_line: e.target.value })} className="input" />
              </Field>
            </div>
          )}

          {formError && (
            <div className="text-[12px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{formError}</div>
          )}
        </form>
      </Modal>
      <style>{`.input { width:100%; padding:0.45rem 0.7rem; font-size:12px; border:1px solid #CBD5E1; border-radius:6px; outline:none; background:#fff; } .input:focus { border-color:#2563EB; box-shadow:0 0 0 1px #2563EB; }`}</style>
    </div>
  );
};

const Th: React.FC<{ label: string; onClick: () => void; align?: 'left' | 'right' }> = ({ label, onClick, align = 'left' }) => (
  <th className={`py-2.5 px-3 font-semibold ${align === 'right' ? 'text-right' : 'text-left'}`}>
    <button onClick={onClick} className={`inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer ${align === 'right' ? 'flex-row-reverse' : ''}`}>
      {label} <ArrowUpDown className="w-3 h-3 opacity-50" />
    </button>
  </th>
);

const Field: React.FC<{ label: string; children: React.ReactNode; span?: boolean }> = ({ label, children, span }) => (
  <div className={span ? 'md:col-span-2' : ''}>
    <label className="block text-[11px] font-medium text-slate-600 mb-1">{label}</label>
    {children}
  </div>
);
