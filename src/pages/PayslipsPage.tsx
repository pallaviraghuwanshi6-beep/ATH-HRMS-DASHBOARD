import React, { useEffect, useState } from 'react';
import { Search, FileText, Printer, RefreshCw, History, Layers } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatPeriod } from '../lib/format';
import { Avatar, CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { PayslipDocument } from '../components/PayslipDocument';

export const PayslipsPage: React.FC<{ selectedCountry: string }> = ({ selectedCountry }) => {
  const [payslips, setPayslips] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [previewList, setPreviewList] = useState<any[] | null>(null);
  const [versionsModal, setVersionsModal] = useState<{ item: any; versions: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ country: selectedCountry, search, payment_status: statusFilter });
      if (monthFilter) {
        const [y, m] = monthFilter.split('-');
        qs.set('period_year', y);
        qs.set('period_month', m);
      }
      const res = await api(`/api/payslips?${qs}`);
      setPayslips(res.payslips);
      setSelectedIds([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [selectedCountry, search, monthFilter, statusFilter]);

  const openSingle = async (id: number) => {
    const res = await api(`/api/payslips/${id}`);
    setPreviewList([res.payslip]);
  };

  const regenerate = async (id: number) => {
    setBusy(true);
    try {
      const res = await api(`/api/payslips/${id}/generate`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Authorized regeneration from Payslips repository' }),
      });
      setPreviewList([res.payslip]);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const openVersions = async (ps: any) => {
    const res = await api(`/api/payslips/${ps.id}/versions`);
    setVersionsModal({ item: ps, versions: res.versions });
  };

  const bulkPrint = async () => {
    if (selectedIds.length === 0) return;
    setBusy(true);
    try {
      await api('/api/payslips/bulk-generate', {
        method: 'POST',
        body: JSON.stringify({ item_ids: selectedIds, reason: 'Bulk PDF export batch' }),
      });
      const res = await api('/api/payslips/bulk-preview', {
        method: 'POST',
        body: JSON.stringify({ item_ids: selectedIds }),
      });
      setPreviewList(res.payslips);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: number) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">Payslips Repository</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Official master-template salary slips with version history, authorized regeneration, and bulk A4 PDF printing.
          </p>
        </div>
        {selectedIds.length > 0 && (
          <button
            disabled={busy}
            onClick={bulkPrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1B365D] hover:bg-[#152a49] text-white text-[12px] font-medium rounded-md cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" /> Bulk Generate & Print ({selectedIds.length})
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search employee name or payroll run..."
            className="w-full pl-8 pr-3 py-1.5 text-[12px] border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
          />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md bg-white">
          <option value="ALL">All Payment Statuses</option>
          <option value="Paid">Paid</option>
          <option value="Pending">Pending</option>
          <option value="On Hold">On Hold</option>
          <option value="Failed">Failed</option>
        </select>
        <input
          type="month"
          value={monthFilter}
          onChange={e => setMonthFilter(e.target.value)}
          className="px-2.5 py-1.5 text-[12px] border border-slate-200 rounded-md"
        />
        {monthFilter && (
          <button onClick={() => setMonthFilter('')} className="text-[12px] text-slate-500 hover:text-slate-800 cursor-pointer">
            Clear period
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3 w-9">
                  <input
                    type="checkbox"
                    checked={payslips.length > 0 && selectedIds.length === Math.min(payslips.length, 80)}
                    onChange={e => setSelectedIds(e.target.checked ? payslips.slice(0, 80).map(p => p.id) : [])}
                  />
                </th>
                <th className="text-left py-2.5 px-3 font-semibold">Employee</th>
                <th className="text-left py-2.5 px-3 font-semibold">Country</th>
                <th className="text-left py-2.5 px-3 font-semibold">Period</th>
                <th className="text-right py-2.5 px-3 font-semibold">Gross</th>
                <th className="text-right py-2.5 px-3 font-semibold">Deductions</th>
                <th className="text-right py-2.5 px-3 font-semibold">Net Pay</th>
                <th className="text-left py-2.5 px-3 font-semibold">Status</th>
                <th className="text-center py-2.5 px-2 font-semibold">Ver.</th>
                <th className="text-right py-2.5 px-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={10} className="py-10 text-center text-slate-500">Loading payslips...</td></tr>
              ) : payslips.length === 0 ? (
                <tr><td colSpan={10} className="py-10 text-center text-slate-500">No payslips found.</td></tr>
              ) : payslips.slice(0, 80).map(ps => (
                <tr key={ps.id} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-3">
                    <input type="checkbox" checked={selectedIds.includes(ps.id)} onChange={() => toggle(ps.id)} />
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar initials={ps.avatar_initials} color={ps.avatar_color} size="sm" />
                      <div>
                        <div className="font-medium text-slate-900">{ps.full_name}</div>
                        <div className="text-[11px] text-slate-500">{ps.department_name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3"><CountryBadge code={ps.country_code} showCurrency /></td>
                  <td className="py-2.5 px-3 font-medium text-slate-800">{formatPeriod(ps.period_year, ps.period_month, false)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatMoney(ps.gross_earnings, ps.currency_code, { decimals: 2 })}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-rose-700">{formatMoney(ps.total_deductions, ps.currency_code, { decimals: 2 })}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatMoney(ps.net_pay, ps.currency_code, { decimals: 2 })}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={ps.payment_status} /></td>
                  <td className="py-2.5 px-2 text-center">
                    <button onClick={() => openVersions(ps)} className="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-700 cursor-pointer">
                      v{ps.payslip_version || 1}
                    </button>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button onClick={() => openSingle(ps.id)} className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium cursor-pointer">
                        <FileText className="w-3.5 h-3.5" /> View
                      </button>
                      <button onClick={() => regenerate(ps.id)} title="Regenerate version" className="text-slate-400 hover:text-slate-800 cursor-pointer">
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Single or Bulk A4 Payslip Preview Modal */}
      <Modal
        open={Boolean(previewList)}
        onClose={() => setPreviewList(null)}
        title={previewList && previewList.length > 1 ? `Bulk Payslips Preview (${previewList.length} pages)` : 'Official Salary Slip'}
        size="xl"
        footer={
          <>
            <button onClick={() => setPreviewList(null)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md cursor-pointer">Close</button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] bg-[#1B365D] hover:bg-[#142a49] text-white rounded-md cursor-pointer">
              <Printer className="w-3.5 h-3.5" /> Print / Save as PDF
            </button>
          </>
        }
      >
        <div className="space-y-6">
          {previewList?.map((p, idx) => (
            <PayslipDocument key={`${p.id}-${idx}`} payslip={p} pageBreak={idx < previewList.length - 1} />
          ))}
        </div>
      </Modal>

      {/* Version History Modal */}
      <Modal
        open={Boolean(versionsModal)}
        onClose={() => setVersionsModal(null)}
        title={`Payslip Version History — ${versionsModal?.item.full_name || ''}`}
        size="md"
      >
        <div className="space-y-2.5">
          {!versionsModal?.versions?.length ? (
            <div className="text-[12px] text-slate-500 text-center py-6">
              <History className="w-5 h-5 mx-auto mb-1 text-slate-300" />
              No version snapshots archived yet. Click the refresh icon to generate an immutable version snapshot.
            </div>
          ) : versionsModal.versions.map(v => (
            <div key={v.id} className="border border-slate-200 rounded-md p-3 flex items-center justify-between gap-2 text-[12px]">
              <div>
                <div className="font-semibold text-slate-900">Version {v.version}</div>
                <div className="text-[11px] text-slate-500">{v.reason}</div>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div>{v.generated_by}</div>
                <div>{formatDate(v.generated_at)}</div>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
};
