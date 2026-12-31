/**
 * Multi-Country Payroll Calculation & Decimal-Safe Percentage Breakup Engine
 * Strictly preserves currency isolation:
 *  - India (IN) runs calculate exclusively in INR (₹)
 *  - Pakistan (PK) runs calculate exclusively in PKR (₨)
 *  - Extensible for future countries via countries.statutory_config_json
 */

function toPaise(amount) {
  return Math.round((Number(amount) || 0) * 100);
}

function fromPaise(paise) {
  return Math.round(paise) / 100;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Validates that percentage allocations sum to exactly 100% (for all included components).
 * Returns { valid, total_percent, message, normalized }
 */
export function validatePercentageStructure(components) {
  if (!Array.isArray(components) || components.length === 0) {
    return { valid: false, total_percent: 0, message: 'At least one salary component is required.', normalized: [] };
  }

  let totalBps = 0; // basis points (1% = 100 bps) for exact decimal-safe sum
  const normalized = [];
  const seenCodes = new Set();

  for (let i = 0; i < components.length; i++) {
    const raw = components[i] || {};
    const label = String(raw.label || '').trim();
    const code = String(raw.code || label.replace(/[^A-Za-z0-9]/g, '_').toUpperCase().slice(0, 12) || `COMP_${i + 1}`).toUpperCase();
    const pct = Number(raw.percent);
    const includeInGross = raw.include_in_gross !== false;

    if (!label) {
      return { valid: false, total_percent: fromPaise(totalBps), message: `Component #${i + 1} is missing a label.`, normalized: [] };
    }
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return { valid: false, total_percent: fromPaise(totalBps), message: `"${label}" percentage must be between 0% and 100%.`, normalized: [] };
    }
    if (seenCodes.has(code)) {
      return { valid: false, total_percent: fromPaise(totalBps), message: `Duplicate component code "${code}".`, normalized: [] };
    }
    seenCodes.add(code);

    const bps = Math.round(pct * 100);
    if (includeInGross) totalBps += bps;

    normalized.push({
      code,
      label,
      percent: bps / 100,
      taxable: raw.taxable !== false,
      include_in_gross: includeInGross,
    });
  }

  const totalPercent = totalBps / 100;
  if (totalBps !== 10000) {
    return {
      valid: false,
      total_percent: totalPercent,
      message: `Included component percentages must equal 100.00% (currently ${totalPercent.toFixed(2)}%).`,
      normalized,
    };
  }

  return { valid: true, total_percent: 100, message: 'Valid 100.00% allocation.', normalized };
}

/**
 * Decimal-safe percentage breakup calculation.
 * Guarantees that the sum of included component amounts equals monthlyGross down to 0.01 precision.
 */
export function computePercentageBreakup(monthlyGross, components) {
  const grossPaise = toPaise(monthlyGross);
  const included = (components || []).filter(c => c.include_in_gross !== false);
  const list = included.length > 0 ? included : (components || []);

  const rawItems = list.map(comp => {
    const pct = Number(comp.percent) || 0;
    const exactPaise = Math.floor((grossPaise * Math.round(pct * 100)) / 10000);
    return {
      code: comp.code,
      label: comp.label,
      percent: round2(pct),
      amountPaise: exactPaise,
      taxable: comp.taxable !== false,
      include_in_gross: true,
    };
  });

  // Reconcile rounding difference cleanly on the last component (typically Other Allowance)
  const allocatedPaise = rawItems.reduce((sum, x) => sum + x.amountPaise, 0);
  const remainderPaise = grossPaise - allocatedPaise;
  if (remainderPaise !== 0 && rawItems.length > 0) {
    rawItems[rawItems.length - 1].amountPaise += remainderPaise;
  }

  const items = rawItems.map(x => ({
    code: x.code,
    label: x.label,
    percent: x.percent,
    amount: fromPaise(x.amountPaise),
    taxable: x.taxable,
  }));

  return {
    monthly_gross: fromPaise(grossPaise),
    total_percent: round2(items.reduce((s, i) => s + i.percent, 0)),
    rounding_adjustment: fromPaise(remainderPaise),
    total_allocated: fromPaise(rawItems.reduce((s, x) => s + x.amountPaise, 0)),
    items,
  };
}

/**
 * Estimate monthly India Income Tax (TDS) under Updated New Tax Regime (FY 2025-26)
 */
function calcIndiaMonthlyTDS(annualTaxableGross) {
  const standardDeduction = 75000;
  const taxable = Math.max(0, annualTaxableGross - standardDeduction);
  if (taxable <= 1200000) return 0;

  let tax = 0;
  const slabs = [
    [400000, 0.0],
    [400000, 0.05],
    [400000, 0.10],
    [400000, 0.15],
    [400000, 0.20],
    [400000, 0.25],
    [Infinity, 0.30],
  ];
  let rem = taxable;
  for (const [band, rate] of slabs) {
    if (rem <= 0) break;
    const chunk = Math.min(rem, band);
    tax += chunk * rate;
    rem -= chunk;
  }
  tax = tax * 1.04;
  return round2(tax / 12);
}

/**
 * Estimate monthly Pakistan FBR Salaried Income Tax (annualised slab estimate, PKR)
 */
function calcPakistanMonthlyIncomeTax(annualTaxableGross) {
  const taxable = Math.max(0, annualTaxableGross);
  let annualTax = 0;

  if (taxable <= 600000) annualTax = 0;
  else if (taxable <= 1200000) annualTax = (taxable - 600000) * 0.05;
  else if (taxable <= 2200000) annualTax = 30000 + (taxable - 1200000) * 0.15;
  else if (taxable <= 3200000) annualTax = 180000 + (taxable - 2200000) * 0.25;
  else if (taxable <= 4100000) annualTax = 430000 + (taxable - 3200000) * 0.30;
  else annualTax = 700000 + (taxable - 4100000) * 0.35;

  return round2(annualTax / 12);
}

/**
 * Calculate a single employee's payroll item for a given period using decimal-safe percentage breakup.
 */
export function calculateEmployeePayroll({
  employee,
  country,
  structureComponents,
  workingDays,
  presentDays,
  paidLeaveDays,
  absentLopDays,
  overtimeHours = 0,
  bonusAmount = 0,
  manualDeduction = 0,
}) {
  const baseMonthlyGross = round2(employee.monthly_gross_ctc);
  const safeWorkingDays = Math.max(1, Number(workingDays) || 22);
  const lopDays = Math.max(0, Number(absentLopDays) || 0);
  const paidDays = Math.max(0, round2(safeWorkingDays - lopDays));
  const prorationFactor = Math.min(1, Math.max(0, paidDays / safeWorkingDays));
  const isContractorLike = ['Contractual', 'Freelance', 'Project-Based'].includes(employee.employment_type);
  const isIntern = employee.employment_type === 'Intern';

  const statutory = country.statutory_config_json
    ? JSON.parse(country.statutory_config_json)
    : {};

  const components = Array.isArray(structureComponents) && structureComponents.length > 0
    ? structureComponents
    : getDefaultComponents(employee.country_code);

  // Decimal-safe percentage breakup strictly summing to monthly_gross_ctc!
  const breakup = computePercentageBreakup(baseMonthlyGross, components);
  const earnings = breakup.items.map(it => ({ ...it }));

  // Overtime (1.5x hourly rate assuming 8h/day)
  const hourlyRate = baseMonthlyGross / (safeWorkingDays * 8);
  const overtimePay = overtimeHours > 0 ? round2(hourlyRate * 1.5 * overtimeHours) : 0;
  if (overtimePay > 0) {
    earnings.push({ code: 'OT', label: `Overtime (${round2(overtimeHours)} hrs)`, percent: 0, amount: overtimePay, taxable: true });
  }

  // Performance / ad-hoc bonus
  const bonus = round2(bonusAmount);
  if (bonus > 0) {
    earnings.push({ code: 'BONUS', label: 'Performance / Variable Bonus', percent: 0, amount: bonus, taxable: true });
  }

  const grossBeforeLop = round2(fromPaise(earnings.reduce((acc, e) => acc + toPaise(e.amount), 0)));
  const lopDeduction = lopDays > 0 ? round2((baseMonthlyGross / safeWorkingDays) * lopDays) : 0;
  const effectiveGross = Math.max(0, round2(grossBeforeLop - lopDeduction));

  // Basic (+ DA when configured) wage base for PF/EPF
  const basicComponent = earnings.find(e => e.code === 'BASIC');
  const daComponent = earnings.find(e => e.code === 'DA');
  const effectiveBasic = round2(((basicComponent?.amount || baseMonthlyGross * 0.5) + (daComponent?.amount || 0)) * prorationFactor);

  const deductions = [];
  const employerContribs = [];

  if (lopDeduction > 0) {
    deductions.push({
      code: 'LOP',
      label: `Loss of Pay (${round2(lopDays)} day${lopDays === 1 ? '' : 's'})`,
      amount: lopDeduction,
      type: 'attendance',
    });
  }

  if (employee.country_code === 'IN') {
    if (!isContractorLike && !isIntern) {
      const epfRate = statutory.epf_employee_rate ?? 0.12;
      const epfCap = statutory.epf_wage_ceiling ?? 15000;
      const epfBase = statutory.epf_capped ? Math.min(effectiveBasic, epfCap) : effectiveBasic;
      const epfEmployee = Math.round(epfBase * epfRate);
      const epfEmployer = Math.round(epfBase * (statutory.epf_employer_rate ?? 0.12));
      deductions.push({ code: 'PF', label: 'PF', amount: epfEmployee, type: 'statutory' });
      if (epfEmployer > 0) {
        employerContribs.push({ code: 'PF_ER', label: 'PF (Employer 12%)', amount: epfEmployer });
      }

      const esiThreshold = statutory.esi_threshold ?? 21000;
      if (baseMonthlyGross <= esiThreshold) {
        const esiEmp = Math.round(effectiveGross * (statutory.esi_employee_rate ?? 0.0075));
        const esiEr = Math.round(effectiveGross * (statutory.esi_employer_rate ?? 0.0325));
        deductions.push({ code: 'ESIC', label: 'ESIC', amount: esiEmp, type: 'statutory' });
        if (esiEr > 0) employerContribs.push({ code: 'ESIC_ER', label: 'ESIC (Employer 3.25%)', amount: esiEr });
      } else {
        deductions.push({ code: 'ESIC', label: 'ESIC', amount: 0, type: 'statutory' });
      }

      const tds = calcIndiaMonthlyTDS(effectiveGross * 12);
      deductions.push({ code: 'TDS', label: 'TDS', amount: Math.round(tds), type: 'tax' });

      if (effectiveGross >= 15000) {
        const pt = statutory.professional_tax_monthly ?? 200;
        if (pt > 0) deductions.push({ code: 'PT', label: 'Professional Tax (PT)', amount: pt, type: 'statutory' });
      }
    } else if (isContractorLike) {
      const tds = Math.round(effectiveGross * 0.10);
      deductions.push({ code: 'TDS', label: 'TDS (Sec 194J - 10%)', amount: tds, type: 'tax' });
    }
  } else if (employee.country_code === 'PK') {
    if (!isContractorLike && !isIntern) {
      const eobiWageBase = statutory.eobi_min_wage ?? 37000;
      const eobiEmp = Math.round(eobiWageBase * (statutory.eobi_employee_rate ?? 0.01));
      const eobiEr = Math.round(eobiWageBase * (statutory.eobi_employer_rate ?? 0.05));
      deductions.push({ code: 'EOBI', label: 'EOBI Contribution', amount: eobiEmp, type: 'statutory' });
      employerContribs.push({ code: 'EOBI_ER', label: 'EOBI (Employer 5%)', amount: eobiEr });

      const pfRate = statutory.pf_employee_rate ?? 0.05;
      if (pfRate > 0) {
        const pfEmp = Math.round(effectiveBasic * pfRate);
        const pfEr = Math.round(effectiveBasic * (statutory.pf_employer_rate ?? 0.05));
        deductions.push({ code: 'PF', label: 'PF', amount: pfEmp, type: 'statutory' });
        employerContribs.push({ code: 'PF_ER', label: `PF Employer (${round2((statutory.pf_employer_rate ?? 0.05) * 100)}%)`, amount: pfEr });
      }

      const medicalComp = earnings.find(e => e.code === 'MED');
      const annualMedicalExempt = Math.min(round2((medicalComp?.amount || 0) * 12), round2(effectiveBasic * 0.10 * 12));
      const annualTaxable = Math.max(0, effectiveGross * 12 - annualMedicalExempt);
      const incomeTax = Math.round(calcPakistanMonthlyIncomeTax(annualTaxable));
      deductions.push({ code: 'FBR_TAX', label: 'Income Tax (FBR)', amount: incomeTax, type: 'tax' });
    } else if (isContractorLike) {
      const wht = Math.round(effectiveGross * 0.09);
      deductions.push({ code: 'WHT', label: 'Withholding Tax (9%)', amount: wht, type: 'tax' });
    }
  } else {
    const genTaxRate = statutory.flat_income_tax_rate ?? 0;
    if (genTaxRate > 0) {
      const tax = Math.round(effectiveGross * genTaxRate);
      deductions.push({ code: 'TAX', label: 'Income Tax', amount: tax, type: 'tax' });
    }
  }

  const manualDed = round2(manualDeduction);
  if (manualDed > 0) {
    deductions.push({ code: 'OTHER_DED', label: 'Other Deductions', amount: manualDed, type: 'manual' });
  }

  const totalDeductionsPaise = deductions.reduce((acc, d) => acc + toPaise(d.amount), 0);
  const netPayPaise = Math.max(0, toPaise(grossBeforeLop) - totalDeductionsPaise);
  const employerContribPaise = employerContribs.reduce((acc, c) => acc + toPaise(c.amount), 0);
  const employerTotalCostPaise = Math.max(0, toPaise(grossBeforeLop) - toPaise(lopDeduction) + employerContribPaise);

  return {
    working_days: safeWorkingDays,
    paid_days: paidDays,
    present_days: round2(presentDays),
    paid_leave_days: round2(paidLeaveDays),
    absent_lop_days: round2(lopDays),
    overtime_hours: round2(overtimeHours),
    bonus_amount: bonus,
    manual_deduction: manualDed,
    earnings,
    deductions,
    employer_contrib: employerContribs,
    gross_earnings: grossBeforeLop,
    total_deductions: fromPaise(totalDeductionsPaise),
    lop_deduction: lopDeduction,
    net_pay: fromPaise(netPayPaise),
    employer_total_cost: fromPaise(employerTotalCostPaise),
  };
}

/**
 * Default percentage-based salary structures matching the master reference payslip layout.
 * All components strictly sum to 100.00%.
 */
export function getDefaultComponents(countryCode) {
  if (countryCode === 'IN') {
    // Matches ARTS TO HEARTS PROJECT India Payroll workbook formulas:
    // Basic 65% + HRA 15% + DA 8% + Medical Allowance 7% + Other Allowance 5% = 100%
    return [
      { code: 'BASIC', label: 'Basic', percent: 65, taxable: true, include_in_gross: true },
      { code: 'HRA', label: 'HRA', percent: 15, taxable: true, include_in_gross: true },
      { code: 'DA', label: 'DA', percent: 8, taxable: true, include_in_gross: true },
      { code: 'MED', label: 'Medical Allowance', percent: 7, taxable: true, include_in_gross: true },
      { code: 'OTHER', label: 'Other Allowance', percent: 5, taxable: true, include_in_gross: true },
    ];
  }
  if (countryCode === 'PK') {
    return [
      { code: 'BASIC', label: 'Basic', percent: 50, taxable: true, include_in_gross: true },
      { code: 'HRA', label: 'HRA', percent: 25, taxable: true, include_in_gross: true },
      { code: 'DA', label: 'DA', percent: 5, taxable: true, include_in_gross: true },
      { code: 'MED', label: 'Medical Allowance', percent: 10, taxable: false, include_in_gross: true },
      { code: 'OTHER', label: 'Other Allowance', percent: 10, taxable: true, include_in_gross: true },
    ];
  }
  return [
    { code: 'BASIC', label: 'Basic', percent: 60, taxable: true, include_in_gross: true },
    { code: 'ALLOW', label: 'Other Allowance', percent: 40, taxable: true, include_in_gross: true },
  ];
}
