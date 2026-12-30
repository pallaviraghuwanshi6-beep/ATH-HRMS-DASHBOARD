import React from 'react';
import { cn } from '../lib/format';

const STYLES: Record<string, string> = {
  // Positive / Completed / Approved
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Present: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Disbursed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',

  // Info / Remote / Calculated
  Remote: 'bg-blue-50 text-blue-800 border-blue-200',
  Calculated: 'bg-blue-50 text-blue-800 border-blue-200',
  'On Leave': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Holiday: 'bg-slate-100 text-slate-700 border-slate-200',

  // Warning / Pending
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'Pending Approval': 'bg-amber-50 text-amber-800 border-amber-200',
  'Pending Verification': 'bg-amber-50 text-amber-800 border-amber-200',
  'On Probation': 'bg-amber-50 text-amber-800 border-amber-200',
  Late: 'bg-amber-50 text-amber-800 border-amber-200',
  'Half Day': 'bg-orange-50 text-orange-800 border-orange-200',
  Draft: 'bg-slate-100 text-slate-700 border-slate-200',

  // Negative / Missing / Rejected
  Absent: 'bg-rose-50 text-rose-800 border-rose-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  Missing: 'bg-rose-50 text-rose-800 border-rose-200',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  Terminated: 'bg-rose-50 text-rose-800 border-rose-200',
};

const DOTS: Record<string, string> = {
  Active: 'bg-emerald-600',
  Present: 'bg-emerald-600',
  Approved: 'bg-emerald-600',
  Disbursed: 'bg-emerald-600',
  Paid: 'bg-emerald-600',
  Verified: 'bg-emerald-600',
  Remote: 'bg-blue-600',
  Calculated: 'bg-blue-600',
  'On Leave': 'bg-indigo-600',
  Pending: 'bg-amber-500',
  'Pending Approval': 'bg-amber-500',
  'Pending Verification': 'bg-amber-500',
  'On Probation': 'bg-amber-500',
  Late: 'bg-amber-500',
  'Half Day': 'bg-orange-500',
  Absent: 'bg-rose-600',
  Rejected: 'bg-rose-600',
  Missing: 'bg-rose-500',
};

export const StatusBadge: React.FC<{ status: string; className?: string }> = ({ status, className }) => {
  const style = STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  const dot = DOTS[status] || 'bg-slate-400';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 border rounded-[5px] whitespace-nowrap',
        style,
        className
      )}
    >
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dot)} />
      {status}
    </span>
  );
};
