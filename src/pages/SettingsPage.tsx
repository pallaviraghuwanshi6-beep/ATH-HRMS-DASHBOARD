import React, { useState } from 'react';
import { Globe, Plus, Save, ArrowLeftRight, Edit3, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData, CountryConfig } from '../types';
import { formatDate } from '../lib/format';
import { CountryBadge } from '../components/CountryBadge';
import { Modal } from '../components/Modal';

export const SettingsPage: React.FC<{
  user: AuthUser;
  bootstrap: BootstrapData;
  onRefreshBootstrap: () => void;
}> = ({ user, bootstrap, onRefreshBootstrap }) => {
  const [tab, setTab] = useState<'countries' | 'fx' | 'structures' | 'departments'>('countries');
  const isAdmin = user.role === 'GLOBAL_ADMIN';

  const currentUsdInr = bootstrap.fx_rates.find(r => r.base_currency === 'USD' && r.quote_currency === 'INR')?.rate || 84.5;
  const currentUsdPkr = bootstrap.fx_rates.find(r => r.base_currency === 'USD' && r.quote_currency === 'PKR')?.rate || 278.4;
  const currentFxDate = bootstrap.fx_rates.find(r => r.base_currency === 'USD')?.effective_date || new Date().toISOString().slice(0, 10);

  const [fxForm, setFxForm] = useState({ usd_to_inr: String(currentUsdInr), usd_to_pkr: String(currentUsdPkr), effective_date: currentFxDate, source: 'Manual Treasury Override' });
  const [fxSaved, setFxSaved] = useState('');
  const [countryModal, setCountryModal] = useState(false);
  const [editCountry, setEditCountry] = useState<CountryConfig | null>(null);
  const [brandForm, setBrandForm] = useState<any>({});
  const [newCountry, setNewCountry] = useState({ code: '', name: '', currency_code: '', currency_symbol: '', legal_entity_name: '', tax_id_label: 'Tax ID', bank_routing_label: 'IBAN / SWIFT', timezone: 'UTC' });
  const [deptForm, setDeptForm] = useState({ name: '', code: '', head_name: '', cost_center: '' });

  const openBrandEdit = (c: CountryConfig) => {
    setEditCountry(c);
    setBrandForm({
      legal_entity_name: c.legal_entity_name || '',
      entity_address: c.entity_address || '',
      registration_no: c.registration_no || '',
      signatory_name: c.signatory_name || '',
      signatory_title: c.signatory_title || '',
      logo_data_url: c.logo_data_url || '',
      signatory_image_url: c.signatory_image_url || '',
      payslip_zero_display: c.payslip_zero_display || 'dash',
    });
  };

  const handleImageUpload = (file: File | undefined, key: 'logo_data_url' | 'signatory_image_url') => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBrandForm((prev: any) => ({ ...prev, [key]: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const saveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCountry) return;
    await api(`/api/settings/countries/${editCountry.code}`, { method: 'PUT', body: JSON.stringify(brandForm) });
    setEditCountry(null);
    onRefreshBootstrap();
  };

  const saveFx = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/settings/fx-rates', { method: 'PUT', body: JSON.stringify(fxForm) });
    setFxSaved('FX reference rates updated and logged in audit trail.');
    onRefreshBootstrap();
    setTimeout(() => setFxSaved(''), 4000);
  };

  const addCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/settings/countries', { method: 'POST', body: JSON.stringify(newCountry) });
    setCountryModal(false);
    setNewCountry({ code: '', name: '', currency_code: '', currency_symbol: '', legal_entity_name: '', tax_id_label: 'Tax ID', bank_routing_label: 'IBAN / SWIFT', timezone: 'UTC' });
    onRefreshBootstrap();
  };

  const addDept = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/settings/departments', { method: 'POST', body: JSON.stringify(deptForm) });
    setDeptForm({ name: '', code: '', head_name: '', cost_center: '' });
    onRefreshBootstrap();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">System Settings & Multi-Country Config</h1>
        <p className="text-[12px] text-slate-500 mt-0.5">
          Manage legal entities, scalable country environments, salary structure templates, departments, and explicit FX reference rates.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex border-b border-slate-200 px-3 overflow-x-auto">
          {([
            ['countries', 'Countries & Legal Entities'],
            ['fx', 'FX Reference Rates'],
            ['structures', 'Salary Structures'],
            ['departments', 'Departments'],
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
          {tab === 'countries' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-[12px] text-slate-600">
                  Each country operates as an isolated HR & payroll environment. New countries can be added without schema changes.
                </p>
                {isAdmin && (
                  <button onClick={() => setCountryModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F172A] text-white text-[12px] font-medium rounded-md cursor-pointer shrink-0">
                    <Plus className="w-3.5 h-3.5" /> Add Country
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {bootstrap.countries.map(c => (
                  <div key={c.code} className="border border-slate-200 rounded-lg p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4 text-slate-500" />
                        <span className="text-[14px] font-semibold text-slate-900">{c.name}</span>
                      </div>
                      <CountryBadge code={c.code} showCurrency />
                    </div>
                    {c.logo_data_url && (
                      <div className="py-1">
                        <img src={c.logo_data_url} alt={c.legal_entity_name} className="h-9 w-auto object-contain" />
                      </div>
                    )}
                    <div className="text-[12px] font-semibold text-slate-800">{c.legal_entity_name}</div>
                    <div className="text-[11px] text-slate-500">{c.entity_address}</div>
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px]">
                      <div><span className="text-slate-400">Registration:</span> {c.registration_no || '—'}</div>
                      <div><span className="text-slate-400">Timezone:</span> {c.timezone}</div>
                      <div><span className="text-slate-400">Signatory:</span> {c.signatory_name || '—'}</div>
                      <div><span className="text-slate-400">Zero Deductions:</span> {c.payslip_zero_display === 'zero' ? '0.00' : 'Dash (-)'}</div>
                    </div>
                    <div className="pt-2 flex justify-end">
                      <button
                        onClick={() => openBrandEdit(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-slate-700 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" /> Configure Branding & Payslip Signatory
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'fx' && (
            <div className="max-w-xl space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-[12px] text-amber-900 flex items-start gap-2">
                <ArrowLeftRight className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  FX rates are used <strong>only</strong> inside the optional Consolidated Reference View on the Executive Overview. Payroll calculations, payslips, and bank exports are never converted.
                </div>
              </div>
              <form onSubmit={saveFx} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">1 USD → INR (₹)</label>
                    <input type="number" step="0.01" disabled={!isAdmin} value={fxForm.usd_to_inr} onChange={e => setFxForm({ ...fxForm, usd_to_inr: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">1 USD → PKR (₨)</label>
                    <input type="number" step="0.01" disabled={!isAdmin} value={fxForm.usd_to_pkr} onChange={e => setFxForm({ ...fxForm, usd_to_pkr: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Effective Date</label>
                    <input type="date" disabled={!isAdmin} value={fxForm.effective_date} onChange={e => setFxForm({ ...fxForm, effective_date: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Source Note</label>
                    <input disabled={!isAdmin} value={fxForm.source} onChange={e => setFxForm({ ...fxForm, source: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
                  </div>
                </div>
                {fxSaved && <div className="text-[12px] text-emerald-700">{fxSaved}</div>}
                {isAdmin && (
                  <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F172A] text-white text-[12px] font-medium rounded-md cursor-pointer">
                    <Save className="w-3.5 h-3.5" /> Update Reference Rates
                  </button>
                )}
              </form>
              <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                Active stored rates:
                {bootstrap.fx_rates.map(r => (
                  <div key={r.id} className="mt-1 tabular-nums">
                    1 {r.base_currency} = {r.rate} {r.quote_currency} · Effective {formatDate(r.effective_date)} ({r.source})
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'structures' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bootstrap.salary_structures.map(s => (
                <div key={s.id} className="border border-slate-200 rounded-lg p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[13px] font-semibold text-slate-900">{s.name}</div>
                    <CountryBadge code={s.country_code} showCurrency />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{s.description}</p>
                  <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded text-[12px]">
                    {s.components.map((c, i) => (
                      <div key={i} className="px-3 py-1.5 flex justify-between">
                        <span className="text-slate-700">{c.label}</span>
                        <span className="tabular-nums font-medium">{c.percent}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'departments' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {bootstrap.departments.map(d => (
                  <div key={d.id} className="border border-slate-200 rounded-md p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-slate-900">{d.name}</span>
                      <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{d.code}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">Head: {d.head_name || '—'}</div>
                    <div className="text-[10px] text-slate-400">Cost Center: {d.cost_center || '—'}</div>
                  </div>
                ))}
              </div>
              {isAdmin && (
                <form onSubmit={addDept} className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  <input required placeholder="Department Name" value={deptForm.name} onChange={e => setDeptForm({ ...deptForm, name: e.target.value })} className="px-3 py-1.5 text-[12px] border border-slate-300 rounded-md" />
                  <input required placeholder="Code (e.g. LGL)" value={deptForm.code} onChange={e => setDeptForm({ ...deptForm, code: e.target.value })} className="px-3 py-1.5 text-[12px] border border-slate-300 rounded-md" />
                  <input placeholder="Department Head" value={deptForm.head_name} onChange={e => setDeptForm({ ...deptForm, head_name: e.target.value })} className="px-3 py-1.5 text-[12px] border border-slate-300 rounded-md" />
                  <input placeholder="Cost Center" value={deptForm.cost_center} onChange={e => setDeptForm({ ...deptForm, cost_center: e.target.value })} className="px-3 py-1.5 text-[12px] border border-slate-300 rounded-md" />
                  <button type="submit" className="px-3 py-1.5 bg-[#0F172A] text-white text-[12px] font-medium rounded-md cursor-pointer">Add Department</button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      <Modal open={Boolean(editCountry)} onClose={() => setEditCountry(null)} title={`Payslip Branding & Entity — ${editCountry?.name || ''}`} subtitle="These values appear dynamically on every generated official salary slip for this country." size="lg">
        <form onSubmit={saveBranding} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Official Legal Entity Name *</label>
            <input required value={brandForm.legal_entity_name || ''} onChange={e => setBrandForm({ ...brandForm, legal_entity_name: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Registered Official Address *</label>
            <textarea required rows={2} value={brandForm.entity_address || ''} onChange={e => setBrandForm({ ...brandForm, entity_address: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Authorized Signatory Name</label>
              <input value={brandForm.signatory_name || ''} onChange={e => setBrandForm({ ...brandForm, signatory_name: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Signatory Title</label>
              <input value={brandForm.signatory_title || ''} onChange={e => setBrandForm({ ...brandForm, signatory_title: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Organisation Logo Image (PNG/JPG/SVG)</label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-md text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> {brandForm.logo_data_url ? 'Replace Logo' : 'Upload Logo'}
                <input type="file" accept="image/*" className="hidden" onChange={e => handleImageUpload(e.target.files?.[0], 'logo_data_url')} />
              </label>
              {brandForm.logo_data_url && <img src={brandForm.logo_data_url} alt="Logo preview" className="h-10 mt-2 object-contain" />}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Authorized Signatory Image (optional)</label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-md text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> {brandForm.signatory_image_url ? 'Replace Signature' : 'Upload Signature'}
                <input type="file" accept="image/*" className="hidden" onChange={e => handleImageUpload(e.target.files?.[0], 'signatory_image_url')} />
              </label>
              {brandForm.signatory_image_url && <img src={brandForm.signatory_image_url} alt="Signature preview" className="h-10 mt-2 object-contain" />}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Zero Deductions Display Format on Payslip</label>
            <select value={brandForm.payslip_zero_display || 'dash'} onChange={e => setBrandForm({ ...brandForm, payslip_zero_display: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              <option value="dash">Clean dash (-)</option>
              <option value="zero">Explicit zero (0.00)</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditCountry(null)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Save Entity Branding</button>
          </div>
        </form>
      </Modal>

      <Modal open={countryModal} onClose={() => setCountryModal(false)} title="Add Future Country Environment" subtitle="Scale HRMS operations to additional regions without modifying the database schema." size="md">
        <form onSubmit={addCountry} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input required maxLength={2} placeholder="ISO Code (e.g. AE)" value={newCountry.code} onChange={e => setNewCountry({ ...newCountry, code: e.target.value.toUpperCase() })} className="px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            <input required placeholder="Country Name (e.g. UAE)" value={newCountry.name} onChange={e => setNewCountry({ ...newCountry, name: e.target.value })} className="px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            <input required placeholder="Currency Code (e.g. AED)" value={newCountry.currency_code} onChange={e => setNewCountry({ ...newCountry, currency_code: e.target.value.toUpperCase() })} className="px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            <input required placeholder="Symbol (e.g. د.إ)" value={newCountry.currency_symbol} onChange={e => setNewCountry({ ...newCountry, currency_symbol: e.target.value })} className="px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <input required placeholder="Legal Entity Name" value={newCountry.legal_entity_name} onChange={e => setNewCountry({ ...newCountry, legal_entity_name: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCountryModal(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Provision Country</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
