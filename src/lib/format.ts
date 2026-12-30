/**
 * Strict Multi-Country Currency & Date Formatting Helpers
 * Never mixes INR and PKR values.
 */

export function getCurrencyMeta(countryOrCurrency?: string) {
  const code = String(countryOrCurrency || 'INR').toUpperCase();
  if (code === 'PK' || code === 'PKR') {
    return { code: 'PKR', symbol: '₨', locale: 'en-PK', country: 'Pakistan', flag: 'PK' };
  }
  if (code === 'IN' || code === 'INR') {
    return { code: 'INR', symbol: '₹', locale: 'en-IN', country: 'India', flag: 'IN' };
  }
  if (code === 'USD') {
    return { code: 'USD', symbol: '$', locale: 'en-US', country: 'US', flag: 'US' };
  }
  return { code, symbol: code + ' ', locale: 'en-US', country: code, flag: code };
}

export function formatMoney(
  amount: number | null | undefined,
  currencyCode: string,
  opts: { showCode?: boolean; compact?: boolean; decimals?: number } = {}
) {
  if (amount == null || Number.isNaN(Number(amount))) return '—';
  const meta = getCurrencyMeta(currencyCode);
  const val = opts.decimals != null ? Number(amount) : Math.round(Number(amount));

  if (opts.compact) {
    if (meta.code === 'INR') {
      if (Math.abs(val) >= 10000000) return `${meta.symbol}${(val / 10000000).toFixed(2)} Cr`;
      if (Math.abs(val) >= 100000) return `${meta.symbol}${(val / 100000).toFixed(2)} L`;
      if (Math.abs(val) >= 1000) return `${meta.symbol}${(val / 1000).toFixed(1)}k`;
    } else {
      if (Math.abs(val) >= 1000000) return `${meta.symbol}${(val / 1000000).toFixed(2)}M`;
      if (Math.abs(val) >= 1000) return `${meta.symbol}${(val / 1000).toFixed(0)}k`;
    }
  }

  const dec = opts.decimals ?? 0;
  const formatted = new Intl.NumberFormat(meta.locale, {
    maximumFractionDigits: dec,
    minimumFractionDigits: dec,
  }).format(val);

  if (opts.showCode) {
    return `${meta.code} ${meta.symbol}${formatted}`;
  }
  return `${meta.symbol}${formatted}`;
}

export function formatPeriod(year: number, month: number, long = true) {
  const dt = new Date(year, month - 1, 1);
  return dt.toLocaleString('en-US', { month: long ? 'long' : 'short', year: 'numeric' });
}

export function formatDate(iso?: string | null) {
  if (!iso) return '—';
  const datePart = iso.slice(0, 10);
  const dt = new Date(datePart + 'T00:00:00');
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatRelativeTime(iso?: string | null) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

// Net pay in words (Indian numbering for INR, International for PKR/others)
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function under1000(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`;
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' + under1000(n % 100) : ''}`;
}

export function amountInWords(amount: number, currencyCode: string): string {
  const n = Math.floor(Math.abs(amount));
  if (n === 0) return 'Zero Only';
  const cur = currencyCode.toUpperCase();
  const label = cur === 'INR' ? 'Indian Rupees' : (cur === 'PKR' ? 'Pakistani Rupees' : cur);

  let words = '';
  if (cur === 'INR') {
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;
    if (crore) words += `${under1000(crore)} Crore `;
    if (lakh) words += `${under1000(lakh)} Lakh `;
    if (thousand) words += `${under1000(thousand)} Thousand `;
    if (rest) words += under1000(rest);
  } else {
    const million = Math.floor(n / 1000000);
    const thousand = Math.floor((n % 1000000) / 1000);
    const rest = n % 1000;
    if (million) words += `${under1000(million)} Million `;
    if (thousand) words += `${under1000(thousand)} Thousand `;
    if (rest) words += under1000(rest);
  }
  return `${label} ${words.trim()} Only`;
}

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}
