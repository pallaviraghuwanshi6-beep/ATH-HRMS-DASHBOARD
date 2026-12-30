export type UserRole = 'GLOBAL_ADMIN' | 'HR_INDIA' | 'HR_PAKISTAN' | 'MANAGER' | 'EMPLOYEE';

export type NavTab =
  | 'overview'
  | 'employees'
  | 'attendance'
  | 'leaves'
  | 'payroll'
  | 'structures'
  | 'payslips'
  | 'holidays'
  | 'reports'
  | 'settings'
  | 'users'
  | 'ess';

export interface Organization {
  id: number;
  name: string;
  short_name: string;
  domain: string;
  headquarters: string;
  support_email: string;
  current_period_year: number;
  current_period_month: number;
}

export interface CountryConfig {
  code: string;
  name: string;
  legal_entity_name: string;
  entity_address: string;
  registration_no?: string;
  tax_id_label: string;
  bank_routing_label: string;
  currency_code: string;
  currency_symbol: string;
  locale: string;
  fiscal_year_start_month: number;
  timezone: string;
  work_week?: string[];
  statutory_config?: Record<string, any>;
  logo_data_url?: string | null;
  signatory_name?: string | null;
  signatory_title?: string | null;
  signatory_image_url?: string | null;
  payslip_zero_display?: 'dash' | 'zero';
  is_active: number;
}

export interface Department {
  id: number;
  name: string;
  code: string;
  head_name?: string;
  cost_center?: string;
}

export interface SalaryStructure {
  id: number;
  country_code: string;
  name: string;
  category?: string;
  description?: string;
  is_default: number;
  version?: number;
  effective_from?: string;
  updated_at?: string;
  components: { code: string; label: string; percent: number; taxable?: boolean; include_in_gross?: boolean }[];
}

export interface FxRate {
  id: number;
  base_currency: string;
  quote_currency: string;
  rate: number;
  source: string;
  effective_date: string;
  updated_by?: string;
  updated_at?: string;
}

export interface LeavePolicy {
  id: number;
  country_code: string;
  country_name?: string;
  code: string;
  name: string;
  annual_quota: number;
  carry_forward_limit: number;
  is_paid: number;
  requires_document: number;
  min_notice_days: number;
  description?: string;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  country_scope: string;
  employee_id: number | null;
  last_login_at?: string;
  role_meta?: {
    label: string;
    description: string;
    permissions: string[];
  };
  employee?: {
    id: number;
    employee_code: string;
    full_name: string;
    designation: string;
    country_code: string;
    currency_code: string;
    department_id: number;
    department_name: string;
    avatar_color: string;
    avatar_initials: string;
    work_location: string;
  } | null;
}

export interface Employee {
  id: number;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string;
  avatar_color: string;
  avatar_initials: string;
  date_of_birth?: string;
  gender?: string;
  country_code: string;
  country_name?: string;
  currency_code: string;
  currency_symbol?: string;
  department_id: number;
  department_name?: string;
  department_code?: string;
  designation: string;
  manager_id?: number | null;
  manager_name?: string;
  manager_code?: string;
  date_of_joining: string;
  employment_type: string;
  employment_status: string;
  work_location: string;
  work_mode: string;
  probation_months: number;
  confirmation_date?: string | null;
  date_of_exit?: string | null;
  notice_period_days: number;
  monthly_gross_ctc: number | null;
  salary_structure_id?: number | null;
  salary_structure_name?: string;
  bank_name?: string;
  bank_account_no?: string;
  bank_routing_code?: string;
  tax_id?: string;
  emergency_contact_name?: string;
  emergency_contact_relation?: string;
  emergency_contact_phone?: string;
  address_line?: string;
  city?: string;
  state_province?: string;
  postal_code?: string;
  legal_entity_name?: string;
  tax_id_label?: string;
  bank_routing_label?: string;
  salary_components?: { code: string; label: string; percent: number; taxable?: boolean }[];
}

export interface PayrollRun {
  id: number;
  run_code: string;
  country_code: string;
  country_name?: string;
  currency_code: string;
  currency_symbol?: string;
  legal_entity_name?: string;
  period_year: number;
  period_month: number;
  status: 'Draft' | 'Calculated' | 'Pending Approval' | 'Approved' | 'Disbursed';
  total_employees: number;
  total_gross: number;
  total_deductions: number;
  total_net: number;
  total_employer_contrib: number;
  prepared_by?: string;
  submitted_at?: string;
  approved_by?: string;
  approved_at?: string;
  disbursed_at?: string;
  notes?: string;
}

export interface PayrollLineItem {
  id: number;
  run_id: number;
  employee_id: number;
  employee_code: string;
  full_name: string;
  designation: string;
  department_name: string;
  employment_type: string;
  country_code: string;
  currency_code: string;
  avatar_color?: string;
  avatar_initials?: string;
  working_days: number;
  paid_days: number;
  present_days: number;
  paid_leave_days: number;
  absent_lop_days: number;
  overtime_hours: number;
  bonus_amount: number;
  manual_deduction: number;
  earnings: { code: string; label: string; amount: number; taxable?: boolean }[];
  deductions: { code: string; label: string; amount: number; type?: string }[];
  employer_contrib: { code: string; label: string; amount: number }[];
  gross_earnings: number;
  total_deductions: number;
  lop_deduction: number;
  net_pay: number;
  employer_total_cost: number;
  override_note?: string;
  payment_status: string;
  bank_name?: string;
  bank_account_no?: string;
  bank_routing_code?: string;
  tax_id?: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  category: string;
  severity: 'info' | 'warning' | 'success' | 'danger';
  is_read: number;
  link_tab?: NavTab;
  country_scope: string;
  created_at: string;
}

export interface BootstrapData {
  organization: Organization;
  countries: CountryConfig[];
  departments: Department[];
  salary_structures: SalaryStructure[];
  fx_rates: FxRate[];
  leave_policies: LeavePolicy[];
}
