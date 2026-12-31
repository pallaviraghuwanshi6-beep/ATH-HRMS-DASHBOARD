import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OFFICIAL_BRANDING } from './branding.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const DB_PATH = process.env.HRMS_DB_PATH || path.join(DATA_DIR, 'nexora_hrms.sqlite');
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`PRAGMA journal_mode = WAL;`);
db.exec(`PRAGMA foreign_keys = ON;`);
db.exec(`PRAGMA busy_timeout = 5000;`);

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS organizations (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      domain TEXT,
      headquarters TEXT,
      support_email TEXT,
      current_period_year INTEGER NOT NULL,
      current_period_month INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS countries (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      legal_entity_name TEXT NOT NULL,
      entity_address TEXT NOT NULL,
      registration_no TEXT,
      tax_id_label TEXT NOT NULL,
      bank_routing_label TEXT NOT NULL,
      currency_code TEXT NOT NULL,
      currency_symbol TEXT NOT NULL,
      locale TEXT NOT NULL,
      fiscal_year_start_month INTEGER NOT NULL DEFAULT 4,
      timezone TEXT NOT NULL,
      work_week_json TEXT NOT NULL,
      statutory_config_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fx_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      base_currency TEXT NOT NULL,
      quote_currency TEXT NOT NULL,
      rate REAL NOT NULL,
      source TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(base_currency, quote_currency)
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      head_name TEXT,
      cost_center TEXT
    );

    CREATE TABLE IF NOT EXISTS salary_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code TEXT NOT NULL REFERENCES countries(code),
      name TEXT NOT NULL,
      description TEXT,
      is_default INTEGER NOT NULL DEFAULT 0,
      components_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(country_code, name)
    );

    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#1E3A8A',
      avatar_initials TEXT NOT NULL,
      date_of_birth TEXT,
      gender TEXT,
      country_code TEXT NOT NULL REFERENCES countries(code),
      currency_code TEXT NOT NULL,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      designation TEXT NOT NULL,
      manager_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      date_of_joining TEXT NOT NULL,
      employment_type TEXT NOT NULL,
      employment_status TEXT NOT NULL DEFAULT 'Active',
      work_location TEXT NOT NULL,
      work_mode TEXT NOT NULL DEFAULT 'Hybrid',
      probation_months INTEGER NOT NULL DEFAULT 3,
      confirmation_date TEXT,
      date_of_exit TEXT,
      notice_period_days INTEGER NOT NULL DEFAULT 30,
      monthly_gross_ctc REAL NOT NULL,
      salary_structure_id INTEGER REFERENCES salary_structures(id),
      bank_name TEXT,
      bank_account_no TEXT,
      bank_routing_code TEXT,
      tax_id TEXT,
      emergency_contact_name TEXT,
      emergency_contact_relation TEXT,
      emergency_contact_phone TEXT,
      address_line TEXT,
      city TEXT,
      state_province TEXT,
      postal_code TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employee_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL,
      doc_name TEXT NOT NULL,
      file_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Verified',
      expiry_date TEXT,
      verified_by TEXT,
      notes TEXT,
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      country_scope TEXT NOT NULL DEFAULT 'ALL',
      employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      country_code TEXT NOT NULL REFERENCES countries(code),
      work_date TEXT NOT NULL,
      status TEXT NOT NULL,
      check_in TEXT,
      check_out TEXT,
      work_hours REAL NOT NULL DEFAULT 0,
      overtime_hours REAL NOT NULL DEFAULT 0,
      late_minutes INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'System',
      notes TEXT,
      is_regularized INTEGER NOT NULL DEFAULT 0,
      regularized_by TEXT,
      UNIQUE(employee_id, work_date)
    );

    CREATE TABLE IF NOT EXISTS leave_policies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code TEXT NOT NULL REFERENCES countries(code),
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      annual_quota REAL NOT NULL,
      carry_forward_limit REAL NOT NULL DEFAULT 0,
      is_paid INTEGER NOT NULL DEFAULT 1,
      requires_document INTEGER NOT NULL DEFAULT 0,
      min_notice_days INTEGER NOT NULL DEFAULT 0,
      description TEXT,
      UNIQUE(country_code, code)
    );

    CREATE TABLE IF NOT EXISTS leave_balances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      policy_id INTEGER NOT NULL REFERENCES leave_policies(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      allocated REAL NOT NULL,
      used REAL NOT NULL DEFAULT 0,
      pending REAL NOT NULL DEFAULT 0,
      UNIQUE(employee_id, policy_id, year)
    );

    CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      country_code TEXT NOT NULL REFERENCES countries(code),
      policy_id INTEGER NOT NULL REFERENCES leave_policies(id),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      total_days REAL NOT NULL,
      half_day INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      applied_at TEXT NOT NULL,
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_comment TEXT
    );

    CREATE TABLE IF NOT EXISTS payroll_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_code TEXT NOT NULL UNIQUE,
      country_code TEXT NOT NULL REFERENCES countries(code),
      currency_code TEXT NOT NULL,
      period_year INTEGER NOT NULL,
      period_month INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft',
      total_employees INTEGER NOT NULL DEFAULT 0,
      total_gross REAL NOT NULL DEFAULT 0,
      total_deductions REAL NOT NULL DEFAULT 0,
      total_net REAL NOT NULL DEFAULT 0,
      total_employer_contrib REAL NOT NULL DEFAULT 0,
      prepared_by TEXT,
      submitted_at TEXT,
      approved_by TEXT,
      approved_at TEXT,
      disbursed_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(country_code, period_year, period_month)
    );

    CREATE TABLE IF NOT EXISTS payroll_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      country_code TEXT NOT NULL REFERENCES countries(code),
      currency_code TEXT NOT NULL,
      working_days REAL NOT NULL,
      paid_days REAL NOT NULL,
      present_days REAL NOT NULL,
      paid_leave_days REAL NOT NULL,
      absent_lop_days REAL NOT NULL,
      overtime_hours REAL NOT NULL DEFAULT 0,
      bonus_amount REAL NOT NULL DEFAULT 0,
      manual_deduction REAL NOT NULL DEFAULT 0,
      earnings_json TEXT NOT NULL,
      deductions_json TEXT NOT NULL,
      employer_contrib_json TEXT NOT NULL,
      gross_earnings REAL NOT NULL,
      total_deductions REAL NOT NULL,
      lop_deduction REAL NOT NULL DEFAULT 0,
      net_pay REAL NOT NULL,
      employer_total_cost REAL NOT NULL,
      override_note TEXT,
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      UNIQUE(run_id, employee_id)
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code TEXT NOT NULL REFERENCES countries(code),
      name TEXT NOT NULL,
      holiday_date TEXT NOT NULL,
      holiday_type TEXT NOT NULL,
      region TEXT DEFAULT 'National',
      is_optional INTEGER NOT NULL DEFAULT 0,
      description TEXT,
      UNIQUE(country_code, holiday_date, name)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      role_scope TEXT,
      country_scope TEXT DEFAULT 'ALL',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0,
      link_tab TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      country_code TEXT,
      details_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_employees_country ON employees(country_code);
    CREATE INDEX IF NOT EXISTS idx_employees_dept ON employees(department_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance_records(work_date);
    CREATE INDEX IF NOT EXISTS idx_attendance_emp_date ON attendance_records(employee_id, work_date);
    CREATE INDEX IF NOT EXISTS idx_leave_req_status ON leave_requests(status, country_code);
    CREATE INDEX IF NOT EXISTS idx_payroll_runs_period ON payroll_runs(period_year, period_month, country_code);
    CREATE INDEX IF NOT EXISTS idx_payroll_items_emp ON payroll_items(employee_id);
    CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays(holiday_date, country_code);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS salary_structure_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      structure_id INTEGER NOT NULL REFERENCES salary_structures(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      country_code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'Standard',
      components_json TEXT NOT NULL,
      changed_by TEXT,
      change_note TEXT,
      effective_from TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employee_salary_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      country_code TEXT NOT NULL,
      currency_code TEXT NOT NULL,
      effective_from TEXT NOT NULL,
      salary_structure_id INTEGER REFERENCES salary_structures(id),
      structure_name TEXT,
      monthly_gross_ctc REAL NOT NULL,
      components_snapshot_json TEXT NOT NULL,
      computed_breakup_json TEXT NOT NULL,
      revision_reason TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payslip_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payroll_item_id INTEGER NOT NULL REFERENCES payroll_items(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      run_id INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      country_code TEXT NOT NULL,
      currency_code TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      reason TEXT,
      generated_by TEXT,
      generated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_emp_sal_rev ON employee_salary_revisions(employee_id, effective_from DESC);
    CREATE INDEX IF NOT EXISTS idx_payslip_ver ON payslip_versions(payroll_item_id, version DESC);
  `);

  // Safe additive column migrations for existing databases
  const safeAddCol = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
    }
  };

  safeAddCol('countries', 'logo_data_url', 'TEXT');
  safeAddCol('countries', 'signatory_name', 'TEXT');
  safeAddCol('countries', 'signatory_title', 'TEXT');
  safeAddCol('countries', 'signatory_image_url', 'TEXT');
  safeAddCol('countries', 'payslip_zero_display', "TEXT NOT NULL DEFAULT 'dash'");

  safeAddCol('salary_structures', 'category', "TEXT NOT NULL DEFAULT 'Standard'");
  safeAddCol('salary_structures', 'version', 'INTEGER NOT NULL DEFAULT 1');
  safeAddCol('salary_structures', 'effective_from', 'TEXT');
  safeAddCol('salary_structures', 'updated_at', 'TEXT');

  safeAddCol('payroll_items', 'payment_remark', 'TEXT');
  safeAddCol('payroll_items', 'payslip_version', 'INTEGER NOT NULL DEFAULT 1');
  safeAddCol('payroll_items', 'payslip_generated_at', 'TEXT');
  safeAddCol('payroll_items', 'payslip_generated_by', 'TEXT');

  // Enforce authoritative official branding from the master reference PDF on existing rows
  db.prepare(`
    UPDATE organizations
    SET name = ?, short_name = ?, domain = 'artstoheartsproject.com', support_email = 'hr@artstoheartsproject.com', headquarters = ?, updated_at = ?
    WHERE id = 1 AND (name LIKE '%Nexora%' OR domain LIKE '%nexora%' OR support_email LIKE '%nexora%')
  `).run(OFFICIAL_BRANDING.company_name, OFFICIAL_BRANDING.short_name, OFFICIAL_BRANDING.headquarters, new Date().toISOString());

  db.prepare(`
    UPDATE countries
    SET legal_entity_name = ?, entity_address = ?, logo_data_url = COALESCE(NULLIF(logo_data_url, ''), ?)
    WHERE legal_entity_name LIKE '%Nexora%' OR logo_data_url IS NULL OR logo_data_url = ''
  `).run(OFFICIAL_BRANDING.company_name, OFFICIAL_BRANDING.registered_address, OFFICIAL_BRANDING.logo_url);
}

export function logAudit({ user, action, entityType, entityId = null, countryCode = null, details = null }) {
  db.prepare(`
    INSERT INTO audit_logs (actor_user_id, actor_name, actor_role, action, entity_type, entity_id, country_code, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    user?.id ?? null,
    user?.full_name ?? 'System',
    user?.role ?? 'SYSTEM',
    action,
    entityType,
    entityId != null ? String(entityId) : null,
    countryCode,
    details ? JSON.stringify(details) : null,
    new Date().toISOString()
  );
}

export function addNotification({ userId = null, roleScope = null, countryScope = 'ALL', title, message, category = 'system', severity = 'info', linkTab = null }) {
  db.prepare(`
    INSERT INTO notifications (user_id, role_scope, country_scope, title, message, category, severity, is_read, link_tab, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(userId, roleScope, countryScope, title, message, category, severity, linkTab, new Date().toISOString());
}

export function getMonthWorkingDays(year, month, countryCode = 'IN') {
  // Standard Mon-Fri working days minus public mandatory holidays in that month
  const daysInMonth = new Date(year, month, 0).getDate();
  const holidayRows = db.prepare(`
    SELECT holiday_date FROM holidays
    WHERE country_code = ? AND is_optional = 0
      AND holiday_date LIKE ?
  `).all(countryCode, `${year}-${String(month).padStart(2, '0')}-%`);
  const holidaySet = new Set(holidayRows.map(h => h.holiday_date));

  let workDays = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month - 1, d);
    const dow = dt.getDay();
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (dow !== 0 && dow !== 6 && !holidaySet.has(iso)) {
      workDays++;
    }
  }
  return Math.max(workDays, 20);
}
