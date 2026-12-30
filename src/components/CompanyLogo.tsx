import React from 'react';
import { OFFICIAL_BRANDING } from '../config/branding';
import { cn } from '../lib/format';

interface CompanyLogoProps {
  /** Optional custom uploaded logo URL; defaults to the official extracted PDF logo asset. */
  src?: string | null;
  /** Alt text defaults to the exact legal entity name. */
  alt?: string;
  /** Visual height preset while strictly preserving original aspect ratio (1883:531). */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'payslip';
  /** Place inside a crisp white surface when rendered over dark backgrounds (never recolors logo). */
  onDark?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CompanyLogoProps['size']>, string> = {
  xs: 'h-6',
  sm: 'h-8',
  md: 'h-9',
  lg: 'h-12',
  payslip: 'h-[58px]',
};

/**
 * Renders the ORIGINAL Arts to Hearts Project logo extracted directly from
 * "July 2026 PaySlip Muskan.pdf". Aspect ratio is always strictly preserved.
 */
export const CompanyLogo: React.FC<CompanyLogoProps> = ({
  src,
  alt = OFFICIAL_BRANDING.companyName,
  size = 'md',
  onDark = false,
  className,
}) => {
  const logoSrc = src || OFFICIAL_BRANDING.logoUrl;
  const imgEl = (
    <img
      src={logoSrc}
      alt={alt}
      className={cn(
        SIZE_CLASSES[size],
        'w-auto max-w-full object-contain block select-none',
        !onDark && className
      )}
      draggable={false}
    />
  );

  if (onDark) {
    return (
      <div className={cn('inline-flex items-center justify-center bg-white rounded-md px-2.5 py-1.5 shrink-0', className)}>
        {imgEl}
      </div>
    );
  }

  return imgEl;
};
