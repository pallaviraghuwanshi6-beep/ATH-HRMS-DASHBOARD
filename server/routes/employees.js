import express from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRoles, resolveCountryScope, canAccessCountry, ROLES } from '../auth.js';
import { computePercentageBreakup, getDefaultComponents } from '../payrollEngine.js';

const router = express.Router();

function makeInitials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0].toUpperCase())
    .join('') || 'NX';
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

// List employees with filtering, search, sorting
router.get('/', requireAuth, (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const { search = '', department_id, status, employment_type, sort_by = 'employee_code', sort_dir = 'asc' } = req.query;

  const allowedSorts = {
    employee_code: 'e.employee_code',
    full_name: 'e.full_name',
    date_of_joining: 'e.date_of_joining',
    monthly_gross_ctc: 'e.monthly_gross_ctc',
    department_name: 'd.name',
    employment_status: 'e.employment_status',
  };
  const orderCol = allowedSorts[sort_by] || 'e.employee_code';
  const orderDir = String(sort_dir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const clauses = ['1=1'];
  const params = [];

  if (countryScope !== 'ALL') {
    clauses.push('e.country_code = ?');
    params.push(countryScope);
  }
  if (department_id && department_id !== 'ALL') {
    clauses.push('e.department_id = ?');
    params.push(Number(department_id));
  }
  if (status && status !== 'ALL') {
    clauses.push('e.employment_status = ?');
    params.push(status);
  }
  if (employment_type && employment_type !== 'ALL') {
    clauses.push('e.employment_type = ?');
    params.push(employment_type);
  }
  if (String(search).trim()) {
    const p = `%${String(search).trim()}%`;
    clauses.push('(e.full_name LIKE ? OR e.employee_code LIKE ? OR e.email LIKE ? OR e.designation LIKE ? OR e.work_location LIKE ?)');
    params.push(p, p, p, p, p);
  }

  const rows = db.prepare(`
    SELECT e.*,
           d.name AS department_name, d.code AS department_code,
           c.name AS country_name, c.currency_symbol,
           m.full_name AS manager_name, m.employee_code AS manager_code,
           ss.name AS salary_structure_name
    FROM employees e
    JOIN departments d ON d.id = e.department_id
    JOIN countries c ON c.code = e.country_code
    LEFT JOIN employees m ON m.id = e.manager_id
    LEFT JOIN salary_structures ss ON ss.id = e.salary_structure_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY ${orderCol} ${orderDir}
  `).all(...params);

  // If employee role, only allow seeing own full record (mask salaries of others if directory viewed)
  const sanitized = rows.map(r => {
    if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id !== r.id) {
      return { ...r, monthly_gross_ctc: null, bank_account_no: null, tax_id: null };
    }
    return r;
  });

  res.json({ employees: sanitized, total: sanitized.length });
});

// Export CSV strictly per country filter (never mixes currencies without explicit currency column)
router.get('/export', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN, ROLES.MANAGER), (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const whereC = countryScope === 'ALL' ? '' : 'WHERE e.country_code = ?';
  const params = countryScope === 'ALL' ? [] : [countryScope];

  const rows = db.prepare(`
    SELECT e.employee_code, e.full_name, e.email, e.phone, c.name AS country, e.currency_code,
           d.name AS department, e.designation, m.full_name AS reporting_manager,
           e.employment_type, e.employment_status, e.work_location, e.work_mode,
           e.date_of_joining, e.confirmation_date, e.notice_period_days, e.monthly_gross_ctc,
           e.bank_name, e.tax_id
    FROM employees e
    JOIN countries c ON c.code = e.country_code
    JOIN departments d ON d.id = e.department_id
    LEFT JOIN employees m ON m.id = e.manager_id
    ${whereC}
    ORDER BY e.country_code, e.employee_code
  `).all(...params);

  const headers = ['Full Name', 'Email', 'Phone', 'Country', 'Currency', 'Department', 'Designation', 'Reporting Manager', 'Employment Type', 'Status', 'Work Location', 'Work Mode', 'Date of Joining', 'Confirmation Date', 'Notice Period (Days)', 'Monthly Gross', 'Bank', 'Tax ID'];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      r.full_name, r.email, r.phone, r.country, r.currency_code,
      r.department, r.designation, r.reporting_manager || '', r.employment_type, r.employment_status,
      r.work_location, r.work_mode, r.date_of_joining, r.confirmation_date || '', r.notice_period_days,
      r.monthly_gross_ctc, r.bank_name || '', r.tax_id || '',
    ].map(csvCell).join(','));
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="nexora_employees_${countryScope.toLowerCase()}.csv"`);
  res.send(lines.join('\n'));
});

// Get full individual profile
router.get('/:id', requireAuth, (req, res) => {
  const empId = Number(req.params.id);
  const emp = db.prepare(`
    SELECT e.*,
           d.name AS department_name, d.code AS department_code,
           c.name AS country_name, c.legal_entity_name, c.currency_symbol, c.tax_id_label, c.bank_routing_label, c.locale,
           m.full_name AS manager_name, m.employee_code AS manager_code, m.designation AS manager_designation,
           ss.name AS salary_structure_name, ss.components_json AS salary_components_json
    FROM employees e
    JOIN departments d ON d.id = e.department_id
    JOIN countries c ON c.code = e.country_code
    LEFT JOIN employees m ON m.id = e.manager_id
    LEFT JOIN salary_structures ss ON ss.id = e.salary_structure_id
    WHERE e.id = ?
  `).get(empId);

  if (!emp) return res.status(404).json({ error: 'Employee not found.' });

  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id !== emp.id) {
    return res.status(403).json({ error: 'You can only view your own full profile.' });
  }
  if (!canAccessCountry(req.user, emp.country_code)) {
    return res.status(403).json({ error: 'Access denied for this country entity.' });
  }

  const documents = db.prepare(`SELECT * FROM employee_documents WHERE employee_id = ? ORDER BY uploaded_at DESC`).all(empId);
  const recentAttendance = db.prepare(`SELECT * FROM attendance_records WHERE employee_id = ? ORDER BY work_date DESC LIMIT 30`).all(empId);
  const year = new Date().getFullYear();
  const leaveBalances = db.prepare(`
    SELECT lb.*, lp.code AS policy_code, lp.name AS policy_name, lp.is_paid
    FROM leave_balances lb
    JOIN leave_policies lp ON lp.id = lb.policy_id
    WHERE lb.employee_id = ? AND lb.year = ?
    ORDER BY lp.is_paid DESC, lp.code
  `).all(empId, year);
  const leaveRequests = db.prepare(`
    SELECT lr.*, lp.name AS policy_name, lp.code AS policy_code
    FROM leave_requests lr
    JOIN leave_policies lp ON lp.id = lr.policy_id
    WHERE lr.employee_id = ?
    ORDER BY lr.applied_at DESC
    LIMIT 20
  `).all(empId);
  const payslips = db.prepare(`
    SELECT pi.id, pi.run_id, pi.currency_code, pi.gross_earnings, pi.total_deductions, pi.net_pay,
           pi.paid_days, pi.working_days, pi.payment_status,
           pr.run_code, pr.period_year, pr.period_month, pr.status AS run_status, pr.disbursed_at
    FROM payroll_items pi
    JOIN payroll_runs pr ON pr.id = pi.run_id
    WHERE pi.employee_id = ?
    ORDER BY pr.period_year DESC, pr.period_month DESC
  `).all(empId);
  const directReports = db.prepare(`
    SELECT id, employee_code, full_name, designation, employment_status, avatar_color, avatar_initials
    FROM employees WHERE manager_id = ? ORDER BY full_name
  `).all(empId);

  const salaryRevisions = db.prepare(`
    SELECT * FROM employee_salary_revisions WHERE employee_id = ? ORDER BY effective_from DESC, id DESC
  `).all(empId).map(r => ({
    ...r,
    components_snapshot: JSON.parse(r.components_snapshot_json),
    computed_breakup: JSON.parse(r.computed_breakup_json),
  }));

  const comps = emp.salary_components_json ? JSON.parse(emp.salary_components_json) : getDefaultComponents(emp.country_code);
  const currentBreakup = computePercentageBreakup(emp.monthly_gross_ctc, comps);

  res.json({
    employee: {
      ...emp,
      salary_components: comps,
      salary_breakup: currentBreakup,
    },
    salary_revisions: salaryRevisions,
    documents,
    recent_attendance: recentAttendance,
    leave_balances: leaveBalances,
    leave_requests: leaveRequests,
    payslips,
    direct_reports: directReports,
  });
});

// Get employee salary revision history
router.get('/:id/salary-revisions', requireAuth, (req, res) => {
  const empId = Number(req.params.id);
  const emp = db.prepare('SELECT id, country_code FROM employees WHERE id = ?').get(empId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });
  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id !== empId) return res.status(403).json({ error: 'Access denied.' });
  if (!canAccessCountry(req.user, emp.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const rows = db.prepare(`SELECT * FROM employee_salary_revisions WHERE employee_id = ? ORDER BY effective_from DESC, id DESC`).all(empId);
  res.json({
    revisions: rows.map(r => ({
      ...r,
      components_snapshot: JSON.parse(r.components_snapshot_json),
      computed_breakup: JSON.parse(r.computed_breakup_json),
    })),
  });
});

// Record an effective-dated salary revision (decimal-safe percentage breakup, preserves historical payrolls!)
router.post('/:id/salary-revisions', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const empId = Number(req.params.id);
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });
  if (!canAccessCountry(req.user, emp.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const b = req.body || {};
  const newGross = Number(b.monthly_gross_ctc);
  if (!(newGross > 0)) return res.status(400).json({ error: 'Monthly gross salary must be greater than zero.' });

  const structId = b.salary_structure_id ? Number(b.salary_structure_id) : emp.salary_structure_id;
  const struct = structId ? db.prepare('SELECT * FROM salary_structures WHERE id = ? AND country_code = ?').get(structId, emp.country_code) : null;
  const components = struct ? JSON.parse(struct.components_json) : getDefaultComponents(emp.country_code);
  const breakup = computePercentageBreakup(newGross, components);

  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const effFrom = b.effective_from || today;

  const ins = db.prepare(`
    INSERT INTO employee_salary_revisions (
      employee_id, country_code, currency_code, effective_from, salary_structure_id,
      structure_name, monthly_gross_ctc, components_snapshot_json, computed_breakup_json,
      revision_reason, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    empId, emp.country_code, emp.currency_code, effFrom, struct?.id ?? null,
    struct?.name || `${emp.country_code} Default Structure`,
    breakup.monthly_gross, JSON.stringify(components), JSON.stringify(breakup),
    b.revision_reason || 'Salary revision', req.user.full_name, nowIso
  );

  // If effective immediately (<= today), update employee's active master salary record
  if (effFrom <= today) {
    db.prepare(`UPDATE employees SET monthly_gross_ctc = ?, salary_structure_id = ?, updated_at = ? WHERE id = ?`)
      .run(breakup.monthly_gross, struct?.id ?? emp.salary_structure_id, nowIso, empId);
  }

  logAudit({
    user: req.user,
    action: 'SALARY_REVISION_RECORDED',
    entityType: 'employee',
    entityId: emp.employee_code,
    countryCode: emp.country_code,
    details: { currency: emp.currency_code, new_gross: breakup.monthly_gross, effective_from: effFrom, structure: struct?.name },
  });

  const created = db.prepare('SELECT * FROM employee_salary_revisions WHERE id = ?').get(Number(ins.lastInsertRowid));
  res.status(201).json({
    revision: { ...created, components_snapshot: components, computed_breakup: breakup },
    applied_immediately: effFrom <= today,
  });
});

// Create employee (auto-assigns currency strictly from country!)
router.post('/', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const b = req.body || {};
  const countryCode = String(b.country_code || '').toUpperCase();
  if (!countryCode || !canAccessCountry(req.user, countryCode)) {
    return res.status(403).json({ error: 'Not authorized to create employees in this country.' });
  }
  const country = db.prepare('SELECT * FROM countries WHERE code = ?').get(countryCode);
  if (!country) return res.status(400).json({ error: 'Invalid country code.' });

  if (!b.full_name || !b.email || !b.department_id || !b.designation || !b.monthly_gross_ctc) {
    return res.status(400).json({ error: 'Full name, email, department, designation, and monthly gross salary are required.' });
  }

  // Generate employee code if omitted
  let empCode = b.employee_code?.trim();
  if (!empCode) {
    const count = db.prepare('SELECT COUNT(*) AS c FROM employees WHERE country_code = ?').get(countryCode).c;
    empCode = `NX-${countryCode}-${String(count + 1).padStart(3, '0')}`;
  }

  const defaultStruct = db.prepare('SELECT id FROM salary_structures WHERE country_code = ? AND is_default = 1 LIMIT 1').get(countryCode);
  const colors = ['#1E3A5F', '#0F4C5C', '#334155', '#1D4ED8', '#0F766E', '#4338CA'];
  const nowIso = new Date().toISOString();

  try {
    const result = db.prepare(`
      INSERT INTO employees (
        employee_code, full_name, email, phone, avatar_color, avatar_initials,
        date_of_birth, gender, country_code, currency_code, department_id, designation,
        manager_id, date_of_joining, employment_type, employment_status, work_location,
        work_mode, probation_months, confirmation_date, date_of_exit, notice_period_days,
        monthly_gross_ctc, salary_structure_id, bank_name, bank_account_no, bank_routing_code,
        tax_id, emergency_contact_name, emergency_contact_relation, emergency_contact_phone,
        address_line, city, state_province, postal_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      empCode, b.full_name.trim(), b.email.trim().toLowerCase(), b.phone || '',
      colors[Math.floor(Math.random() * colors.length)], makeInitials(b.full_name),
      b.date_of_birth || null, b.gender || null,
      countryCode, country.currency_code, // Currency strictly locked to country!
      Number(b.department_id), b.designation.trim(), b.manager_id ? Number(b.manager_id) : null,
      b.date_of_joining || nowIso.slice(0, 10),
      b.employment_type || 'Full-Time', b.employment_status || 'Active',
      b.work_location || (countryCode === 'IN' ? 'Bengaluru HQ' : 'Lahore HQ'),
      b.work_mode || 'Hybrid', Number(b.probation_months ?? 3),
      b.confirmation_date || null, b.date_of_exit || null, Number(b.notice_period_days ?? 30),
      Number(b.monthly_gross_ctc),
      b.salary_structure_id ? Number(b.salary_structure_id) : (defaultStruct?.id ?? null),
      b.bank_name || null, b.bank_account_no || null, b.bank_routing_code || null,
      b.tax_id || null, b.emergency_contact_name || null, b.emergency_contact_relation || null,
      b.emergency_contact_phone || null, b.address_line || null, b.city || null,
      b.state_province || null, b.postal_code || null,
      nowIso, nowIso
    );

    const newId = Number(result.lastInsertRowid);

    // Initialize country-specific leave balances for current year
    const curYear = new Date().getFullYear();
    const policies = db.prepare('SELECT * FROM leave_policies WHERE country_code = ?').all(countryCode);
    const insBal = db.prepare(`INSERT OR IGNORE INTO leave_balances (employee_id, policy_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)`);
    for (const p of policies) {
      insBal.run(newId, p.id, curYear, p.annual_quota);
    }

    logAudit({
      user: req.user,
      action: 'EMPLOYEE_CREATED',
      entityType: 'employee',
      entityId: empCode,
      countryCode,
      details: { full_name: b.full_name, designation: b.designation, currency: country.currency_code, monthly_gross: Number(b.monthly_gross_ctc) },
    });

    const created = db.prepare('SELECT * FROM employees WHERE id = ?').get(newId);
    res.status(201).json({ employee: created });
  } catch (err) {
    res.status(400).json({ error: err.message.includes('UNIQUE') ? 'Employee ID or email already exists.' : err.message });
  }
});

// Update employee
router.put('/:id', requireAuth, (req, res) => {
  const empId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  if (!existing) return res.status(404).json({ error: 'Employee not found.' });

  const isSelf = req.user.role === ROLES.EMPLOYEE && req.user.employee_id === empId;
  const isHr = [ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN].includes(req.user.role) && canAccessCountry(req.user, existing.country_code);
  if (!isSelf && !isHr) {
    return res.status(403).json({ error: 'Not authorized to update this employee.' });
  }

  const b = req.body || {};
  const nowIso = new Date().toISOString();

  if (isSelf && !isHr) {
    // Self-service limited to personal contact & emergency contact fields
    db.prepare(`
      UPDATE employees
      SET phone = ?, emergency_contact_name = ?, emergency_contact_relation = ?, emergency_contact_phone = ?,
          address_line = ?, city = ?, state_province = ?, postal_code = ?, updated_at = ?
      WHERE id = ?
    `).run(
      b.phone ?? existing.phone,
      b.emergency_contact_name ?? existing.emergency_contact_name,
      b.emergency_contact_relation ?? existing.emergency_contact_relation,
      b.emergency_contact_phone ?? existing.emergency_contact_phone,
      b.address_line ?? existing.address_line,
      b.city ?? existing.city,
      b.state_province ?? existing.state_province,
      b.postal_code ?? existing.postal_code,
      nowIso, empId
    );
  } else {
    // Country change also enforces automatic currency derivation
    const targetCountry = b.country_code ? String(b.country_code).toUpperCase() : existing.country_code;
    if (!canAccessCountry(req.user, targetCountry)) {
      return res.status(403).json({ error: 'Not authorized to move employee to that country.' });
    }
    const countryRow = db.prepare('SELECT currency_code FROM countries WHERE code = ?').get(targetCountry);
    if (!countryRow) return res.status(400).json({ error: 'Invalid country code.' });

    db.prepare(`
      UPDATE employees
      SET full_name = ?, email = ?, phone = ?, avatar_initials = ?, date_of_birth = ?, gender = ?,
          country_code = ?, currency_code = ?, department_id = ?, designation = ?, manager_id = ?,
          date_of_joining = ?, employment_type = ?, employment_status = ?, work_location = ?, work_mode = ?,
          probation_months = ?, confirmation_date = ?, date_of_exit = ?, notice_period_days = ?,
          monthly_gross_ctc = ?, salary_structure_id = ?, bank_name = ?, bank_account_no = ?, bank_routing_code = ?,
          tax_id = ?, emergency_contact_name = ?, emergency_contact_relation = ?, emergency_contact_phone = ?,
          address_line = ?, city = ?, state_province = ?, postal_code = ?, updated_at = ?
      WHERE id = ?
    `).run(
      b.full_name ?? existing.full_name,
      b.email ?? existing.email,
      b.phone ?? existing.phone,
      makeInitials(b.full_name ?? existing.full_name),
      b.date_of_birth !== undefined ? b.date_of_birth : existing.date_of_birth,
      b.gender !== undefined ? b.gender : existing.gender,
      targetCountry,
      countryRow.currency_code,
      b.department_id ? Number(b.department_id) : existing.department_id,
      b.designation ?? existing.designation,
      b.manager_id !== undefined ? (b.manager_id ? Number(b.manager_id) : null) : existing.manager_id,
      b.date_of_joining ?? existing.date_of_joining,
      b.employment_type ?? existing.employment_type,
      b.employment_status ?? existing.employment_status,
      b.work_location ?? existing.work_location,
      b.work_mode ?? existing.work_mode,
      b.probation_months !== undefined ? Number(b.probation_months) : existing.probation_months,
      b.confirmation_date !== undefined ? b.confirmation_date : existing.confirmation_date,
      b.date_of_exit !== undefined ? b.date_of_exit : existing.date_of_exit,
      b.notice_period_days !== undefined ? Number(b.notice_period_days) : existing.notice_period_days,
      b.monthly_gross_ctc !== undefined ? Number(b.monthly_gross_ctc) : existing.monthly_gross_ctc,
      b.salary_structure_id !== undefined ? (b.salary_structure_id ? Number(b.salary_structure_id) : null) : existing.salary_structure_id,
      b.bank_name !== undefined ? b.bank_name : existing.bank_name,
      b.bank_account_no !== undefined ? b.bank_account_no : existing.bank_account_no,
      b.bank_routing_code !== undefined ? b.bank_routing_code : existing.bank_routing_code,
      b.tax_id !== undefined ? b.tax_id : existing.tax_id,
      b.emergency_contact_name !== undefined ? b.emergency_contact_name : existing.emergency_contact_name,
      b.emergency_contact_relation !== undefined ? b.emergency_contact_relation : existing.emergency_contact_relation,
      b.emergency_contact_phone !== undefined ? b.emergency_contact_phone : existing.emergency_contact_phone,
      b.address_line !== undefined ? b.address_line : existing.address_line,
      b.city !== undefined ? b.city : existing.city,
      b.state_province !== undefined ? b.state_province : existing.state_province,
      b.postal_code !== undefined ? b.postal_code : existing.postal_code,
      nowIso, empId
    );
  }

  logAudit({
    user: req.user,
    action: isSelf && !isHr ? 'EMPLOYEE_SELF_UPDATE' : 'EMPLOYEE_UPDATED',
    entityType: 'employee',
    entityId: existing.employee_code,
    countryCode: existing.country_code,
  });

  const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  res.json({ employee: updated });
});

// Add official document record
router.post('/:id/documents', requireAuth, (req, res) => {
  const empId = Number(req.params.id);
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });
  const isSelf = req.user.role === ROLES.EMPLOYEE && req.user.employee_id === empId;
  const isHr = [ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN].includes(req.user.role) && canAccessCountry(req.user, emp.country_code);
  if (!isSelf && !isHr) return res.status(403).json({ error: 'Not authorized.' });

  const { doc_type, doc_name, expiry_date, notes } = req.body || {};
  if (!doc_type || !doc_name) return res.status(400).json({ error: 'Document type and name are required.' });

  const result = db.prepare(`
    INSERT INTO employee_documents (employee_id, doc_type, doc_name, file_ref, status, expiry_date, verified_by, notes, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    empId, doc_type, doc_name, `/docs/${emp.employee_code}/${Date.now()}_${doc_name.replace(/\s+/g, '_')}`,
    isHr ? 'Verified' : 'Pending Verification',
    expiry_date || null,
    isHr ? req.user.full_name : null,
    notes || null,
    new Date().toISOString().slice(0, 10)
  );

  res.status(201).json({ document: db.prepare('SELECT * FROM employee_documents WHERE id = ?').get(Number(result.lastInsertRowid)) });
});

// Update document verification status
router.patch('/:id/documents/:docId', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const docId = Number(req.params.docId);
  const { status } = req.body || {};
  db.prepare(`UPDATE employee_documents SET status = ?, verified_by = ? WHERE id = ?`).run(status || 'Verified', req.user.full_name, docId);
  res.json({ document: db.prepare('SELECT * FROM employee_documents WHERE id = ?').get(docId) });
});

export default router;
