import React from 'react';
import { cn } from '../lib/format';

export const CountryBadge: React.FC<{ code: string; showCurrency?: boolean; size?: 'sm' | 'md' }> = ({
  code,
  showCurrency = false,
  size = 'sm',
}) => {
  const c = (code || '').toUpperCase();
  const isIN = c === 'IN';
  const isPK = c === 'PK';
  const label = isIN ? 'India' : isPK ? 'Pakistan' : c;
  const currency = isIN ? 'INR ₹' : isPK ? 'PKR ₨' : '';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-medium border rounded-[5px] whitespace-nowrap tracking-tight',
        size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-[12px] px-2.5 py-1',
        isIN && 'bg-[#F0FDFA] text-[#115E59] border-[#CCFBF1]',
        isPK && 'bg-[#EFF6FF] text-[#1E3A8A] border-[#DBEAFE]',
        !isIN && !isPK && 'bg-slate-50 text-slate-700 border-slate-200'
      )}
    >
      <span
        className={cn(
          'inline-block rounded-full',
          size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2',
          isIN ? 'bg-[#0F766E]' : isPK ? 'bg-[#1D4ED8]' : 'bg-slate-500'
        )}
      />
      <span>{label}</span>
      {showCurrency && currency && <span className="text-[10px] opacity-75 font-semibold">{currency}</span>}
    </span>
  );
};

export const Avatar: React.FC<{ initials: string; color?: string; size?: 'sm' | 'md' | 'lg' }> = ({
  initials,
  color = '#1E3A5F',
  size = 'md',
}) => {
  const dims = size === 'sm' ? 'w-7 h-7 text-[11px]' : size === 'lg' ? 'w-12 h-12 text-[16px]' : 'w-8 h-8 text-[11px]';
  return (
    <div
      className={cn('rounded-md flex items-center justify-center font-semibold text-white shrink-0 select-none', dims)}
      style={{ backgroundColor: color }}
    >
      {initials}
    </div>
  );
};
