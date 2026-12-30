import React from 'react';
import { amountInWords, formatMoney, getCurrencyMeta } from '../lib/format';
import { OFFICIAL_BRANDING } from '../config/branding';
import { CompanyLogo } from './CompanyLogo';

/**
 * Official Master-Reference Salary Slip Template
 * Structurally replicates the organisation's uploaded master payslip layout:
 *  - Centered logo, legal entity name & registered address
 *  - Full-width dark-navy "SALARY SLIP" heading bar
 *  - Navy-bordered 4-column "EMPLOYEE DETAILS" table
 *  - Two-column "EARNINGS" & "DEDUCTIONS" table with .00 precision & dash/zero setting
 *  - Dark-navy "NET SALARY" bar + "Amount in Words" row (Indian / Pakistani numbering)
 *  - 3-column Signature & Status table (Employee Signature | Remark | Authorized Signatory)
 *  - Subtle centered computer-generated disclaimer footer
 */
export const PayslipDocument: React.FC<{ payslip: any; pageBreak?: boolean }> = ({ payslip, pageBreak = false }) => {
  if (!payslip) return null;

  const earnings: any[] = payslip.earnings || [];
  const deductions: any[] = payslip.deductions || [];
  const minRows = 5;
  const maxRows = Math.max(minRows, earnings.length, deductions.length);
  const cur = payslip.currency_code;
  const curMeta = getCurrencyMeta(cur);
  const zeroMode = payslip.payslip_zero_display === 'zero' ? 'zero' : 'dash';

  const monthName = new Date(payslip.period_year, payslip.period_month - 1, 1).toLocaleString('en-US', { month: 'long' });
  const payPeriodShort = new Date(payslip.period_year, payslip.period_month - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' });

  const formatAmt = (val: number | undefined | null, isDeduction = false) => {
    const n = Number(val) || 0;
    if (isDeduction && n === 0) {
      return zeroMode === 'zero' ? `${curMeta.symbol}0.00` : '-';
    }
    return formatMoney(n, cur, { decimals: 2 });
  };

  const totalDeductionsDisplay =
    Number(payslip.total_deductions) === 0 && zeroMode === 'dash'
      ? '-'
      : formatMoney(payslip.total_deductions, cur, { decimals: 2 });

  const statusTone =
    payslip.payment_status === 'Paid'
      ? 'text-[#0F172A]'
      : payslip.payment_status === 'On Hold'
      ? 'text-amber-700'
      : payslip.payment_status === 'Failed'
      ? 'text-rose-700'
      : 'text-slate-600';

  return (
    <div
      className={`print-only-root bg-white text-[#111827] max-w-[780px] mx-auto px-6 py-7 border border-slate-200 shadow-xs ${
        pageBreak ? 'payslip-page-break' : ''
      }`}
      style={{ fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif" }}
    >
      {/* A. Organisation Header (Centered — Exact Master Reference Branding) */}
      <div className="text-center pb-4">
        <div className="flex justify-center mb-2">
          <CompanyLogo
            src={payslip.logo_data_url || OFFICIAL_BRANDING.logoUrl}
            alt={OFFICIAL_BRANDING.companyName}
            size="payslip"
          />
        </div>
        <div className="text-[13.5px] font-bold uppercase tracking-[0.02em] text-[#111827]">
          {OFFICIAL_BRANDING.companyName}
        </div>
        <div className="text-[11px] font-semibold text-[#1F2937] mt-0.5 max-w-2xl mx-auto leading-snug">
          {payslip.entity_address || OFFICIAL_BRANDING.registeredAddress}
        </div>
      </div>

      {/* B. Main Payslip Heading (Dark Navy Bar) */}
      <div className="bg-[#1B365D] text-white text-center py-2.5 px-4 font-bold text-[16px] tracking-[0.12em] uppercase border border-[#1B365D]">
        SALARY SLIP
      </div>

      {/* C. Employee Details Section */}
      <table className="w-full mt-2.5 border-collapse border border-[#1B365D] text-[12px] table-fixed">
        <thead>
          <tr>
            <th colSpan={4} className="bg-[#DDE6F0] text-[#1B365D] text-left py-1.5 px-2.5 text-[11px] font-bold uppercase tracking-wider border-b border-[#1B365D]">
              EMPLOYEE DETAILS
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-[#9FB1C8]">
            <td className="py-1.5 px-2.5 font-bold text-[#111827] w-[19%] border-r border-[#9FB1C8]">Employee Name</td>
            <td className="py-1.5 px-2.5 text-[#1F2937] w-[36%] border-r border-[#1B365D] break-words">{payslip.full_name}</td>
            <td className="py-1.5 px-2.5 font-bold text-[#111827] w-[16%] border-r border-[#9FB1C8]">Month</td>
            <td className="py-1.5 px-2.5 text-[#1F2937] w-[29%]">{monthName}</td>
          </tr>
          <tr className="border-b border-[#9FB1C8]">
            <td className="py-1.5 px-2.5 font-bold text-[#111827] border-r border-[#9FB1C8]">Designation</td>
            <td className="py-1.5 px-2.5 text-[#1F2937] border-r border-[#1B365D] break-words">{payslip.designation}</td>
            <td className="py-1.5 px-2.5 font-bold text-[#111827] border-r border-[#9FB1C8]">Year</td>
            <td className="py-1.5 px-2.5 text-[#1F2937] tabular-nums">{payslip.period_year}</td>
          </tr>
          <tr className="border-b border-[#9FB1C8]">
            <td className="py-1.5 px-2.5 font-bold text-[#111827] border-r border-[#9FB1C8]">Department</td>
            <td className="py-1.5 px-2.5 text-[#1F2937] border-r border-[#1B365D] break-words">{payslip.department_name}</td>
            <td className="py-1.5 px-2.5 font-bold text-[#111827] border-r border-[#9FB1C8]">Pay Period</td>
            <td className="py-1.5 px-2.5 text-[#1F2937]">{payPeriodShort}</td>
          </tr>
          <tr>
            <td className="py-1.5 px-2.5 font-bold text-[#111827] border-r border-[#9FB1C8]">Paid Days</td>
            <td className="py-1.5 px-2.5 text-[#1F2937] border-r border-[#1B365D] tabular-nums">{payslip.paid_days}</td>
            <td className="py-1.5 px-2.5 font-bold text-[#111827] border-r border-[#9FB1C8]">Working Days</td>
            <td className="py-1.5 px-2.5 text-[#1F2937] tabular-nums">{payslip.working_days}</td>
          </tr>
        </tbody>
      </table>

      {/* D. Earnings and Deductions Two-Column Table */}
      <table className="w-full mt-4 border-collapse border border-[#1B365D] text-[12px] table-fixed">
        <thead>
          <tr className="bg-[#DDE6F0] text-[#111827] text-[11px] font-bold uppercase tracking-wide border-b border-[#1B365D]">
            <th className="text-left py-2 px-2.5 w-[31%] border-r border-[#9FB1C8]">EARNINGS</th>
            <th className="text-right py-2 px-2.5 w-[19%] border-r border-[#1B365D]">AMOUNT ({curMeta.symbol})</th>
            <th className="text-left py-2 px-2.5 w-[31%] border-r border-[#9FB1C8]">DEDUCTIONS</th>
            <th className="text-right py-2 px-2.5 w-[19%]">AMOUNT ({curMeta.symbol})</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: maxRows }).map((_, idx) => {
            const e = earnings[idx];
            const d = deductions[idx];
            return (
              <tr key={idx} className="border-b border-[#C5D1E0] h-[29px]">
                <td className="py-1.5 px-2.5 text-[#111827] border-r border-[#9FB1C8] break-words">
                  {e ? (
                    <span>
                      {e.label}
                      {e.percent > 0 && <span className="text-[10px] text-[#64748B] ml-1">({e.percent}%)</span>}
                    </span>
                  ) : ''}
                </td>
                <td className="py-1.5 px-2.5 text-right tabular-nums text-[#111827] border-r border-[#1B365D] whitespace-nowrap">
                  {e ? formatAmt(e.amount, false) : ''}
                </td>
                <td className="py-1.5 px-2.5 text-[#111827] border-r border-[#9FB1C8] break-words">
                  {d ? d.label : ''}
                </td>
                <td className="py-1.5 px-2.5 text-right tabular-nums text-[#111827] whitespace-nowrap">
                  {d ? formatAmt(d.amount, true) : (idx < minRows ? (zeroMode === 'zero' ? `${curMeta.symbol}0.00` : '-') : '')}
                </td>
              </tr>
            );
          })}
          {/* Totals Row */}
          <tr className="bg-[#DDE6F0] font-bold text-[#111827] border-t border-[#1B365D]">
            <td className="py-2 px-2.5 border-r border-[#9FB1C8]">Gross Salary</td>
            <td className="py-2 px-2.5 text-right tabular-nums border-r border-[#1B365D] whitespace-nowrap">
              {formatMoney(payslip.gross_earnings, cur, { decimals: 2 })}
            </td>
            <td className="py-2 px-2.5 border-r border-[#9FB1C8]">Total Deduction</td>
            <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap">
              {totalDeductionsDisplay}
            </td>
          </tr>
        </tbody>
      </table>

      {/* E. Net Salary & Amount in Words */}
      <div className="mt-4 border border-[#1B365D]">
        <div className="bg-[#1B365D] text-white px-3 py-2.5 flex items-center justify-between gap-4">
          <span className="text-[14px] font-bold uppercase tracking-wider">NET SALARY</span>
          <span className="text-[18px] font-bold tabular-nums whitespace-nowrap">
            {formatMoney(payslip.net_pay, cur, { decimals: 2 })}
          </span>
        </div>
        <div className="flex border-t border-[#1B365D] text-[12px]">
          <div className="w-[28%] py-2.5 px-3 font-bold text-[#111827] border-r border-[#9FB1C8] bg-white shrink-0">
            Amount in Words
          </div>
          <div className="flex-1 py-2.5 px-3 text-center italic font-semibold text-[#1B365D] bg-[#F8FAFC] break-words">
            {amountInWords(payslip.net_pay, cur)}
          </div>
        </div>
      </div>

      {/* F & G. Signature & Payment Status 3-Column Table */}
      <table className="w-full mt-6 border-collapse border border-[#9FB1C8] text-[12px] table-fixed">
        <tbody>
          <tr className="h-[68px]">
            <td className="w-1/3 border-r border-[#9FB1C8] align-bottom text-center pb-2 px-2" />
            <td className="w-1/3 border-r border-[#9FB1C8] align-middle text-center px-2">
              <div className={`text-[13px] font-bold ${statusTone}`}>
                {payslip.payment_status || 'Pending'}
              </div>
              {payslip.payment_remark && (
                <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">{payslip.payment_remark}</div>
              )}
            </td>
            <td className="w-1/3 align-middle text-center px-2 py-1.5">
              {payslip.signatory_image_url ? (
                <img
                  src={payslip.signatory_image_url}
                  alt="Authorized Signatory"
                  className="max-h-11 mx-auto object-contain"
                />
              ) : payslip.signatory_name ? (
                <div className="pt-3">
                  <div className="text-[11px] font-semibold text-[#1B365D]">{payslip.signatory_name}</div>
                  {payslip.signatory_title && (
                    <div className="text-[9.5px] text-slate-500 leading-tight">{payslip.signatory_title}</div>
                  )}
                </div>
              ) : (
                <div className="h-8" />
              )}
            </td>
          </tr>
          <tr className="bg-[#EEF3F8] border-t border-[#9FB1C8] text-[11px] font-bold text-[#111827]">
            <td className="py-1.5 px-2 text-center border-r border-[#9FB1C8]">Employee Signature</td>
            <td className="py-1.5 px-2 text-center border-r border-[#9FB1C8]">Remark</td>
            <td className="py-1.5 px-2 text-center">Authorized Signatory</td>
          </tr>
        </tbody>
      </table>

      {/* H. Subtle Centered Footer Disclaimer (without spreadsheet instructions) */}
      <div className="mt-5 text-center text-[10.5px] italic text-[#64748B]">
        This is a computer-generated salary slip and does not require a physical signature to be valid.
      </div>
    </div>
  );
};
