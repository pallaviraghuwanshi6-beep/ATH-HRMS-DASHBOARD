import React from 'react';
import { cn } from '../lib/format';

interface KpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  accent?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  onClick?: () => void;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  sublabel,
  icon,
  accent = 'default',
  onClick,
}) => {
  const iconTone = {
    default: 'bg-slate-100 text-slate-600',
    success: 'bg-emerald-50 text-emerald-700',
    warning: 'bg-amber-50 text-amber-700',
    danger: 'bg-rose-50 text-rose-700',
    info: 'bg-blue-50 text-blue-700',
  }[accent];

  return (
    <div
      onClick={onClick}
      className={cn(
        'bg-white border border-slate-200/90 rounded-lg p-4 transition-colors',
        onClick && 'cursor-pointer hover:border-slate-300 hover:bg-slate-50/40'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-[12px] font-medium text-slate-500 leading-snug">{label}</div>
        {icon && <div className={cn('p-1.5 rounded-md shrink-0', iconTone)}>{icon}</div>}
      </div>
      <div className="mt-2 text-[22px] font-semibold text-slate-900 tracking-tight tabular-nums leading-tight">
        {value}
      </div>
      {sublabel && (
        <div className="mt-1 text-[11px] text-slate-500 truncate">{sublabel}</div>
      )}
    </div>
  );
};
