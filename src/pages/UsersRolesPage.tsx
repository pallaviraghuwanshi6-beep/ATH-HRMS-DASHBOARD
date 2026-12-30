import React, { useEffect, useState } from 'react';
import { ShieldCheck, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import { CountryBadge } from '../components/CountryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';

export const UsersRolesPage: React.FC = () => {
  const [tab, setTab] = useState<'users' | 'matrix' | 'audit'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [roleMatrix, setRoleMatrix] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ full_name: '', email: '', password: '', role: 'HR_INDIA', country_scope: 'IN' });

  const load = async () => {
    const [u, a] = await Promise.all([
      api('/api/users'),
      api('/api/users/audit-logs'),
    ]);
    setUsers(u.users);
    setRoleMatrix(u.role_matrix);
    setLogs(a.logs);
  };

  useEffect(() => { load(); }, []);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/users', { method: 'POST', body: JSON.stringify(form) });
    setModalOpen(false);
    setForm({ full_name: '', email: '', password: '', role: 'HR_INDIA', country_scope: 'IN' });
    load();
  };

  const toggleActive = async (u: any) => {
    await api(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !u.is_active }) });
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-slate-900 tracking-tight">User & Role Management</h1>
          <p className="text-[12px] text-slate-500 mt-0.5">
            Role-based access control (RBAC), country-level isolation policies, and immutable security audit logs.
          </p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] text-white text-[12px] font-medium rounded-md cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Provision User
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex border-b border-slate-200 px-3">
          {([
            ['users', `System Users (${users.length})`],
            ['matrix', 'RBAC Permission Matrix'],
            ['audit', 'Audit Logs'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`px-4 py-3 text-[12px] font-medium border-b-2 cursor-pointer ${
                tab === id ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'users' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="text-left py-2.5 px-3">User</th>
                  <th className="text-left py-2.5 px-3">Role</th>
                  <th className="text-left py-2.5 px-3">Country Scope</th>
                  <th className="text-left py-2.5 px-3">Last Sign-In</th>
                  <th className="text-left py-2.5 px-3">Status</th>
                  <th className="text-right py-2.5 px-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map(u => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{u.full_name}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700">{u.role_label}</td>
                    <td className="py-2.5 px-3">
                      {u.country_scope === 'ALL' ? (
                        <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-medium text-slate-700">All Countries</span>
                      ) : <CountryBadge code={u.country_scope} />}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{u.last_login_at ? formatRelativeTime(u.last_login_at) : 'Never'}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={u.is_active ? 'Active' : 'Inactive'} /></td>
                    <td className="py-2.5 px-3 text-right">
                      <button onClick={() => toggleActive(u)} className="text-[11px] text-slate-600 hover:text-slate-900 font-medium cursor-pointer">
                        {u.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'matrix' && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {roleMatrix.map(r => (
              <div key={r.role} className="border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-blue-600" /> {r.label}
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">{r.description}</p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {r.permissions.map((p: string) => (
                    <span key={p} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">{p}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'audit' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="text-left py-2.5 px-3">Time</th>
                  <th className="text-left py-2.5 px-3">Actor</th>
                  <th className="text-left py-2.5 px-3">Action</th>
                  <th className="text-left py-2.5 px-3">Entity</th>
                  <th className="text-left py-2.5 px-3">Country</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map(l => (
                  <tr key={l.id}>
                    <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{formatRelativeTime(l.created_at)}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{l.actor_name} <span className="text-[10px] text-slate-400">({l.actor_role})</span></td>
                    <td className="py-2 px-3 font-mono text-[11px] text-blue-700">{l.action}</td>
                    <td className="py-2 px-3 text-slate-600">{l.entity_type} · {l.entity_id || '—'}</td>
                    <td className="py-2 px-3">{l.country_code ? <CountryBadge code={l.country_code} /> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Provision System User" size="md">
        <form onSubmit={createUser} className="space-y-3">
          <input required placeholder="Full Name" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          <input required type="email" placeholder="Work Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          <input required type="password" placeholder="Temporary Password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className="w-full px-3 py-2 text-[12px] border border-slate-300 rounded-md" />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value, country_scope: e.target.value === 'HR_INDIA' ? 'IN' : e.target.value === 'HR_PAKISTAN' ? 'PK' : 'ALL' })} className="px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              <option value="GLOBAL_ADMIN">Global HR Admin</option>
              <option value="HR_INDIA">India HR Manager</option>
              <option value="HR_PAKISTAN">Pakistan HR Manager</option>
              <option value="MANAGER">Department Manager</option>
              <option value="EMPLOYEE">Employee (ESS)</option>
            </select>
            <select value={form.country_scope} onChange={e => setForm({ ...form, country_scope: e.target.value })} className="px-3 py-2 text-[12px] border border-slate-300 rounded-md">
              <option value="ALL">All Countries</option>
              <option value="IN">India Only</option>
              <option value="PK">Pakistan Only</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-1.5 text-[12px] border border-slate-200 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-1.5 text-[12px] bg-[#0F172A] text-white rounded-md cursor-pointer">Create User</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
