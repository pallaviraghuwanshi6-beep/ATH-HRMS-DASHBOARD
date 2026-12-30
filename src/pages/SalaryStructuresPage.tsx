import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Save, History, CheckCircle2, AlertCircle, UserCheck } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData, Employee, SalaryStructure } from '../types';
import { formatDate, formatMoney, getCurrencyMeta } from '../lib/format';
import { CountryBadge } from '../components/CountryBadge';
import { Modal } from '../components/Modal';

interface CompRow {
  code: string;
  label: string;
  percent: number;
  taxable: boolean;
  include_in_gross: boolean;
}

function calcDecimalSafe(gross: number, rows: CompRow[]) {
  const grossPaise = Math.round((Number(gross) || 0) * 100);
  const included = rows.filter(r => r.include_in_gross !== false);
  const computed = rows.map(r => {
    if (r.include_in_gross === false) return { ...r, amount: 0, paise: 0 };
    const paise = Math.floor((grossPaise * Math.round((Number(r.percent) || 0) * 100)) / 10000);
    return { ...r, paise, amount: paise / 100 };
  });

  const includedIndices = computed
    .map((c, idx) => (c.include_in_gross !== false ? idx : -1))
    .filter(idx => idx >= 0);

  const allocPaise = includedIndices.reduce((s, idx) => s + computed[idx].paise, 0);
  const diffPaise = grossPaise - allocPaise;
  if (diffPaise !== 0 && includedIndices.length > 0) {
    const lastIdx = includedIndices[includedIndices.length - 1];
    computed[lastIdx].paise += diffPaise;
    computed[lastIdx].amount = computed[lastIdx].paise / 100;
  }

  const totalBps = included.reduce((s, r) => s + Math.round((Number(r.percent) || 0) * 100), 0);
  return {
    items: computed,
    totalPercent: totalBps / 100,
    valid: totalBps === 10000,
    roundingDiff: diffPaise / 100,
    totalAmount: includedIndices.reduce((s, idx) => s + computed[idx].paise, 0) / 100,
  };
}

export const SalaryStructuresPage: React.FC<{
  user: AuthUser;
  bootstrap: BootstrapData;
  selectedCountry: string;
  onRefreshBootstrap: () => void;
}> = ({ user, bootstrap, selectedCountry, onRefreshBootstrap }) => {
  const lockedCountry = user.country_scope !== 'ALL' ? user.country_scope : null;
  const [country, setCountry] = useState(lockedCountry || (selectedCountry !== 'ALL' ? selectedCountry : 'IN'));
  const [activeId, setActiveId] = useState<number | 'new'>('new');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Standard');
  const [description, setDescription] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [changeNote, setChangeNote] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [previewGross, setPreviewGross] = useState<string>('40000');
  const [components, setComponents] = useState<CompRow[]>([]);
  const [revisions, setRevisions] = useState<any[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Quick-apply to employee modal
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [applyModal, setApplyModal] = useState(false);
  const [applyForm, setApplyForm] = useState({ employee_id: '', monthly_gross_ctc: '40000', effective_from: new Date().toISOString().slice(0, 10), revision_reason: 'Applied updated percentage salary structure' });

  const countryStructures = useMemo(
    () => bootstrap.salary_structures.filter(s => s.country_code === country),
    [bootstrap.salary_structures, country]
  );

  const curMeta = getCurrencyMeta(country);

  const loadStructure = (s: SalaryStructure) => {
    setActiveId(s.id);
    setName(s.name);
    setCategory(s.category || 'Standard');
    setDescription(s.description || '');
    setEffectiveFrom(s.effective_from || new Date().toISOString().slice(0, 10));
    setIsDefault(Boolean(s.is_default));
    setChangeNote('');
    setMsg(null);
    setComponents(
      (s.components || []).map(c => ({
        code: c.code,
        label: c.label,
        percent: Number(c.percent) || 0,
        taxable: c.taxable !== false,
        include_in_gross: c.include_in_gross !== false,
      }))
    );
  };

  useEffect(() => {
    if (selectedCountry !== 'ALL' && !lockedCountry) setCountry(selectedCountry);
  }, [selectedCountry, lockedCountry]);

  useEffect(() => {
    const first = countryStructures[0];
    if (first) {
      loadStructure(first);
      setPreviewGross(country === 'PK' ? '150000' : '40000');
    } else {
      startNew();
    }
    api<{ employees: Employee[] }>(`/api/employees?country=${country}&status=Active`)
      .then(res => setEmployees(res.employees))
      .catch(() => setEmployees([]));
  }, [country]);

  useEffect(() => {
    if (typeof activeId === 'number') {
      api(`/api/settings/salary-structures/${activeId}/revisions`)
        .then(res => setRevisions(res.revisions))
        .catch(() => setRevisions([]));
    } else {
      setRevisions([]);
    }
  }, [activeId, bootstrap.salary_structures]);

  const startNew = () => {
    setActiveId('new');
    setName('');
    setCategory('Custom');
    setDescription('');
    setIsDefault(false);
    setEffectiveFrom(new Date().toISOString().slice(0, 10));
    setChangeNote('');
    setMsg(null);
    setComponents([
      { code: 'BASIC', label: 'Basic', percent: 50, taxable: true, include_in_gross: true },
      { code: 'HRA', label: 'HRA', percent: 20, taxable: true, include_in_gross: true },
      { code: 'DA', label: 'DA', percent: 10, taxable: true, include_in_gross: true },
      { code: 'MED', label: 'Medical Allowance', percent: 10, taxable: country !== 'PK', include_in_gross: true },
      { code: 'OTHER', label: 'Other Allowance', percent: 10, taxable: true, include_in_gross: true },
    ]);
  };

  const liveCalc = useMemo(
    () => calcDecimalSafe(Number(previewGross) || 0, components),
    [previewGross, components]
  );

  const updateRow = (idx: number, patch: Partial<CompRow>) => {
    setComponents(prev => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setComponents(prev => [
      ...prev,
      { code: `COMP_${prev.length + 1}`, label: '', percent: 0, taxable: true, include_in_gross: true },
    ]);
  };

  const removeRow = (idx: number) => {
    setComponents(prev => prev.filter((_, i) => i !== idx));
  };

  const saveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!liveCalc.valid) {
      setMsg({ type: 'err', text: `Total allocation must equal 100.00% (currently ${liveCalc.totalPercent.toFixed(2)}%).` });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        country_code: country,
        name,
        category,
        description,
        is_default: isDefault,
        effective_from: effectiveFrom,
        change_note: changeNote || 'Updated percentage allocation',
        components,
      };
      if (activeId === 'new') {
        const res = await api<{ structure: SalaryStructure }>('/api/settings/salary-structures', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setActiveId(res.structure.id);
        setMsg({ type: 'ok', text: `Created "${res.structure.name}" (v1) successfully.` });
      } else {
        const res = await api<{ structure: SalaryStructure }>(`/api/settings/salary-structures/${activeId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setMsg({ type: 'ok', text: `Saved "${res.structure.name}" (v${res.structure.version}). Previous version archived.` });
      }
      onRefreshBootstrap();
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const applyToEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyForm.employee_id || typeof activeId !== 'number') return;
    await api(`/api/employees/${applyForm.employee_id}/salary-revisions`, {
      method: 'POST',
      body: JSON.stringify({
        salary_structure_id: activeId,
        monthly_gross_ctc: Number(applyForm.monthly_gross_ctc),
        effective_from: applyForm.effective_from,
        revision_reason: applyForm.revision_reason,
      }),
    });
    setApplyModal(false);
    setMsg({ type: 'ok', text: `Effective-dated salary revision applied (${formatDate(applyForm.effective_from)}).` });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Salary Structure Configurator</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Define percentage-based salary allocations per country & category. Monetary breakups calculate automatically with decimal-safe rounding.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={country}
            disabled={Boolean(lockedCountry)}
            onChange={e => setCountry(e.target.value)}
            className="px-3 py-1.5 text-[12px] font-medium border border-slate-200 rounded-md bg-white"
          >
            {bootstrap.countries.map(c => (
              <option key={c.code} value={c.code}>{c.name} ({c.currency_code} {c.currency_symbol})</option>
            ))}
          </select>
          <button
            onClick={startNew}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-white border border-slate-200 hover:border-slate-300 rounded-md text-slate-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> New Structure
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Templates List */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
            {curMeta.country} Templates ({countryStructures.length})
          </div>
          {countryStructures.map(s => (
            <button
              key={s.id}
              onClick={() => loadStructure(s)}
              className={`w-full text-left bg-white border rounded-lg p-3.5 transition-colors cursor-pointer ${
                activeId === s.id ? 'border-blue-600 ring-1 ring-blue-600/20 bg-blue-50/20' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-[13px] font-semibold text-slate-900">{s.name}</div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded shrink-0">v{s.version || 1}</span>
              </div>
              <div className="flex items-center gap-1.5 mt-1.5">
                <CountryBadge code={s.country_code} showCurrency />
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{s.category || 'Standard'}</span>
                {Boolean(s.is_default) && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">Default</span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 mt-2 line-clamp-2">
                {s.components.map(c => `${c.label} ${c.percent}%`).join(' · ')}
              </div>
            </button>
          ))}
        </div>

        {/* Right Live Editor & Calculator */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">
                {activeId === 'new' ? 'Create New Salary Structure' : `Edit Structure — ${name}`}
              </h2>
              <p className="text-[11px] text-slate-500">All included component percentages must sum to exactly 100.00%.</p>
            </div>
            <div className="flex items-center gap-2">
              {typeof activeId === 'number' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowRevisions(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" /> History ({revisions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setApplyForm({
                        employee_id: String(employees[0]?.id || ''),
                        monthly_gross_ctc: previewGross,
                        effective_from: new Date().toISOString().slice(0, 10),
                        revision_reason: `Applied ${name}`,
                      });
                      setApplyModal(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" /> Assign to Employee
                  </button>
                </>
              )}
            </div>
          </div>

          <form onSubmit={saveStructure} className="p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Structure Name *</label>
                <input required value={name} onChange={e => setName(e.target.value)} className="w-full px-3 py-1.5 text-[12px] border border-slate-300 rounded-md" placeholder="e.g. India Standard Salary Structure" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Category</label>
                <select value={category} onChange={e => setCategory(e.target.value)} className="w-full px-3 py-1.5 text-[12px] border border-slate-300 rounded-md bg-white">
                  <option>Standard</option><option>Executive</option><option>Operations</option><option>Consultant</option><option>Intern</option><option>Custom</option>
                </select>
              </div>
            </div>

            {/* Live Gross Salary Simulator Bar */}
            <div className="bg-slate-900 text-white rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold">Live Calculation Preview</div>
                <div className="text-[12px] text-slate-300 mt-0.5">
                  Change gross monthly salary to preview automatic percentage distribution in <strong className="text-white">{curMeta.code}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[14px] font-semibold text-slate-300">{curMeta.symbol}</span>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={previewGross}
                  onChange={e => setPreviewGross(e.target.value)}
                  className="w-36 px-3 py-1.5 bg-white text-slate-900 text-[15px] font-bold rounded-md tabular-nums focus:outline-none"
                />
                <button type="button" onClick={() => setPreviewGross(country === 'PK' ? '100000' : '30000')} className="px-2 py-1.5 text-[10px] bg-slate-800 hover:bg-slate-700 rounded cursor-pointer tabular-nums">
                  {country === 'PK' ? '100k' : '30k'}
                </button>
                <button type="button" onClick={() => setPreviewGross(country === 'PK' ? '150000' : '40000')} className="px-2 py-1.5 text-[10px] bg-slate-800 hover:bg-slate-700 rounded cursor-pointer tabular-nums">
                  {country === 'PK' ? '150k' : '40k'}
                </button>
              </div>
            </div>

            {/* Components Percentage Table */}
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-[12px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="text-left py-2 px-3">Code</th>
                    <th className="text-left py-2 px-3">Component Label</th>
                    <th className="text-right py-2 px-3 w-28">Allocation (%)</th>
                    <th className="text-right py-2 px-3 w-36">Calculated ({curMeta.symbol})</th>
                    <th className="text-center py-2 px-2">Taxable</th>
                    <th className="w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {liveCalc.items.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        <input
                          value={row.code}
                          onChange={e => updateRow(idx, { code: e.target.value.toUpperCase() })}
                          className="w-20 px-2 py-1 text-[11px] font-mono border border-slate-200 rounded"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          value={row.label}
                          onChange={e => updateRow(idx, { label: e.target.value })}
                          placeholder="e.g. Basic, HRA, DA"
                          className="w-full px-2 py-1 text-[12px] border border-slate-200 rounded"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={row.percent}
                          onChange={e => updateRow(idx, { percent: Number(e.target.value) })}
                          className="w-20 px-2 py-1 text-right text-[12px] font-semibold border border-slate-200 rounded tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums">
                        {formatMoney(row.amount, curMeta.code, { decimals: 2 })}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input type="checkbox" checked={row.taxable} onChange={e => updateRow(idx, { taxable: e.target.checked })} />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button type="button" onClick={() => removeRow(idx)} className="text-slate-300 hover:text-rose-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className={`font-semibold border-t border-slate-300 ${liveCalc.valid ? 'bg-emerald-50/70' : 'bg-rose-50/70'}`}>
                    <td colSpan={2} className="py-2.5 px-3 flex items-center gap-2">
                      {liveCalc.valid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800"><CheckCircle2 className="w-4 h-4" /> Total Allocation Valid</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-800"><AlertCircle className="w-4 h-4" /> Must equal 100.00%</span>
                      )}
                      {liveCalc.roundingDiff !== 0 && (
                        <span className="text-[10px] font-normal text-slate-500">
                          (Rounding reconciled: {liveCalc.roundingDiff > 0 ? '+' : ''}{liveCalc.roundingDiff.toFixed(2)})
                        </span>
                      )}
                    </td>
                    <td className={`py-2.5 px-3 text-right tabular-nums ${liveCalc.valid ? 'text-emerald-800' : 'text-rose-800'}`}>
                      {liveCalc.totalPercent.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-900">
                      {formatMoney(liveCalc.totalAmount, curMeta.code, { decimals: 2 })}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={addRow} className="inline-flex items-center gap-1 text-[12px] font-medium text-blue-700 hover:text-blue-900 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Add Component
              </button>
              <label className="inline-flex items-center gap-2 text-[12px] text-slate-700 cursor-pointer">
                <input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} />
                Set as default structure for {curMeta.country}
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Effective From</label>
                <input type="date" value={effectiveFrom} onChange={e => setEffectiveFrom(e.target.value)} className="w-full px-3 py-1.5 text-[12px] border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Revision / Change Note</label>
                <input value={changeNote} onChange={e => setChangeNote(e.target.value)} placeholder="e.g. Updated Basic/HRA ratio for FY 2026-27" className="w-full px-3 py-1.5 text-[12px] border border-slate-300 rounded-md" />
              </div>
            </div>

            {msg && (
              <div className={`text-[12px] px-3 py-2 rounded-md border ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
                {msg.text}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || !liveCalc.valid}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F172A] hover:bg-slate-800 disabled:opacity-50 text-white text-[12px] font-medium rounded-md cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : (activeId === 'new' ? 'Create Salary Structure' : 'Save New Version')}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Revision History Modal */}
      <Modal open={showRevisions} onClose={() => setShowRevisions(false)} title={`Structure Revision History — ${name}`} size="lg">
        <div className="space-y-3">
          {revisions.length === 0 ? (
            <div className="text-[12px] text-slate-500 text-center py-6">No revision history recorded yet.</div>
          ) : revisions.map(rev => (
            <div key={rev.id} className="border border-slate-200 rounded-md p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-slate-900">Version {rev.version} · Effective {formatDate(rev.effective_from)}</span>
                <span className="text-[11px] text-slate-500">by {rev.changed_by} · {formatDate(rev.created_at)}</span>
              </div>
              {rev.change_note && <div className="text-[11px] text-slate-600 mt-1">{rev.change_note}</div>}
              <div className="flex flex-wrap gap-1.5 mt-2">
                {rev.components.map((c: any, idx: number) => (
                  <span key={idx} className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 tabular-nums">
                    {c.label}: {c.percent}%
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      {/* Apply Structure to Employee Modal */}
      <Modal open={applyModal} onClose={() => setApplyModal(false)} title="Assign Structure & Record Salary Revision" size="md">
        <form onSubmit={applyToEmployee} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Employee ({curMeta.country})</label>
            <select required value={applyForm.employee_id} onChange={e => setApplyForm({ ...applyForm, employee_id: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              {employees.map(emp => (
                <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.designation})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Monthly Gross ({curMeta.code})</label>
              <input required type="number" min="1" value={applyForm.monthly_gross_ctc} onChange={e => setApplyForm({ ...applyForm, monthly_gross_ctc: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md tabular-nums" />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Effective From</label>
              <input required type="date" value={applyForm.effective_from} onChange={e => setApplyForm({ ...applyForm, effective_from: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Revision Reason</label>
            <input value={applyForm.revision_reason} onChange={e => setApplyForm({ ...applyForm, revision_reason: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApplyModal(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Apply Revision</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
