import { db, initSchema } from './db.js';
import { hashPassword, ROLES } from './auth.js';
import { getDefaultComponents } from './payrollEngine.js';
import { OFFICIAL_BRANDING } from './branding.js';

/**
 * Clean production baseline seed for ARTS TO HEARTS PROJECT (OPC) PRIVATE LIMITED.
 * Contains ZERO dummy employees, ZERO dummy attendance, ZERO dummy leaves, and ZERO dummy payroll runs.
 * Provisions only authoritative organisation branding, IN/PK country entities,
 * percentage-based salary structures, leave policies, holiday calendars, departments,
 * FX reference rates, and the initial Global HR Admin account.
 */
export function seedDatabase({ reset = false } = {}) {
  initSchema();

  if (reset) {
    db.exec(`PRAGMA foreign_keys = OFF;`);
    const tables = [
      'payslip_versions', 'employee_salary_revisions', 'salary_structure_revisions',
      'audit_logs', 'notifications', 'holidays', 'payroll_items', 'payroll_runs',
      'leave_requests', 'leave_balances', 'leave_policies', 'attendance_records',
      'sessions', 'users', 'employee_documents', 'employees', 'salary_structures',
      'departments', 'fx_rates', 'countries', 'organizations',
    ];
    for (const t of tables) db.exec(`DELETE FROM ${t};`);
    db.exec(`PRAGMA foreign_keys = ON;`);
  }

  const existingOrgs = db.prepare('SELECT COUNT(*) AS c FROM organizations').get();
  if (existingOrgs.c > 0 && !reset) {
    return false;
  }

  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  const todayIso = now.toISOString().slice(0, 10);
  const nowIso = now.toISOString();
  const effInit = `${curYear}-01-01`;

  // 1. Organization (authoritative master PDF branding)
  db.prepare(`
    INSERT INTO organizations (id, name, short_name, domain, headquarters, support_email, current_period_year, current_period_month, updated_at)
    VALUES (1, ?, ?, 'artstoheartsproject.com', ?, 'hr@artstoheartsproject.com', ?, ?, ?)
  `).run(
    OFFICIAL_BRANDING.company_name,
    OFFICIAL_BRANDING.short_name,
    OFFICIAL_BRANDING.headquarters,
    curYear,
    curMonth,
    nowIso
  );

  // 2. Countries (India INR & Pakistan PKR — strictly isolated!)
  const insertCountry = db.prepare(`
    INSERT INTO countries (
      code, name, legal_entity_name, entity_address, registration_no,
      tax_id_label, bank_routing_label, currency_code, currency_symbol,
      locale, fiscal_year_start_month, timezone, work_week_json,
      statutory_config_json, logo_data_url, signatory_name, signatory_title, payslip_zero_display, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'dash', 1, ?)
  `);

  insertCountry.run(
    'IN',
    'India',
    OFFICIAL_BRANDING.company_name,
    OFFICIAL_BRANDING.registered_address,
    'OPC Private Limited — Agra, UP',
    'PAN',
    'IFSC Code',
    'INR',
    '₹',
    'en-IN',
    4,
    'Asia/Kolkata',
    JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    JSON.stringify({
      epf_employee_rate: 0.12,
      epf_employer_rate: 0.12,
      epf_capped: true,
      epf_wage_ceiling: 15000,
      esi_threshold: 21000,
      esi_employee_rate: 0.0075,
      esi_employer_rate: 0.0325,
      professional_tax_monthly: 0,
      tds_regime: 'New Tax Regime',
    }),
    OFFICIAL_BRANDING.logo_url,
    'Authorized Signatory',
    OFFICIAL_BRANDING.company_name,
    nowIso
  );

  insertCountry.run(
    'PK',
    'Pakistan',
    OFFICIAL_BRANDING.company_name,
    OFFICIAL_BRANDING.registered_address,
    'International Team — PKR Payroll',
    'NTN / CNIC',
    'IBAN / Branch Code',
    'PKR',
    '₨',
    'en-PK',
    7,
    'Asia/Karachi',
    JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    JSON.stringify({
      eobi_min_wage: 37000,
      eobi_employee_rate: 0,
      eobi_employer_rate: 0,
      pf_employee_rate: 0,
      pf_employer_rate: 0,
      medical_exempt_percent: 10,
      tax_authority: 'FBR Pakistan',
    }),
    OFFICIAL_BRANDING.logo_url,
    'Authorized Signatory',
    OFFICIAL_BRANDING.company_name,
    nowIso
  );

  // 3. Explicit FX Reference Rates (optional consolidated view only)
  const insertFx = db.prepare(`
    INSERT INTO fx_rates (base_currency, quote_currency, rate, source, effective_date, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, 'System Setup', ?)
  `);
  insertFx.run('USD', 'PKR', 276.56, 'Reference Rate', todayIso, nowIso);
  insertFx.run('USD', 'INR', 93.93, 'Reference Rate', todayIso, nowIso);
  insertFx.run('INR', 'PKR', 2.9443, 'Cross Reference Rate', todayIso, nowIso);

  // 4. Departments
  const insertDept = db.prepare(`INSERT INTO departments (name, code, head_name, cost_center) VALUES (?, ?, ?, ?)`);
  for (const [name, code, cc] of [
    ['IT', 'IT', 'CC-IT'],
    ['Marketing', 'MKT', 'CC-MKT'],
    ['Social Media Marketing', 'SMM', 'CC-SMM'],
    ['Finance', 'FIN', 'CC-FIN'],
    ['HR', 'HR', 'CC-HR'],
    ['Logistic', 'LOG', 'CC-LOG'],
    ['Books', 'BKS', 'CC-BKS'],
    ['Book Design', 'DSN', 'CC-DSN'],
    ['Printing and Publishing', 'PUB', 'CC-PUB'],
    ['Writer', 'WRT', 'CC-WRT'],
    ['Operations', 'OPS', 'CC-OPS'],
    ['ATH Support', 'SUP', 'CC-SUP'],
    ['Leadership', 'LDR', 'CC-LDR'],
  ]) {
    insertDept.run(name, code, null, cc);
  }

  // 5. Percentage-Based Salary Structures (100.00% validated)
  const insertStruct = db.prepare(`
    INSERT INTO salary_structures (country_code, name, category, description, is_default, version, effective_from, components_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `);
  const insertStructRev = db.prepare(`
    INSERT INTO salary_structure_revisions (structure_id, version, country_code, name, category, components_json, changed_by, change_note, effective_from, created_at)
    VALUES (?, 1, ?, ?, ?, ?, 'System Setup', 'Initial baseline percentage allocation', ?, ?)
  `);

  const inDefaultComps = getDefaultComponents('IN'); // 65 / 15 / 8 / 7 / 5 = 100%
  const inStructId = Number(insertStruct.run(
    'IN', 'India Standard (65/15/8/7/5)', 'Standard',
    'Basic (65%), HRA (15%), DA (8%), Medical Allowance (7%), Other Allowance (5%).',
    1, effInit, JSON.stringify(inDefaultComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(inStructId, 'IN', 'India Standard (65/15/8/7/5)', 'Standard', JSON.stringify(inDefaultComps), effInit, nowIso);

  const inBookComps = [
    { code: 'BASIC', label: 'Basic', percent: 50, taxable: true, include_in_gross: true },
    { code: 'HRA', label: 'HRA', percent: 25, taxable: true, include_in_gross: true },
    { code: 'DA', label: 'DA', percent: 25, taxable: true, include_in_gross: true },
    { code: 'MED', label: 'Medical Allowance', percent: 0, taxable: true, include_in_gross: true },
    { code: 'OTHER', label: 'Other Allowance', percent: 0, taxable: true, include_in_gross: true },
  ];
  const inBookId = Number(insertStruct.run(
    'IN', 'India Book Design (50/25/25)', 'Custom',
    'Basic (50%), HRA (25%), DA (25%).',
    0, effInit, JSON.stringify(inBookComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(inBookId, 'IN', 'India Book Design (50/25/25)', 'Custom', JSON.stringify(inBookComps), effInit, nowIso);

  const pkDirectComps = [{ code: 'BASIC', label: 'Monthly Salary / Retainer', percent: 100, taxable: true, include_in_gross: true }];
  const pkDirectId = Number(insertStruct.run(
    'PK', 'Pakistan Monthly Compensation (PKR)', 'Standard',
    'Direct PKR monthly compensation structure.',
    1, effInit, JSON.stringify(pkDirectComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(pkDirectId, 'PK', 'Pakistan Monthly Compensation (PKR)', 'Standard', JSON.stringify(pkDirectComps), effInit, nowIso);

  const pkBreakupComps = getDefaultComponents('PK');
  const pkBreakupId = Number(insertStruct.run(
    'PK', 'Pakistan Standard Breakup (50/25/5/10/10)', 'Standard',
    'Basic (50%), HRA (25%), DA (5%), Medical Allowance (10%), Other Allowance (10%).',
    0, effInit, JSON.stringify(pkBreakupComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(pkBreakupId, 'PK', 'Pakistan Standard Breakup (50/25/5/10/10)', 'Standard', JSON.stringify(pkBreakupComps), effInit, nowIso);

  // 6. Leave Policies (Country-Specific)
  const insertPolicy = db.prepare(`
    INSERT INTO leave_policies (country_code, code, name, annual_quota, carry_forward_limit, is_paid, requires_document, min_notice_days, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of [
    ['IN', 'EL', 'Earned Leave', 18, 12, 1, 0, 7, 'Annual earned paid leave.'],
    ['IN', 'CL', 'Casual Leave', 8, 0, 1, 0, 1, 'Short personal commitments.'],
    ['IN', 'SL', 'Sick / Medical Leave', 10, 5, 1, 1, 0, 'Medical leave.'],
    ['IN', 'LWP', 'Leave Without Pay', 30, 0, 0, 0, 0, 'Unpaid leave affecting monthly LOP.'],
    ['PK', 'AL', 'Annual Leave', 16, 8, 1, 0, 7, 'Annual paid leave.'],
    ['PK', 'CL', 'Casual Leave', 10, 0, 1, 0, 1, 'Urgent personal matters.'],
    ['PK', 'SL', 'Sick / Medical Leave', 10, 0, 1, 1, 0, 'Medical leave.'],
    ['PK', 'LWP', 'Leave Without Pay', 30, 0, 0, 0, 0, 'Unpaid absence resulting in LOP.'],
  ]) {
    insertPolicy.run(...p);
  }

  // 7. Public Holidays (2026 & 2027)
  const insertHoliday = db.prepare(`
    INSERT INTO holidays (country_code, name, holiday_date, holiday_type, region, is_optional, description)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const h of [
    ['IN', 'Republic Day', `${curYear}-01-26`, 'National', 'All India', 0, 'National Republic Day holiday.'],
    ['IN', 'Holi', `${curYear}-03-04`, 'Festival', 'All India', 0, 'Festival of colours.'],
    ['IN', 'Independence Day', `${curYear}-08-15`, 'National', 'All India', 0, 'Indian Independence Day.'],
    ['IN', 'Gandhi Jayanti', `${curYear}-10-02`, 'National', 'All India', 0, 'Birth anniversary of Mahatma Gandhi.'],
    ['IN', 'Diwali', `${curYear}-11-08`, 'Festival', 'All India', 0, 'Festival of lights.'],
    ['IN', 'Christmas Day', `${curYear}-12-25`, 'Gazetted', 'All India', 0, 'Christmas holiday.'],
    ['IN', 'Republic Day', `${curYear + 1}-01-26`, 'National', 'All India', 0, 'National Republic Day holiday.'],
    ['PK', 'Kashmir Solidarity Day', `${curYear}-02-05`, 'National', 'All Pakistan', 0, 'National observance day.'],
    ['PK', 'Eid-ul-Fitr', `${curYear}-03-20`, 'Religious', 'All Pakistan', 0, 'Eid-ul-Fitr holiday.'],
    ['PK', 'Pakistan Day', `${curYear}-03-23`, 'National', 'All Pakistan', 0, 'Lahore Resolution Day.'],
    ['PK', 'Eid-ul-Adha', `${curYear}-05-27`, 'Religious', 'All Pakistan', 0, 'Eid-ul-Adha holiday.'],
    ['PK', 'Independence Day', `${curYear}-08-14`, 'National', 'All Pakistan', 0, 'Youm-e-Azadi.'],
    ['PK', 'Quaid-e-Azam Day / Christmas', `${curYear}-12-25`, 'National', 'All Pakistan', 0, 'Public holiday.'],
  ]) {
    insertHoliday.run(...h);
  }

  // 8. Initial Admin Account (no dummy employees)
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@artstoheartsproject.com';
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
  db.prepare(`
    INSERT INTO users (email, password_hash, full_name, role, country_scope, employee_id, is_active, created_at)
    VALUES (?, ?, 'HR Administrator', ?, 'ALL', NULL, 1, ?)
  `).run(adminEmail, hashPassword(adminPassword), ROLES.GLOBAL_ADMIN, nowIso);

  return true;
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const reset = process.argv.includes('--reset');
  const seeded = seedDatabase({ reset });
  console.log(seeded ? 'Clean baseline database initialized (0 dummy employees).' : 'Database already contains data. Use --reset to re-initialize.');
}
