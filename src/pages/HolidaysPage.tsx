import React, { useEffect, useState } from 'react';
import { Plus, Trash2, CalendarDays } from 'lucide-react';
import { api } from '../lib/api';
import { AuthUser, BootstrapData } from '../types';
import { formatDate } from '../lib/format';
import { CountryBadge } from '../components/CountryBadge';
import { Modal } from '../components/Modal';

export const HolidaysPage: React.FC<{ user: AuthUser; bootstrap: BootstrapData; selectedCountry: string }> = ({
  user, bootstrap, selectedCountry,
}) => {
  const [year, setYear] = useState(String(bootstrap.organization.current_period_year));
  const [holidays, setHolidays] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    country_code: selectedCountry !== 'ALL' ? selectedCountry : (user.country_scope !== 'ALL' ? user.country_scope : 'IN'),
    name: '', holiday_date: `${bootstrap.organization.current_period_year}-01-01`,
    holiday_type: 'National', region: 'National', is_optional: false, description: '',
  });
  const canEdit = ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN'].includes(user.role);

  const load = async () => {
    const res = await api(`/api/holidays?country=${selectedCountry}&year=${year}`);
    setHolidays(res.holidays);
  };

  useEffect(() => { load(); }, [selectedCountry, year]);

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/holidays', { method: 'POST', body: JSON.stringify(form) });
    setModalOpen(false);
    setForm({ ...form, name: '', description: '' });
    load();
  };

  const remove = async (id: number) => {
    await api(`/api/holidays/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Holiday Calendar</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Separate national, religious, and regional holiday schedules for India and Pakistan payroll calendars.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select value={year} onChange={e => setYear(e.target.value)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
            <option value="2026">2026</option>
            <option value="2027">2027</option>
            <option value="ALL">All Years</option>
          </select>
          {canEdit && (
            <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-[12px] font-medium rounded-md cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add Holiday
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {holidays.map(h => {
          const dt = new Date(h.holiday_date + 'T00:00:00');
          const monthShort = dt.toLocaleString('en-US', { month: 'short' }).toUpperCase();
          const dayNum = dt.getDate();
          const weekday = dt.toLocaleString('en-US', { weekday: 'long' });
          return (
            <div key={h.id} className="bg-white border border-slate-200 rounded-lg p-4 flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-md bg-slate-100 border border-slate-200 flex flex-col items-center justify-center shrink-0">
                <span className="text-[9px] font-bold text-slate-500 tracking-wider">{monthShort}</span>
                <span className="text-[18px] font-bold text-slate-900 leading-none tabular-nums">{dayNum}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[13px] font-semibold text-slate-900 leading-snug">{h.name}</div>
                  {canEdit && (
                    <button onClick={() => remove(h.id)} className="text-slate-300 hover:text-rose-600 cursor-pointer" title="Remove holiday">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{weekday} · {formatDate(h.holiday_date)}</div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <CountryBadge code={h.country_code} />
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">{h.holiday_type}</span>
                  {Boolean(h.is_optional) && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">Optional</span>
                  )}
                </div>
                {h.description && <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">{h.description}</p>}
              </div>
            </div>
          );
        })}
        {holidays.length === 0 && (
          <div className="col-span-full bg-white border border-slate-200 rounded-lg py-12 text-center text-[13px] text-slate-500">
            <CalendarDays className="w-6 h-6 mx-auto mb-2 text-slate-300" />
            No holidays configured for the selected year and country.
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Official Holiday" size="md">
        <form onSubmit={addHoliday} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Country</label>
              <select value={form.country_code} disabled={user.country_scope !== 'ALL'} onChange={e => setForm({ ...form, country_code: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
                {bootstrap.countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Date</label>
              <input required type="date" value={form.holiday_date} onChange={e => setForm({ ...form, holiday_date: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Holiday Name *</label>
            <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" placeholder="e.g. Founders Day" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Type</label>
              <select value={form.holiday_type} onChange={e => setForm({ ...form, holiday_type: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md">
                <option>National</option><option>Gazetted</option><option>Festival</option><option>Religious</option><option>Regional</option><option>Optional</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Region</label>
              <input value={form.region} onChange={e => setForm({ ...form, region: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-[12px] text-slate-700 cursor-pointer">
            <input type="checkbox" checked={form.is_optional} onChange={e => setForm({ ...form, is_optional: e.target.checked })} />
            Optional / Restricted Holiday (does not reduce mandatory working days)
          </label>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Description</label>
            <input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Save Holiday</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
