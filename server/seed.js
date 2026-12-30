import { db, initSchema, getMonthWorkingDays, logAudit, addNotification } from './db.js';
import { hashPassword, ROLES } from './auth.js';
import { calculateEmployeePayroll, getDefaultComponents, computePercentageBreakup } from './payrollEngine.js';
import { OFFICIAL_BRANDING } from './branding.js';

function isoDate(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addMonths(year, month, delta) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function initials(name) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0].toUpperCase())
    .join('');
}

// Deterministic PRNG for repeatable seed data
let seedVal = 42019;
function rand() {
  seedVal = (seedVal * 1664525 + 1013904223) % 4294967296;
  return seedVal / 4294967296;
}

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
  const curDay = now.getDate();
  const todayIso = isoDate(curYear, curMonth, curDay);
  const nowIso = now.toISOString();

  // 1. Organization (Central authoritative branding from master reference PDF)
  db.prepare(`
    INSERT INTO organizations (id, name, short_name, domain, headquarters, support_email, current_period_year, current_period_month, updated_at)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    OFFICIAL_BRANDING.company_name,
    OFFICIAL_BRANDING.short_name,
    'artstoheartsproject.com',
    OFFICIAL_BRANDING.headquarters,
    'hr@artstoheartsproject.com',
    curYear,
    curMonth,
    nowIso
  );

  // 2. Countries (India INR & Pakistan PKR)
  const inStatutory = {
    epf_employee_rate: 0.12,
    epf_employer_rate: 0.12,
    epf_capped: true,
    epf_wage_ceiling: 15000,
    esi_threshold: 21000,
    esi_employee_rate: 0.0075,
    esi_employer_rate: 0.0325,
    professional_tax_monthly: 200,
    tds_regime: 'New Tax Regime (FY 2025-26)',
  };

  const pkStatutory = {
    eobi_min_wage: 37000,
    eobi_employee_rate: 0.01,
    eobi_employer_rate: 0.05,
    pf_employee_rate: 0.05,
    pf_employer_rate: 0.05,
    medical_exempt_percent: 10,
    tax_authority: 'FBR Pakistan (Salaried Slabs)',
  };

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
    'CIN: U72200KA2021PTC148920',
    'PAN',
    'IFSC Code',
    'INR',
    '₹',
    'en-IN',
    4,
    'Asia/Kolkata',
    JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    JSON.stringify(inStatutory),
    OFFICIAL_BRANDING.logo_url,
    'Meera Krishnan',
    'Head of People & Payroll — India',
    nowIso
  );

  insertCountry.run(
    'PK',
    'Pakistan',
    OFFICIAL_BRANDING.company_name,
    OFFICIAL_BRANDING.registered_address,
    'SECP Reg: 0184921',
    'NTN / CNIC',
    'IBAN / Branch Code',
    'PKR',
    '₨',
    'en-PK',
    7,
    'Asia/Karachi',
    JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    JSON.stringify(pkStatutory),
    OFFICIAL_BRANDING.logo_url,
    'Bilal Mahmood',
    'Country Operations & Payroll — Pakistan',
    nowIso
  );

  // 3. Explicit FX Reference Rates (NEVER silently applied)
  const insertFx = db.prepare(`
    INSERT INTO fx_rates (base_currency, quote_currency, rate, source, effective_date, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertFx.run('USD', 'INR', 84.50, 'Treasury Reference Rate (Manual)', todayIso, 'Global HR Admin', nowIso);
  insertFx.run('USD', 'PKR', 278.40, 'Treasury Reference Rate (Manual)', todayIso, 'Global HR Admin', nowIso);
  insertFx.run('INR', 'PKR', 3.2947, 'Cross Reference (USD Basis)', todayIso, 'Global HR Admin', nowIso);

  // 4. Departments
  const deptSeed = [
    ['Engineering', 'ENG', 'Vikramaditya Rao', 'CC-100'],
    ['Product Management', 'PRD', 'Ananya Deshmukh', 'CC-110'],
    ['Design & UX', 'DSN', 'Hira Siddiqui', 'CC-120'],
    ['Human Resources', 'HR', 'Meera Krishnan', 'CC-200'],
    ['Finance & Payroll', 'FIN', 'Bilal Mahmood', 'CC-210'],
    ['Sales & Marketing', 'SLS', 'Karan Malhotra', 'CC-300'],
    ['Operations', 'OPS', 'Tariq Qureshi', 'CC-400'],
    ['Customer Success', 'CS', 'Sneha Patel', 'CC-410'],
  ];
  const deptIds = {};
  const insertDept = db.prepare(`INSERT INTO departments (name, code, head_name, cost_center) VALUES (?, ?, ?, ?)`);
  for (const [name, code, head, cc] of deptSeed) {
    const res = insertDept.run(name, code, head, cc);
    deptIds[code] = Number(res.lastInsertRowid);
  }

  // 5. Salary Structures (Percentage-Based, strictly summing to 100.00%)
  const insertStruct = db.prepare(`
    INSERT INTO salary_structures (country_code, name, category, description, is_default, version, effective_from, components_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `);
  const insertStructRev = db.prepare(`
    INSERT INTO salary_structure_revisions (structure_id, version, country_code, name, category, components_json, changed_by, change_note, effective_from, created_at)
    VALUES (?, 1, ?, ?, ?, ?, 'System Setup', 'Initial baseline percentage allocation', ?, ?)
  `);
  const effInit = `${curYear}-01-01`;

  const inDefaultComps = getDefaultComponents('IN'); // Basic 50, HRA 20, DA 10, Medical 10, Other 10 = 100%
  const inStructId = Number(insertStruct.run(
    'IN',
    'India Standard Salary Structure',
    'Standard',
    'Percentage-based corporate breakup: Basic (50%), HRA (20%), DA (10%), Medical Allowance (10%), Other Allowance (10%).',
    1, effInit, JSON.stringify(inDefaultComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(inStructId, 'IN', 'India Standard Salary Structure', 'Standard', JSON.stringify(inDefaultComps), effInit, nowIso);

  const inExecComps = [
    { code: 'BASIC', label: 'Basic', percent: 45, taxable: true, include_in_gross: true },
    { code: 'HRA', label: 'HRA', percent: 25, taxable: true, include_in_gross: true },
    { code: 'DA', label: 'DA', percent: 10, taxable: true, include_in_gross: true },
    { code: 'MED', label: 'Medical Allowance', percent: 5, taxable: true, include_in_gross: true },
    { code: 'OTHER', label: 'Other Allowance', percent: 15, taxable: true, include_in_gross: true },
  ];
  const inExecStructId = Number(insertStruct.run(
    'IN',
    'India Executive Leadership',
    'Executive',
    'Senior leadership package: Basic (45%), HRA (25%), DA (10%), Medical (5%), Other Allowance (15%).',
    0, effInit, JSON.stringify(inExecComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(inExecStructId, 'IN', 'India Executive Leadership', 'Executive', JSON.stringify(inExecComps), effInit, nowIso);

  const pkDefaultComps = getDefaultComponents('PK'); // Basic 50, HRA 25, DA 5, Medical 10 (exempt), Other 10 = 100%
  const pkStructId = Number(insertStruct.run(
    'PK',
    'Pakistan Standard Salary Structure',
    'Standard',
    'Percentage-based breakup: Basic (50%), HRA (25%), DA (5%), Medical Allowance (10% tax-exempt), Other Allowance (10%).',
    1, effInit, JSON.stringify(pkDefaultComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(pkStructId, 'PK', 'Pakistan Standard Salary Structure', 'Standard', JSON.stringify(pkDefaultComps), effInit, nowIso);

  const pkContractorComps = [
    { code: 'BASIC', label: 'Professional Retainer Fee', percent: 100, taxable: true, include_in_gross: true },
  ];
  const pkContractorStructId = Number(insertStruct.run(
    'PK',
    'Pakistan Retainer / Consultant',
    'Consultant',
    'Flat consulting retainer fee structure (100%) for contractual and freelance staff.',
    0, effInit, JSON.stringify(pkContractorComps), nowIso, nowIso
  ).lastInsertRowid);
  insertStructRev.run(pkContractorStructId, 'PK', 'Pakistan Retainer / Consultant', 'Consultant', JSON.stringify(pkContractorComps), effInit, nowIso);

  // 6. Leave Policies (Country-Specific)
  const insertPolicy = db.prepare(`
    INSERT INTO leave_policies (country_code, code, name, annual_quota, carry_forward_limit, is_paid, requires_document, min_notice_days, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const inPolicies = [
    ['EL', 'Earned / Privilege Leave', 18, 12, 1, 0, 7, 'Accrued monthly at 1.5 days/month. Eligible for carry forward up to 12 days.'],
    ['CL', 'Casual Leave', 8, 0, 1, 0, 1, 'For short personal errands or unplanned family commitments.'],
    ['SL', 'Sick / Medical Leave', 10, 5, 1, 1, 0, 'Medical certificate required beyond 2 consecutive days.'],
    ['COMP', 'Compensatory Off', 6, 0, 1, 0, 1, 'Earned for approved weekend or holiday release support.'],
    ['LWP', 'Leave Without Pay', 30, 0, 0, 0, 0, 'Unpaid leave directly impacting monthly payroll LOP calculation.'],
  ];
  const pkPolicies = [
    ['AL', 'Annual Leave', 16, 8, 1, 0, 7, 'Statutory annual paid leave accrued upon confirmation.'],
    ['CL', 'Casual Leave', 10, 0, 1, 0, 1, 'Urgent personal or household matters.'],
    ['SL', 'Sick / Medical Leave', 10, 0, 1, 1, 0, 'Medical certificate required for 3+ consecutive days.'],
    ['EID', 'Festival / Religious Leave', 4, 0, 1, 0, 5, 'Extended travel allowance around Eid-ul-Fitr / Eid-ul-Adha.'],
    ['LWP', 'Leave Without Pay', 30, 0, 0, 0, 0, 'Unpaid absence resulting in salary deduction (LOP).'],
  ];

  const policyMap = { IN: {}, PK: {} };
  for (const p of inPolicies) {
    const id = Number(insertPolicy.run('IN', ...p).lastInsertRowid);
    policyMap.IN[p[0]] = id;
  }
  for (const p of pkPolicies) {
    const id = Number(insertPolicy.run('PK', ...p).lastInsertRowid);
    policyMap.PK[p[0]] = id;
  }

  // 7. Holidays (2026 & 2027)
  const insertHoliday = db.prepare(`
    INSERT INTO holidays (country_code, name, holiday_date, holiday_type, region, is_optional, description)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const holidayList = [
    // India
    ['IN', 'New Year Day', `${curYear}-01-01`, 'Optional', 'All India', 1, 'Restricted holiday for corporate offices.'],
    ['IN', 'Republic Day', `${curYear}-01-26`, 'National', 'All India', 0, 'Celebration of the Indian Constitution.'],
    ['IN', 'Holi', `${curYear}-03-04`, 'Festival', 'North & Central India', 0, 'Festival of colours.'],
    ['IN', 'Good Friday', `${curYear}-04-03`, 'Gazetted', 'All India', 0, 'Observance holiday.'],
    ['IN', 'Independence Day', `${curYear}-08-15`, 'National', 'All India', 0, 'Indian Independence Day.'],
    ['IN', 'Gandhi Jayanti', `${curYear}-10-02`, 'National', 'All India', 0, 'Birth anniversary of Mahatma Gandhi.'],
    ['IN', 'Dussehra (Vijayadashami)', `${curYear}-10-20`, 'Festival', 'All India', 0, 'Victory of good over evil.'],
    ['IN', 'Diwali', `${curYear}-11-08`, 'Festival', 'All India', 0, 'Festival of lights.'],
    ['IN', 'Christmas Day', `${curYear}-12-25`, 'Gazetted', 'All India', 0, 'Christmas holiday across offices.'],
    ['IN', 'New Year Day', `${curYear + 1}-01-01`, 'Optional', 'All India', 1, 'Restricted holiday for corporate offices.'],
    ['IN', 'Makar Sankranti / Pongal', `${curYear + 1}-01-14`, 'Regional', 'Karnataka, Tamil Nadu, Gujarat', 1, 'Harvest festival optional holiday.'],
    ['IN', 'Republic Day', `${curYear + 1}-01-26`, 'National', 'All India', 0, 'National Republic Day holiday.'],
    ['IN', 'Holi', `${curYear + 1}-03-22`, 'Festival', 'All India', 0, 'Festival of colours.'],
    // Pakistan
    ['PK', 'Kashmir Solidarity Day', `${curYear}-02-05`, 'National', 'All Pakistan', 0, 'National public observance day.'],
    ['PK', 'Eid-ul-Fitr (Day 1)', `${curYear}-03-20`, 'Religious', 'All Pakistan', 0, 'First day of Eid-ul-Fitr.'],
    ['PK', 'Eid-ul-Fitr (Day 2)', `${curYear}-03-21`, 'Religious', 'All Pakistan', 0, 'Second day of Eid-ul-Fitr.'],
    ['PK', 'Pakistan Day', `${curYear}-03-23`, 'National', 'All Pakistan', 0, 'Commemoration of the Lahore Resolution.'],
    ['PK', 'Labour Day', `${curYear}-05-01`, 'National', 'All Pakistan', 0, 'International Workers Day.'],
    ['PK', 'Eid-ul-Adha (Day 1)', `${curYear}-05-27`, 'Religious', 'All Pakistan', 0, 'First day of Eid-ul-Adha.'],
    ['PK', 'Ashura (10th Muharram)', `${curYear}-06-26`, 'Religious', 'All Pakistan', 0, 'National observance holiday.'],
    ['PK', 'Independence Day', `${curYear}-08-14`, 'National', 'All Pakistan', 0, 'Youm-e-Azadi Pakistan Independence Day.'],
    ['PK', 'Iqbal Day', `${curYear}-11-09`, 'National', 'All Pakistan', 0, 'Birth anniversary of Allama Iqbal.'],
    ['PK', 'Quaid-e-Azam Day / Christmas', `${curYear}-12-25`, 'National', 'All Pakistan', 0, 'Birth anniversary of Muhammad Ali Jinnah.'],
    ['PK', 'Kashmir Solidarity Day', `${curYear + 1}-02-05`, 'National', 'All Pakistan', 0, 'National public observance day.'],
    ['PK', 'Eid-ul-Fitr (Subject to Moon)', `${curYear + 1}-03-10`, 'Religious', 'All Pakistan', 0, 'Expected Eid-ul-Fitr holiday.'],
    ['PK', 'Pakistan Day', `${curYear + 1}-03-23`, 'National', 'All Pakistan', 0, 'Commemoration of the Lahore Resolution.'],
  ];
  for (const h of holidayList) {
    insertHoliday.run(...h);
  }

  // Helper for upcoming birthday/anniversary dates relative to today
  const soonDate1 = new Date(curYear, curMonth - 1, curDay + 3);
  const soonDate2 = new Date(curYear, curMonth - 1, curDay + 6);
  const soonDate3 = new Date(curYear, curMonth - 1, curDay + 12);
  const soonDate4 = new Date(curYear, curMonth - 1, curDay + 18);

  const fmtMonthDay = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // 8. Employees (20 India INR + 16 Pakistan PKR = 36 Employees)
  const avatarColors = ['#1E3A5F', '#0F4C5C', '#334155', '#1D4ED8', '#0F766E', '#4338CA', '#374151', '#475569'];

  const indiaEmployees = [
    { code: 'NX-IN-001', name: 'Vikramaditya Rao', email: 'vikram.rao@nexorahrms.com', phone: '+91 98450 11201', dept: 'ENG', desig: 'VP of Engineering', doj: '2021-04-12', dob: '1985-06-14', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Bengaluru HQ', mode: 'Hybrid', gross: 265000, struct: inExecStructId, bank: 'HDFC Bank', acct: '50100239841201', ifsc: 'HDFC0000124', pan: 'ABCPR1021K', city: 'Bengaluru', state: 'Karnataka' },
    { code: 'NX-IN-002', name: 'Meera Krishnan', email: 'meera.krishnan@nexorahrms.com', phone: '+91 98450 11202', dept: 'HR', desig: 'Head of People — India', doj: `2022-${fmtMonthDay(soonDate2)}`, dob: '1989-11-04', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Bengaluru HQ', mode: 'Hybrid', gross: 165000, struct: inExecStructId, bank: 'ICICI Bank', acct: '004201552319', ifsc: 'ICIC0000042', pan: 'ABKPM8841D', city: 'Bengaluru', state: 'Karnataka' },
    { code: 'NX-IN-003', name: 'Arjun Mehta', email: 'arjun.mehta@nexorahrms.com', phone: '+91 98201 44510', dept: 'ENG', desig: 'Senior Full-Stack Engineer', doj: '2023-02-01', dob: `1993-${fmtMonthDay(soonDate1)}`, gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Mumbai Office', mode: 'Hybrid', gross: 145000, struct: inStructId, bank: 'HDFC Bank', acct: '50100492011842', ifsc: 'HDFC0000240', pan: 'CDGPM2910E', city: 'Mumbai', state: 'Maharashtra' },
    { code: 'NX-IN-004', name: 'Ananya Deshmukh', email: 'ananya.deshmukh@nexorahrms.com', phone: '+91 98201 44511', dept: 'PRD', desig: 'Director of Product', doj: '2022-05-16', dob: '1990-08-22', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Mumbai Office', mode: 'Hybrid', gross: 195000, struct: inExecStructId, bank: 'Axis Bank', acct: '918010044229101', ifsc: 'UTIB0000081', pan: 'AFHPD7741F', city: 'Mumbai', state: 'Maharashtra' },
    { code: 'NX-IN-005', name: 'Rohan Kulkarni', email: 'rohan.kulkarni@nexorahrms.com', phone: '+91 98111 77820', dept: 'ENG', desig: 'Backend Engineer', doj: '2023-07-10', dob: '1995-03-19', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Bengaluru HQ', mode: 'Onsite', gross: 92000, struct: inStructId, bank: 'SBI', acct: '39102948571', ifsc: 'SBIN0004120', pan: 'DEFPK6512B', city: 'Bengaluru', state: 'Karnataka' },
    { code: 'NX-IN-006', name: 'Priya Nair', email: 'priya.nair@nexorahrms.com', phone: '+91 98450 22314', dept: 'FIN', desig: 'Payroll & Compliance Lead', doj: '2022-09-05', dob: '1991-09-30', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Bengaluru HQ', mode: 'Hybrid', gross: 118000, struct: inStructId, bank: 'ICICI Bank', acct: '004201993812', ifsc: 'ICIC0000042', pan: 'BNMPN3321C', city: 'Bengaluru', state: 'Karnataka' },
    { code: 'NX-IN-007', name: 'Karan Malhotra', email: 'karan.malhotra@nexorahrms.com', phone: '+91 98100 55391', dept: 'SLS', desig: 'Enterprise Sales Manager', doj: '2023-01-16', dob: '1988-12-08', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Delhi NCR', mode: 'Hybrid', gross: 128000, struct: inStructId, bank: 'Kotak Bank', acct: '1411882930', ifsc: 'KKBK0000182', pan: 'AKKPM9912A', city: 'Gurugram', state: 'Haryana' },
    { code: 'NX-IN-008', name: 'Sneha Patel', email: 'sneha.patel@nexorahrms.com', phone: '+91 98791 33401', dept: 'CS', desig: 'Customer Success Lead', doj: `2024-${fmtMonthDay(soonDate4)}`, dob: '1994-04-11', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Mumbai Office', mode: 'Remote', gross: 88000, struct: inStructId, bank: 'HDFC Bank', acct: '50100772190342', ifsc: 'HDFC0000105', pan: 'ELSPP4418H', city: 'Ahmedabad', state: 'Gujarat' },
    { code: 'NX-IN-009', name: 'Siddharth Verma', email: 'siddharth.verma@nexorahrms.com', phone: '+91 98182 99210', dept: 'DSN', desig: 'Senior Product Designer', doj: '2024-03-04', dob: '1993-07-27', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Delhi NCR', mode: 'Remote', gross: 105000, struct: inStructId, bank: 'Axis Bank', acct: '919020039481122', ifsc: 'UTIB0000145', pan: 'BJKPV1182L', city: 'Noida', state: 'Uttar Pradesh' },
    { code: 'NX-IN-010', name: 'Kavya Iyer', email: 'kavya.iyer@nexorahrms.com', phone: '+91 98401 66719', dept: 'ENG', desig: 'QA Automation Engineer', doj: '2024-06-17', dob: '1996-02-14', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Bengaluru HQ', mode: 'Hybrid', gross: 68000, struct: inStructId, bank: 'ICICI Bank', acct: '004201782311', ifsc: 'ICIC0000042', pan: 'GJKPI2291N', city: 'Chennai', state: 'Tamil Nadu' },
    { code: 'NX-IN-011', name: 'Aditya Joshi', email: 'aditya.joshi@nexorahrms.com', phone: '+91 98230 11883', dept: 'OPS', desig: 'IT Support Executive', doj: '2024-08-01', dob: '1998-05-09', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Bengaluru HQ', mode: 'Onsite', gross: 20500, struct: inStructId, bank: 'SBI', acct: '40293847561', ifsc: 'SBIN0004120', pan: 'HJHPU5521Q', city: 'Bengaluru', state: 'Karnataka' },
    { code: 'NX-IN-012', name: 'Divya Sharma', email: 'divya.sharma@nexorahrms.com', phone: '+91 98114 22890', dept: 'HR', desig: 'Talent Acquisition Specialist', doj: '2024-09-12', dob: `1995-${fmtMonthDay(soonDate3)}`, gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Delhi NCR', mode: 'Hybrid', gross: 62000, struct: inStructId, bank: 'HDFC Bank', acct: '50100831920411', ifsc: 'HDFC0000182', pan: 'DFRPS6621M', city: 'New Delhi', state: 'Delhi' },
    { code: 'NX-IN-013', name: 'Nikhil Chatterjee', email: 'nikhil.chatterjee@nexorahrms.com', phone: '+91 98300 44129', dept: 'PRD', desig: 'Associate Product Manager', doj: '2025-01-13', dob: '1996-10-03', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Bengaluru HQ', mode: 'Hybrid', gross: 78000, struct: inStructId, bank: 'Axis Bank', acct: '920010055612991', ifsc: 'UTIB0000090', pan: 'CKVPC8812R', city: 'Kolkata', state: 'West Bengal' },
    { code: 'NX-IN-014', name: 'Tanvi Kapoor', email: 'tanvi.kapoor@nexorahrms.com', phone: '+91 98204 88102', dept: 'SLS', desig: 'Growth Marketing Specialist', doj: '2025-04-07', dob: '1997-01-25', gender: 'Female', type: 'Part-Time', status: 'Active', loc: 'Mumbai Office', mode: 'Remote', gross: 42000, struct: inStructId, bank: 'ICICI Bank', acct: '004202112945', ifsc: 'ICIC0000104', pan: 'ERTPK3910P', city: 'Pune', state: 'Maharashtra' },
    { code: 'NX-IN-015', name: 'Raghav Bansal', email: 'raghav.bansal@nexorahrms.com', phone: '+91 98118 33920', dept: 'ENG', desig: 'Frontend Engineering Intern', doj: '2026-07-01', dob: '2003-08-18', gender: 'Male', type: 'Intern', status: 'On Probation', loc: 'Delhi NCR', mode: 'Hybrid', gross: 25000, struct: inStructId, bank: 'HDFC Bank', acct: '50100991234561', ifsc: 'HDFC0000210', pan: 'LMNPB9921T', city: 'Gurugram', state: 'Haryana' },
    { code: 'NX-IN-016', name: 'Shreya Banerjee', email: 'shreya.banerjee@nexorahrms.com', phone: '+91 98311 77604', dept: 'FIN', desig: 'Senior Accountant', doj: '2025-05-19', dob: '1992-06-30', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Mumbai Office', mode: 'Hybrid', gross: 74000, struct: inStructId, bank: 'Kotak Bank', acct: '1411998821', ifsc: 'KKBK0000214', pan: 'AKLPB1123W', city: 'Mumbai', state: 'Maharashtra' },
    { code: 'NX-IN-017', name: 'Harshvardhan Singh', email: 'harsh.singh@nexorahrms.com', phone: '+91 98290 44123', dept: 'ENG', desig: 'Cloud Security Consultant', doj: '2026-02-02', dob: '1990-11-19', gender: 'Male', type: 'Contractual', status: 'Active', loc: 'Bengaluru HQ', mode: 'Remote', gross: 135000, struct: inStructId, bank: 'HDFC Bank', acct: '50100543219876', ifsc: 'HDFC0000124', pan: 'BCRPS7719Z', city: 'Jaipur', state: 'Rajasthan' },
    { code: 'NX-IN-018', name: 'Ishita Sen', email: 'ishita.sen@nexorahrms.com', phone: '+91 98301 55219', dept: 'DSN', desig: 'Brand Design Freelancer', doj: '2026-05-11', dob: '1996-09-07', gender: 'Female', type: 'Freelance', status: 'Active', loc: 'Mumbai Office', mode: 'Remote', gross: 58000, struct: inStructId, bank: 'ICICI Bank', acct: '004203129874', ifsc: 'ICIC0000090', pan: 'DFQPS2281K', city: 'Kolkata', state: 'West Bengal' },
    { code: 'NX-IN-019', name: 'Manish Tiwari', email: 'manish.tiwari@nexorahrms.com', phone: '+91 98109 66402', dept: 'OPS', desig: 'Workplace Operations Coordinator', doj: '2023-10-09', dob: '1994-03-01', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Delhi NCR', mode: 'Onsite', gross: 45000, struct: inStructId, bank: 'SBI', acct: '38291047562', ifsc: 'SBIN0001201', pan: 'GRTPT4410V', city: 'Delhi', state: 'Delhi' },
    { code: 'NX-IN-020', name: 'Neha Gupta', email: 'neha.gupta@nexorahrms.com', phone: '+91 98711 22904', dept: 'CS', desig: 'Support Onboarding Specialist', doj: '2025-11-03', dob: '1997-04-28', gender: 'Female', type: 'Project-Based', status: 'Inactive', loc: 'Bengaluru HQ', mode: 'Remote', gross: 52000, struct: inStructId, bank: 'Axis Bank', acct: '921020033445511', ifsc: 'UTIB0000081', pan: 'HJUPG1290C', city: 'Bengaluru', state: 'Karnataka', exitDate: isoDate(curYear, Math.max(1, curMonth - 1), 28) },
  ];

  const pakistanEmployees = [
    { code: 'NX-PK-001', name: 'Bilal Mahmood', email: 'bilal.mahmood@nexorahrms.com', phone: '+92 300 4128890', dept: 'FIN', desig: 'Country Director & Finance Head', doj: '2021-07-01', dob: '1984-09-12', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Lahore HQ', mode: 'Hybrid', gross: 520000, struct: pkStructId, bank: 'HBL', acct: 'PK36HABB0000112233445501', ifsc: 'HABB0041', pan: '35202-4412890-1', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-002', name: 'Sana Tariq', email: 'sana.tariq@nexorahrms.com', phone: '+92 321 5519032', dept: 'HR', desig: 'HR Manager — Pakistan', doj: '2022-03-15', dob: '1990-05-24', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Lahore HQ', mode: 'Hybrid', gross: 295000, struct: pkStructId, bank: 'Meezan Bank', acct: 'PK82MEZN0002110104459011', ifsc: 'MEZN0211', pan: '35201-8812031-2', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-003', name: 'Ayesha Khan', email: 'ayesha.khan@nexorahrms.com', phone: '+92 333 2198440', dept: 'ENG', desig: 'Staff Software Engineer', doj: `2023-${fmtMonthDay(soonDate3)}`, dob: '1993-02-19', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Karachi Office', mode: 'Hybrid', gross: 340000, struct: pkStructId, bank: 'HBL', acct: 'PK44HABB0002883910221401', ifsc: 'HABB0288', pan: '42101-7729012-4', city: 'Karachi', state: 'Sindh' },
    { code: 'NX-PK-004', name: 'Hamza Raza', email: 'hamza.raza@nexorahrms.com', phone: '+92 301 7782311', dept: 'ENG', desig: 'Backend Tech Lead', doj: '2022-08-22', dob: `1991-${fmtMonthDay(soonDate2)}`, gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Lahore HQ', mode: 'Hybrid', gross: 380000, struct: pkStructId, bank: 'UBL', acct: 'PK19UNIL0109000244881122', ifsc: 'UNIL0109', pan: '35202-3319442-9', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-005', name: 'Hira Siddiqui', email: 'hira.siddiqui@nexorahrms.com', phone: '+92 345 8891022', dept: 'DSN', desig: 'Design Lead', doj: '2023-05-08', dob: '1992-10-14', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Islamabad Hub', mode: 'Remote', gross: 270000, struct: pkStructId, bank: 'Meezan Bank', acct: 'PK61MEZN0003140108832100', ifsc: 'MEZN0314', pan: '61101-6620193-6', city: 'Islamabad', state: 'ICT' },
    { code: 'NX-PK-006', name: 'Usman Farooq', email: 'usman.farooq@nexorahrms.com', phone: '+92 302 9901143', dept: 'ENG', desig: 'Full-Stack Developer', doj: '2024-01-15', dob: '1996-07-02', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Lahore HQ', mode: 'Onsite', gross: 195000, struct: pkStructId, bank: 'Alfalah Bank', acct: 'PK22ALFH0012001007728191', ifsc: 'ALFH0012', pan: '35202-9901143-5', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-007', name: 'Tariq Qureshi', email: 'tariq.qureshi@nexorahrms.com', phone: '+92 300 6623190', dept: 'OPS', desig: 'Operations Manager', doj: '2022-11-01', dob: '1987-04-06', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Karachi Office', mode: 'Onsite', gross: 260000, struct: pkStructId, bank: 'MCB Bank', acct: 'PK73MUCB0004412990118822', ifsc: 'MUCB0044', pan: '42201-5528190-7', city: 'Karachi', state: 'Sindh' },
    { code: 'NX-PK-008', name: 'Zainab Ali', email: 'zainab.ali@nexorahrms.com', phone: '+92 322 4410988', dept: 'PRD', desig: 'Senior Product Analyst', doj: '2024-04-01', dob: '1995-01-29', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Islamabad Hub', mode: 'Hybrid', gross: 215000, struct: pkStructId, bank: 'Meezan Bank', acct: 'PK55MEZN0003140105519234', ifsc: 'MEZN0314', pan: '61101-1182934-8', city: 'Islamabad', state: 'ICT' },
    { code: 'NX-PK-009', name: 'Saad Ahmed', email: 'saad.ahmed@nexorahrms.com', phone: '+92 331 8872310', dept: 'SLS', desig: 'Business Development Lead', doj: '2023-09-18', dob: '1991-08-11', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Karachi Office', mode: 'Hybrid', gross: 240000, struct: pkStructId, bank: 'HBL', acct: 'PK90HABB0002883944110022', ifsc: 'HABB0288', pan: '42101-2209441-3', city: 'Karachi', state: 'Sindh' },
    { code: 'NX-PK-010', name: 'Fatima Noor', email: 'fatima.noor@nexorahrms.com', phone: '+92 304 5592014', dept: 'CS', desig: 'Customer Experience Specialist', doj: '2024-07-08', dob: `1997-${fmtMonthDay(soonDate4)}`, gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Lahore HQ', mode: 'Onsite', gross: 95000, struct: pkStructId, bank: 'UBL', acct: 'PK31UNIL0109000277123456', ifsc: 'UNIL0109', pan: '35201-7712345-2', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-011', name: 'Omar Sheikh', email: 'omar.sheikh@nexorahrms.com', phone: '+92 334 1190221', dept: 'ENG', desig: 'DevOps Engineer', doj: '2024-10-01', dob: '1994-11-23', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Islamabad Hub', mode: 'Remote', gross: 255000, struct: pkStructId, bank: 'Alfalah Bank', acct: 'PK88ALFH0041001009912341', ifsc: 'ALFH0041', pan: '61101-8891203-1', city: 'Rawalpindi', state: 'Punjab' },
    { code: 'NX-PK-012', name: 'Mariam Iqbal', email: 'mariam.iqbal@nexorahrms.com', phone: '+92 323 7710293', dept: 'FIN', desig: 'Payroll Executive', doj: '2025-02-10', dob: '1996-06-15', gender: 'Female', type: 'Full-Time', status: 'Active', loc: 'Lahore HQ', mode: 'Hybrid', gross: 125000, struct: pkStructId, bank: 'Meezan Bank', acct: 'PK40MEZN0002110109912388', ifsc: 'MEZN0211', pan: '35202-5591022-4', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-013', name: 'Danish Malik', email: 'danish.malik@nexorahrms.com', phone: '+92 300 9981122', dept: 'OPS', desig: 'Office Admin Assistant', doj: '2025-06-02', dob: '1999-03-08', gender: 'Male', type: 'Full-Time', status: 'Active', loc: 'Lahore HQ', mode: 'Onsite', gross: 60000, struct: pkStructId, bank: 'HBL', acct: 'PK29HABB0000112299881100', ifsc: 'HABB0041', pan: '35202-1192033-5', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-014', name: 'Nadia Hussain', email: 'nadia.hussain@nexorahrms.com', phone: '+92 346 2291044', dept: 'SLS', desig: 'Content Strategist', doj: '2025-08-18', dob: '1996-12-19', gender: 'Female', type: 'Part-Time', status: 'Active', loc: 'Karachi Office', mode: 'Remote', gross: 85000, struct: pkStructId, bank: 'MCB Bank', acct: 'PK64MUCB0004412334455661', ifsc: 'MUCB0044', pan: '42201-8891234-6', city: 'Karachi', state: 'Sindh' },
    { code: 'NX-PK-015', name: 'Salman Butt', email: 'salman.butt@nexorahrms.com', phone: '+92 305 6612890', dept: 'ENG', desig: 'Software QA Intern', doj: '2026-08-03', dob: '2003-05-03', gender: 'Male', type: 'Intern', status: 'On Probation', loc: 'Lahore HQ', mode: 'Onsite', gross: 45000, struct: pkStructId, bank: 'Meezan Bank', acct: 'PK17MEZN0002110104411223', ifsc: 'MEZN0211', pan: '35202-6612890-1', city: 'Lahore', state: 'Punjab' },
    { code: 'NX-PK-016', name: 'Khadija Javed', email: 'khadija.javed@nexorahrms.com', phone: '+92 332 4491021', dept: 'DSN', desig: 'UI Motion Consultant', doj: '2026-03-09', dob: '1994-09-21', gender: 'Female', type: 'Contractual', status: 'Active', loc: 'Islamabad Hub', mode: 'Remote', gross: 165000, struct: pkContractorStructId, bank: 'Alfalah Bank', acct: 'PK51ALFH0041001003344112', ifsc: 'ALFH0041', pan: '61101-3344112-8', city: 'Islamabad', state: 'ICT' },
  ];

  const insertEmp = db.prepare(`
    INSERT INTO employees (
      employee_code, full_name, email, phone, avatar_color, avatar_initials,
      date_of_birth, gender, country_code, currency_code, department_id, designation,
      manager_id, date_of_joining, employment_type, employment_status, work_location,
      work_mode, probation_months, confirmation_date, date_of_exit, notice_period_days,
      monthly_gross_ctc, salary_structure_id, bank_name, bank_account_no, bank_routing_code,
      tax_id, emergency_contact_name, emergency_contact_relation, emergency_contact_phone,
      address_line, city, state_province, postal_code, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const empMap = {};
  const allEmpRows = [];

  const insertList = (list, countryCode, currencyCode) => {
    list.forEach((e, idx) => {
      const dojDate = new Date(e.doj);
      const confDate = e.status === 'Active'
        ? isoDate(dojDate.getFullYear(), dojDate.getMonth() + 4, Math.min(28, dojDate.getDate()))
        : null;
      const color = avatarColors[(idx + (countryCode === 'PK' ? 3 : 0)) % avatarColors.length];
      const res = insertEmp.run(
        e.code, e.name, e.email, e.phone, color, initials(e.name),
        e.dob, e.gender, countryCode, currencyCode, deptIds[e.dept], e.desig,
        null, e.doj, e.type, e.status, e.loc,
        e.mode, e.type === 'Intern' ? 6 : 3, confDate, e.exitDate || null, e.type === 'Full-Time' ? 60 : 30,
        e.gross, e.struct, e.bank, e.acct, e.ifsc,
        e.pan,
        countryCode === 'IN' ? `${e.name.split(' ')[0]} Family Contact` : `${e.name.split(' ')[0]} Household Contact`,
        idx % 2 === 0 ? 'Spouse' : 'Parent',
        countryCode === 'IN' ? `+91 98000 ${String(10000 + idx * 137)}` : `+92 300 ${String(1000000 + idx * 7193)}`,
        countryCode === 'IN' ? `${12 + idx}, Indiranagar / Corporate Enclave` : `House ${14 + idx}, Block G, Model Town`,
        e.city, e.state,
        countryCode === 'IN' ? String(560001 + idx * 11) : String(54600 + idx * 7),
        nowIso, nowIso
      );
      const id = Number(res.lastInsertRowid);
      empMap[e.code] = id;
      allEmpRows.push({ ...e, id, country_code: countryCode, currency_code: currencyCode });
    });
  };

  insertList(indiaEmployees, 'IN', 'INR');
  insertList(pakistanEmployees, 'PK', 'PKR');

  // Link Reporting Managers
  const setManager = db.prepare(`UPDATE employees SET manager_id = ? WHERE id = ?`);
  allEmpRows.forEach(e => {
    if (e.code === 'NX-IN-001' || e.code === 'NX-PK-001') return;
    let mgrCode = e.country_code === 'IN' ? 'NX-IN-001' : 'NX-PK-001';
    if (e.country_code === 'IN') {
      if (e.dept === 'HR' && e.code !== 'NX-IN-002') mgrCode = 'NX-IN-002';
      else if (e.dept === 'PRD' && e.code !== 'NX-IN-004') mgrCode = 'NX-IN-004';
      else if (e.dept === 'SLS' && e.code !== 'NX-IN-007') mgrCode = 'NX-IN-007';
    } else {
      if (e.dept === 'HR' && e.code !== 'NX-PK-002') mgrCode = 'NX-PK-002';
      else if (e.dept === 'ENG' && e.code !== 'NX-PK-004') mgrCode = 'NX-PK-004';
      else if (e.dept === 'OPS' && e.code !== 'NX-PK-007') mgrCode = 'NX-PK-007';
    }
    setManager.run(empMap[mgrCode], e.id);
  });

  // 9. Official Employee Documents metadata + initial employee salary revisions
  const insertEmpRev = db.prepare(`
    INSERT INTO employee_salary_revisions (
      employee_id, country_code, currency_code, effective_from, salary_structure_id,
      structure_name, monthly_gross_ctc, components_snapshot_json, computed_breakup_json,
      revision_reason, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HR Onboarding', ?)
  `);
  const structsLookup = {};
  db.prepare('SELECT id, name, components_json FROM salary_structures').all().forEach(s => {
    structsLookup[s.id] = { name: s.name, components: JSON.parse(s.components_json) };
  });

  const insertDoc = db.prepare(`
    INSERT INTO employee_documents (employee_id, doc_type, doc_name, file_ref, status, verified_by, notes, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const e of allEmpRows) {
    const stObj = structsLookup[e.struct];
    const comps = stObj ? stObj.components : getDefaultComponents(e.country_code);
    const brk = computePercentageBreakup(e.gross, comps);
    insertEmpRev.run(
      e.id, e.country_code, e.currency_code, e.doj, e.struct,
      stObj?.name || 'Standard', e.gross, JSON.stringify(comps), JSON.stringify(brk),
      'Initial onboarding compensation allocation', nowIso
    );
    insertDoc.run(e.id, 'Offer Letter', `${e.code}_Signed_Offer_Letter.pdf`, `/docs/${e.code}/offer.pdf`, 'Verified', e.country_code === 'IN' ? 'Meera Krishnan' : 'Sana Tariq', 'Signed counter-copy archived.', e.doj);
    insertDoc.run(e.id, e.country_code === 'IN' ? 'PAN & Aadhaar KYC' : 'CNIC & NTN Tax Filing', `${e.code}_Identity_KYC.pdf`, `/docs/${e.code}/kyc.pdf`, e.status === 'On Probation' ? 'Pending Verification' : 'Verified', e.country_code === 'IN' ? 'Priya Nair' : 'Mariam Iqbal', 'Statutory identity record.', e.doj);
    if (e.type === 'Full-Time') {
      insertDoc.run(e.id, 'NDA & IP Agreement', `${e.code}_NDA_Agreement.pdf`, `/docs/${e.code}/nda.pdf`, 'Verified', 'Legal Ops', 'Standard bilateral corporate NDA.', e.doj);
    }
  }

  // 10. Users (RBAC + Demo Accounts)
  const insertUser = db.prepare(`
    INSERT INTO users (email, password_hash, full_name, role, country_scope, employee_id, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const adminUserId = Number(insertUser.run('admin@nexorahrms.com', hashPassword('Admin@123'), 'Aarav Singhal', ROLES.GLOBAL_ADMIN, 'ALL', null, nowIso).lastInsertRowid);
  insertUser.run('hr.india@nexorahrms.com', hashPassword('India@123'), 'Meera Krishnan', ROLES.HR_INDIA, 'IN', empMap['NX-IN-002'], nowIso);
  insertUser.run('hr.pakistan@nexorahrms.com', hashPassword('Pakistan@123'), 'Sana Tariq', ROLES.HR_PAKISTAN, 'PK', empMap['NX-PK-002'], nowIso);
  insertUser.run('manager@nexorahrms.com', hashPassword('Manager@123'), 'Vikramaditya Rao', ROLES.MANAGER, 'ALL', empMap['NX-IN-001'], nowIso);
  insertUser.run('arjun.mehta@nexorahrms.com', hashPassword('Employee@123'), 'Arjun Mehta', ROLES.EMPLOYEE, 'IN', empMap['NX-IN-003'], nowIso);
  insertUser.run('ayesha.khan@nexorahrms.com', hashPassword('Employee@123'), 'Ayesha Khan', ROLES.EMPLOYEE, 'PK', empMap['NX-PK-003'], nowIso);

  // 11. Leave Balances & Leave Requests
  const insertBal = db.prepare(`
    INSERT INTO leave_balances (employee_id, policy_id, year, allocated, used, pending)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const allPolicies = db.prepare('SELECT * FROM leave_policies').all();
  for (const e of allEmpRows) {
    const cPolicies = allPolicies.filter(p => p.country_code === e.country_code);
    for (const p of cPolicies) {
      const used = p.code === 'LWP' ? (rand() > 0.85 ? 1 : 0) : Math.floor(rand() * Math.min(5, p.annual_quota * 0.45));
      insertBal.run(e.id, p.id, curYear, p.annual_quota, used, 0);
    }
  }

  const insertLeave = db.prepare(`
    INSERT INTO leave_requests (employee_id, country_code, policy_id, start_date, end_date, total_days, half_day, reason, status, applied_at, reviewed_by, reviewed_at, review_comment)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const leaveSeeds = [
    // Today on leave (Approved)
    { code: 'NX-IN-005', pol: 'SL', start: todayIso, end: todayIso, days: 1, reason: 'Viral fever and medical consultation', status: 'Approved', rev: 'Vikramaditya Rao' },
    { code: 'NX-PK-008', pol: 'CL', start: todayIso, end: todayIso, days: 1, reason: 'Family commitment in Rawalpindi', status: 'Approved', rev: 'Bilal Mahmood' },
    // Pending applications
    { code: 'NX-IN-003', pol: 'EL', start: isoDate(curYear, curMonth, Math.min(28, curDay + 5)), end: isoDate(curYear, curMonth, Math.min(28, curDay + 7)), days: 3, reason: 'Planned year-end family vacation', status: 'Pending', rev: null },
    { code: 'NX-IN-009', pol: 'CL', start: isoDate(curYear, curMonth, Math.min(28, curDay + 2)), end: isoDate(curYear, curMonth, Math.min(28, curDay + 2)), days: 1, reason: 'Personal documentation appointment', status: 'Pending', rev: null },
    { code: 'NX-IN-012', pol: 'SL', start: isoDate(curYear, curMonth, Math.min(28, curDay + 1)), end: isoDate(curYear, curMonth, Math.min(28, curDay + 1)), days: 1, reason: 'Dental surgery follow-up', status: 'Pending', rev: null },
    { code: 'NX-PK-003', pol: 'AL', start: isoDate(curYear, curMonth, Math.min(28, curDay + 4)), end: isoDate(curYear, curMonth, Math.min(28, curDay + 6)), days: 3, reason: 'Annual family trip to Northern Areas', status: 'Pending', rev: null },
    { code: 'NX-PK-006', pol: 'CL', start: isoDate(curYear, curMonth, Math.min(28, curDay + 3)), end: isoDate(curYear, curMonth, Math.min(28, curDay + 3)), days: 1, reason: 'Attending sibling convocation ceremony', status: 'Pending', rev: null },
    { code: 'NX-PK-010', pol: 'EID', start: isoDate(curYear, curMonth, Math.min(28, curDay + 10)), end: isoDate(curYear, curMonth, Math.min(28, curDay + 11)), days: 2, reason: 'Festival travel to hometown', status: 'Pending', rev: null },
    // Historical approved & rejected
    { code: 'NX-IN-006', pol: 'EL', start: isoDate(curYear, Math.max(1, curMonth - 1), 10), end: isoDate(curYear, Math.max(1, curMonth - 1), 12), days: 3, reason: 'Diwali travel home', status: 'Approved', rev: 'Meera Krishnan' },
    { code: 'NX-IN-010', pol: 'LWP', start: isoDate(curYear, curMonth, 4), end: isoDate(curYear, curMonth, 5), days: 2, reason: 'Extended personal emergency leave', status: 'Approved', rev: 'Vikramaditya Rao' },
    { code: 'NX-PK-004', pol: 'SL', start: isoDate(curYear, Math.max(1, curMonth - 1), 14), end: isoDate(curYear, Math.max(1, curMonth - 1), 15), days: 2, reason: 'Doctor-advised rest', status: 'Approved', rev: 'Bilal Mahmood' },
    { code: 'NX-PK-013', pol: 'LWP', start: isoDate(curYear, curMonth, 7), end: isoDate(curYear, curMonth, 7), days: 1, reason: 'Unpaid personal day', status: 'Approved', rev: 'Tariq Qureshi' },
    { code: 'NX-IN-014', pol: 'CL', start: isoDate(curYear, Math.max(1, curMonth - 1), 22), end: isoDate(curYear, Math.max(1, curMonth - 1), 23), days: 2, reason: 'Overlapping release window request', status: 'Rejected', rev: 'Karan Malhotra' },
    { code: 'NX-PK-009', pol: 'AL', start: isoDate(curYear, Math.max(1, curMonth - 2), 18), end: isoDate(curYear, Math.max(1, curMonth - 2), 21), days: 4, reason: 'Client summit conflict', status: 'Rejected', rev: 'Bilal Mahmood' },
  ];

  const onLeaveTodaySet = new Set();
  const updateBalPending = db.prepare(`UPDATE leave_balances SET pending = pending + ? WHERE employee_id = ? AND policy_id = ? AND year = ?`);
  for (const lr of leaveSeeds) {
    const emp = allEmpRows.find(e => e.code === lr.code);
    if (!emp) continue;
    const polId = policyMap[emp.country_code][lr.pol];
    insertLeave.run(
      emp.id, emp.country_code, polId, lr.start, lr.end, lr.days, 0,
      lr.reason, lr.status,
      new Date(now.getTime() - (3 + Math.floor(rand() * 14)) * 86400000).toISOString(),
      lr.rev,
      lr.rev ? new Date(now.getTime() - 86400000).toISOString() : null,
      lr.status === 'Rejected' ? 'Reschedule requested due to sprint/client deadline.' : (lr.status === 'Approved' ? 'Approved — coverage confirmed.' : null)
    );
    if (lr.status === 'Pending') {
      updateBalPending.run(lr.days, emp.id, polId, curYear);
    }
    if (lr.status === 'Approved' && lr.start <= todayIso && lr.end >= todayIso) {
      onLeaveTodaySet.add(emp.id);
    }
  }

  // 12. Attendance Records (past 5 months + current month up to today)
  const insertAtt = db.prepare(`
    INSERT OR IGNORE INTO attendance_records
    (employee_id, country_code, work_date, status, check_in, check_out, work_hours, overtime_hours, late_minutes, source, notes, is_regularized, regularized_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const missingTodayCodes = new Set(['NX-IN-011', 'NX-IN-017', 'NX-PK-014']);
  const absentTodayCodes = new Set(['NX-IN-019', 'NX-PK-013']);
  const holidayDatesByCountry = {
    IN: new Set(holidayList.filter(h => h[0] === 'IN' && h[5] === 0).map(h => h[2])),
    PK: new Set(holidayList.filter(h => h[0] === 'PK' && h[5] === 0).map(h => h[2])),
  };

  const activeEmployees = allEmpRows.filter(e => e.status !== 'Inactive');

  for (let delta = -4; delta <= 0; delta++) {
    const { year: y, month: m } = addMonths(curYear, curMonth, delta);
    const maxDay = delta === 0 ? curDay : new Date(y, m, 0).getDate();

    for (let d = 1; d <= maxDay; d++) {
      const dt = new Date(y, m - 1, d);
      const dow = dt.getDay();
      if (dow === 0 || dow === 6) continue;
      const dateIso = isoDate(y, m, d);
      const isToday = delta === 0 && d === curDay;

      for (const emp of activeEmployees) {
        if (dateIso < emp.doj) continue;
        if (holidayDatesByCountry[emp.country_code].has(dateIso)) {
          insertAtt.run(emp.id, emp.country_code, dateIso, 'Holiday', null, null, 0, 0, 0, 'Calendar', 'Official Public Holiday', 0, null);
          continue;
        }

        if (isToday) {
          if (missingTodayCodes.has(emp.code)) {
            // Intentionally omitted -> surfaces as Missing Attendance!
            continue;
          }
          if (onLeaveTodaySet.has(emp.id)) {
            insertAtt.run(emp.id, emp.country_code, dateIso, 'On Leave', null, null, 0, 0, 0, 'Leave System', 'Approved leave', 0, null);
            continue;
          }
          if (absentTodayCodes.has(emp.code)) {
            insertAtt.run(emp.id, emp.country_code, dateIso, 'Absent', null, null, 0, 0, 0, 'Biometric', 'Unplanned absence', 0, null);
            continue;
          }
          const isLate = emp.code === 'NX-IN-013' || emp.code === 'NX-PK-011';
          const isWfh = emp.mode === 'Remote' || (emp.mode === 'Hybrid' && rand() > 0.55);
          insertAtt.run(
            emp.id, emp.country_code, dateIso,
            isLate ? 'Late' : (isWfh ? 'Remote' : 'Present'),
            isLate ? '09:42' : '09:05',
            '18:10',
            isLate ? 8.1 : 8.5,
            0,
            isLate ? 27 : 0,
            isWfh ? 'Web ESS' : 'Biometric',
            isWfh ? 'Logged via Employee Portal' : null,
            0, null
          );
          continue;
        }

        // Historical weekday record
        const r = rand();
        let status = 'Present';
        let checkIn = '09:02';
        let checkOut = '18:05';
        let hours = 8.4;
        let ot = 0;
        let late = 0;

        if (r < 0.032) {
          status = 'Absent'; checkIn = null; checkOut = null; hours = 0;
        } else if (r < 0.075) {
          status = 'On Leave'; checkIn = null; checkOut = null; hours = 0;
        } else if (r < 0.13) {
          status = 'Late'; checkIn = '09:38'; checkOut = '18:15'; hours = 8.0; late = 23;
        } else if (r < 0.155) {
          status = 'Half Day'; checkIn = '09:10'; checkOut = '13:30'; hours = 4.3;
        } else if (r < 0.42 || emp.mode === 'Remote') {
          status = 'Remote'; checkIn = '09:00'; checkOut = '18:00'; hours = 8.5;
          if (rand() > 0.88) ot = 1.5;
        } else {
          if (rand() > 0.90) ot = 2.0;
        }

        insertAtt.run(emp.id, emp.country_code, dateIso, status, checkIn, checkOut, hours, ot, late, status === 'Remote' ? 'Web ESS' : 'Biometric', null, 0, null);
      }
    }
  }

  // 13. Payroll Runs (4 historical months Disbursed + current month IN Pending Approval, PK Calculated)
  const insertRun = db.prepare(`
    INSERT INTO payroll_runs (
      run_code, country_code, currency_code, period_year, period_month, status,
      total_employees, total_gross, total_deductions, total_net, total_employer_contrib,
      prepared_by, submitted_at, approved_by, approved_at, disbursed_at, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO payroll_items (
      run_id, employee_id, country_code, currency_code, working_days, paid_days,
      present_days, paid_leave_days, absent_lop_days, overtime_hours, bonus_amount, manual_deduction,
      earnings_json, deductions_json, employer_contrib_json, gross_earnings, total_deductions,
      lop_deduction, net_pay, employer_total_cost, override_note, payment_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const countries = db.prepare('SELECT * FROM countries').all();
  const structsById = {};
  db.prepare('SELECT * FROM salary_structures').all().forEach(s => {
    structsById[s.id] = JSON.parse(s.components_json);
  });

  for (let delta = -4; delta <= 0; delta++) {
    const { year: py, month: pm } = addMonths(curYear, curMonth, delta);
    const monthStr = `${py}-${String(pm).padStart(2, '0')}`;

    for (const c of countries) {
      const cEmps = allEmpRows.filter(e => e.country_code === c.code && e.doj <= `${monthStr}-28` && (!e.exitDate || e.exitDate >= `${monthStr}-01`));
      const workingDays = getMonthWorkingDays(py, pm, c.code);
      const status = delta < 0 ? 'Disbursed' : (c.code === 'IN' ? 'Pending Approval' : 'Calculated');
      const runCode = `PR-${c.code}-${py}${String(pm).padStart(2, '0')}`;

      const preparedBy = c.code === 'IN' ? 'Priya Nair' : 'Mariam Iqbal';
      const approvedBy = delta < 0 ? (c.code === 'IN' ? 'Meera Krishnan' : 'Bilal Mahmood') : null;
      const runDateIso = new Date(py, pm - 1, Math.min(28, delta === 0 ? curDay : 27)).toISOString();

      const runRes = insertRun.run(
        runCode, c.code, c.currency_code, py, pm, status,
        0, 0, 0, 0, 0,
        preparedBy,
        status === 'Pending Approval' || status === 'Disbursed' ? runDateIso : null,
        approvedBy,
        status === 'Disbursed' ? runDateIso : null,
        status === 'Disbursed' ? new Date(py, pm - 1, 29).toISOString() : null,
        delta === 0
          ? (c.code === 'IN' ? 'Submitted for Final Global HR / CFO Approval.' : 'Draft calculations ready for review prior to submission.')
          : 'Monthly corporate salary disbursement completed via bank batch.',
        runDateIso, runDateIso
      );
      const runId = Number(runRes.lastInsertRowid);

      let totGross = 0, totDed = 0, totNet = 0, totEr = 0;

      for (const emp of cEmps) {
        const absentRow = db.prepare(`
          SELECT
            SUM(CASE WHEN status IN ('Present','Remote','Late') THEN 1 WHEN status = 'Half Day' THEN 0.5 ELSE 0 END) AS present_cnt,
            SUM(CASE WHEN status = 'On Leave' THEN 1 ELSE 0 END) AS leave_cnt,
            SUM(CASE WHEN status = 'Absent' THEN 1 WHEN status = 'Half Day' THEN 0.5 ELSE 0 END) AS absent_cnt,
            SUM(COALESCE(overtime_hours, 0)) AS ot_hrs
          FROM attendance_records
          WHERE employee_id = ? AND work_date LIKE ?
        `).get(emp.id, `${monthStr}-%`);

        const presentDays = Number(absentRow?.present_cnt || Math.max(0, workingDays - 1));
        const paidLeaveDays = Number(absentRow?.leave_cnt || 0);
        const lopDays = delta === 0
          ? Math.min(2, Number(absentRow?.absent_cnt || 0))
          : (rand() > 0.88 ? 1 : 0);
        const otHrs = Number(absentRow?.ot_hrs || 0);
        const bonus = (delta === -1 && (emp.dept === 'SLS' || emp.code === 'NX-IN-003' || emp.code === 'NX-PK-003'))
          ? (c.code === 'IN' ? 15000 : 35000)
          : 0;

        const calc = calculateEmployeePayroll({
          employee: {
            ...emp,
            monthly_gross_ctc: emp.gross,
            employment_type: emp.type,
            salary_structure_id: emp.struct,
          },
          country: c,
          structureComponents: structsById[emp.struct] || getDefaultComponents(c.code),
          workingDays,
          presentDays,
          paidLeaveDays,
          absentLopDays: lopDays,
          overtimeHours: otHrs,
          bonusAmount: bonus,
        });

        insertItem.run(
          runId, emp.id, c.code, c.currency_code,
          calc.working_days, calc.paid_days, calc.present_days, calc.paid_leave_days, calc.absent_lop_days,
          calc.overtime_hours, calc.bonus_amount, calc.manual_deduction,
          JSON.stringify(calc.earnings), JSON.stringify(calc.deductions), JSON.stringify(calc.employer_contrib),
          calc.gross_earnings, calc.total_deductions, calc.lop_deduction, calc.net_pay, calc.employer_total_cost,
          bonus > 0 ? 'Q4 performance milestone bonus included' : null,
          status === 'Disbursed' ? 'Paid' : 'Pending'
        );

        totGross += calc.gross_earnings;
        totDed += calc.total_deductions;
        totNet += calc.net_pay;
        totEr += calc.employer_total_cost - (calc.gross_earnings - calc.lop_deduction);
      }

      db.prepare(`
        UPDATE payroll_runs
        SET total_employees = ?, total_gross = ?, total_deductions = ?, total_net = ?, total_employer_contrib = ?
        WHERE id = ?
      `).run(cEmps.length, Math.round(totGross), Math.round(totDed), Math.round(totNet), Math.round(totEr), runId);
    }
  }

  // 14. Notifications & Initial Audit Logs
  addNotification({
    roleScope: 'GLOBAL_ADMIN',
    countryScope: 'IN',
    title: 'India Payroll Awaiting Approval',
    message: `Payroll run PR-IN-${curYear}${String(curMonth).padStart(2, '0')} (INR) has been submitted by Priya Nair for final sign-off.`,
    category: 'payroll',
    severity: 'warning',
    linkTab: 'payroll',
  });
  addNotification({
    roleScope: 'GLOBAL_ADMIN',
    countryScope: 'ALL',
    title: '6 Pending Leave Applications',
    message: '3 India and 3 Pakistan leave requests are awaiting manager or HR approval.',
    category: 'leave',
    severity: 'info',
    linkTab: 'leaves',
  });
  addNotification({
    roleScope: 'GLOBAL_ADMIN',
    countryScope: 'ALL',
    title: 'Missing Attendance Detected Today',
    message: '3 active employees have not logged check-in records for today.',
    category: 'attendance',
    severity: 'warning',
    linkTab: 'attendance',
  });

  logAudit({
    user: { id: adminUserId, full_name: 'Priya Nair', role: ROLES.HR_INDIA },
    action: 'PAYROLL_SUBMITTED',
    entityType: 'payroll_run',
    entityId: `PR-IN-${curYear}${String(curMonth).padStart(2, '0')}`,
    countryCode: 'IN',
    details: { currency: 'INR', note: 'Submitted India monthly payroll run for CFO/Admin approval.' },
  });
  logAudit({
    user: { id: adminUserId, full_name: 'Mariam Iqbal', role: ROLES.HR_PAKISTAN },
    action: 'PAYROLL_CALCULATED',
    entityType: 'payroll_run',
    entityId: `PR-PK-${curYear}${String(curMonth).padStart(2, '0')}`,
    countryCode: 'PK',
    details: { currency: 'PKR', note: 'Calculated Pakistan monthly payroll run with EOBI & FBR tax slabs.' },
  });
  logAudit({
    user: { id: adminUserId, full_name: 'Aarav Singhal', role: ROLES.GLOBAL_ADMIN },
    action: 'FX_RATE_UPDATED',
    entityType: 'fx_rate',
    entityId: 'USD-INR-PKR',
    countryCode: null,
    details: { usd_to_inr: 84.50, usd_to_pkr: 278.40, effective_date: todayIso },
  });

  return true;
}

// Allow running directly: node server/seed.js --reset
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const reset = process.argv.includes('--reset');
  const seeded = seedDatabase({ reset });
  console.log(seeded ? 'Database seeded successfully.' : 'Database already contains data. Use --reset to re-seed.');
}
