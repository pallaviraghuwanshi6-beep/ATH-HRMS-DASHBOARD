import express from 'express';
import { db, getMonthWorkingDays, logAudit, addNotification } from '../db.js';
import { requireAuth, requireRoles, resolveCountryScope, canAccessCountry, ROLES } from '../auth.js';
import { calculateEmployeePayroll, getDefaultComponents } from '../payrollEngine.js';

const router = express.Router();

function csvCell(v) {
  const s = v == null ? '' : String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function recalculateRunTotals(runId) {
  const sums = db.prepare(`
    SELECT COUNT(*) AS cnt,
           COALESCE(SUM(gross_earnings), 0) AS gross,
           COALESCE(SUM(total_deductions), 0) AS ded,
           COALESCE(SUM(net_pay), 0) AS net,
           COALESCE(SUM(employer_total_cost - (gross_earnings - lop_deduction)), 0) AS er_contrib
    FROM payroll_items WHERE run_id = ?
  `).get(runId);

  db.prepare(`
    UPDATE payroll_runs
    SET total_employees = ?, total_gross = ?, total_deductions = ?, total_net = ?, total_employer_contrib = ?, updated_at = ?
    WHERE id = ?
  `).run(
    sums.cnt, Math.round(sums.gross), Math.round(sums.ded), Math.round(sums.net), Math.round(sums.er_contrib),
    new Date().toISOString(), runId
  );
}

// List payroll runs (always strictly per-country, never summed across currencies)
router.get('/runs', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN, ROLES.MANAGER), (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const rows = db.prepare(`
    SELECT pr.*, c.name AS country_name, c.currency_symbol, c.legal_entity_name, c.locale
    FROM payroll_runs pr
    JOIN countries c ON c.code = pr.country_code
    WHERE 1=1 ${countryScope === 'ALL' ? '' : 'AND pr.country_code = ?'}
    ORDER BY pr.period_year DESC, pr.period_month DESC, pr.country_code ASC
  `).all(...(countryScope === 'ALL' ? [] : [countryScope]));

  res.json({ runs: rows });
});

// Pre-run readiness check for a country & period
router.get('/readiness', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const countryCode = String(req.query.country || 'IN').toUpperCase();
  if (!canAccessCountry(req.user, countryCode)) return res.status(403).json({ error: 'Access denied for this country.' });
  const org = db.prepare('SELECT * FROM organizations WHERE id = 1').get();
  const year = Number(req.query.year) || org.current_period_year;
  const month = Number(req.query.month) || org.current_period_month;
  const prefix = `${year}-${String(month).padStart(2, '0')}`;

  const activeCount = db.prepare(`SELECT COUNT(*) AS c FROM employees WHERE country_code = ? AND employment_status IN ('Active','On Probation')`).get(countryCode).c;
  const pendingLeaves = db.prepare(`SELECT COUNT(*) AS c FROM leave_requests WHERE country_code = ? AND status = 'Pending'`).get(countryCode).c;
  const missingBank = db.prepare(`SELECT COUNT(*) AS c FROM employees WHERE country_code = ? AND employment_status IN ('Active','On Probation') AND (bank_account_no IS NULL OR bank_account_no = '')`).get(countryCode).c;
  const existingRun = db.prepare(`SELECT id, run_code, status FROM payroll_runs WHERE country_code = ? AND period_year = ? AND period_month = ?`).get(countryCode, year, month);
  const workingDays = getMonthWorkingDays(year, month, countryCode);
  const attendanceEntries = db.prepare(`SELECT COUNT(*) AS c FROM attendance_records WHERE country_code = ? AND work_date LIKE ?`).get(countryCode, `${prefix}-%`).c;

  res.json({
    country_code: countryCode,
    period: { year, month },
    working_days: workingDays,
    active_employees: activeCount,
    pending_leaves: pendingLeaves,
    missing_bank_details: missingBank,
    attendance_entries: attendanceEntries,
    existing_run: existingRun || null,
  });
});

// Get run details + line items
router.get('/runs/:id', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN, ROLES.MANAGER), (req, res) => {
  const runId = Number(req.params.id);
  const run = db.prepare(`
    SELECT pr.*, c.name AS country_name, c.currency_symbol, c.legal_entity_name, c.locale, c.statutory_config_json
    FROM payroll_runs pr
    JOIN countries c ON c.code = pr.country_code
    WHERE pr.id = ?
  `).get(runId);
  if (!run) return res.status(404).json({ error: 'Payroll run not found.' });
  if (!canAccessCountry(req.user, run.country_code)) return res.status(403).json({ error: 'Access denied for this country.' });

  const items = db.prepare(`
    SELECT pi.*,
           e.employee_code, e.full_name, e.designation, e.employment_type,
           e.bank_name, e.bank_account_no, e.bank_routing_code, e.tax_id,
           e.avatar_color, e.avatar_initials, d.name AS department_name
    FROM payroll_items pi
    JOIN employees e ON e.id = pi.employee_id
    JOIN departments d ON d.id = e.department_id
    WHERE pi.run_id = ?
    ORDER BY e.employee_code
  `).all(runId).map(it => ({
    ...it,
    earnings: JSON.parse(it.earnings_json),
    deductions: JSON.parse(it.deductions_json),
    employer_contrib: JSON.parse(it.employer_contrib_json),
  }));

  res.json({
    run: { ...run, statutory_config: JSON.parse(run.statutory_config_json || '{}') },
    items,
  });
});

// Create or recalculate a country-specific payroll run
router.post('/runs/calculate', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const countryCode = String(req.body.country_code || '').toUpperCase();
  const year = Number(req.body.period_year);
  const month = Number(req.body.period_month);
  if (!countryCode || !year || !month) return res.status(400).json({ error: 'country_code, period_year, and period_month are required.' });
  if (!canAccessCountry(req.user, countryCode)) return res.status(403).json({ error: 'Access denied for this country.' });

  const country = db.prepare('SELECT * FROM countries WHERE code = ?').get(countryCode);
  if (!country) return res.status(400).json({ error: 'Country not found.' });

  let run = db.prepare(`SELECT * FROM payroll_runs WHERE country_code = ? AND period_year = ? AND period_month = ?`).get(countryCode, year, month);
  if (run && run.status === 'Disbursed') {
    return res.status(400).json({ error: 'This payroll run is already disbursed and locked.' });
  }

  const nowIso = new Date().toISOString();
  const runCode = `PR-${countryCode}-${year}${String(month).padStart(2, '0')}`;
  if (!run) {
    const ins = db.prepare(`
      INSERT INTO payroll_runs (run_code, country_code, currency_code, period_year, period_month, status, prepared_by, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'Calculated', ?, ?, ?, ?)
    `).run(runCode, countryCode, country.currency_code, year, month, req.user.full_name, req.body.notes || 'Calculated from live attendance & salary structures.', nowIso, nowIso);
    run = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(Number(ins.lastInsertRowid));
  } else {
    db.prepare(`UPDATE payroll_runs SET status = 'Calculated', prepared_by = ?, updated_at = ? WHERE id = ?`).run(req.user.full_name, nowIso, run.id);
  }

  // Preserve manual bonuses/deductions from existing items if recalculating
  const prevOverrides = new Map();
  db.prepare(`SELECT employee_id, bonus_amount, manual_deduction, override_note FROM payroll_items WHERE run_id = ?`).all(run.id).forEach(r => {
    prevOverrides.set(r.employee_id, r);
  });

  db.prepare('DELETE FROM payroll_items WHERE run_id = ?').run(run.id);

  const monthStr = `${year}-${String(month).padStart(2, '0')}`;
  const workingDays = getMonthWorkingDays(year, month, countryCode);
  const emps = db.prepare(`
    SELECT * FROM employees
    WHERE country_code = ?
      AND employment_status IN ('Active','On Probation')
      AND date_of_joining <= ?
    ORDER BY employee_code
  `).all(countryCode, `${monthStr}-31`);

  const structs = {};
  db.prepare('SELECT id, components_json FROM salary_structures WHERE country_code = ?').all(countryCode).forEach(s => {
    structs[s.id] = JSON.parse(s.components_json);
  });

  const insertItem = db.prepare(`
    INSERT INTO payroll_items (
      run_id, employee_id, country_code, currency_code, working_days, paid_days,
      present_days, paid_leave_days, absent_lop_days, overtime_hours, bonus_amount, manual_deduction,
      earnings_json, deductions_json, employer_contrib_json, gross_earnings, total_deductions,
      lop_deduction, net_pay, employer_total_cost, override_note, payment_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
  `);

  for (const emp of emps) {
    const att = db.prepare(`
      SELECT
        SUM(CASE WHEN status IN ('Present','Remote','Late') THEN 1 WHEN status = 'Half Day' THEN 0.5 ELSE 0 END) AS present_cnt,
        SUM(CASE WHEN status = 'On Leave' THEN 1 ELSE 0 END) AS leave_cnt,
        SUM(CASE WHEN status = 'Absent' THEN 1 WHEN status = 'Half Day' THEN 0.5 ELSE 0 END) AS absent_cnt,
        SUM(COALESCE(overtime_hours, 0)) AS ot_hrs
      FROM attendance_records WHERE employee_id = ? AND work_date LIKE ?
    `).get(emp.id, `${monthStr}-%`);

    const lwp = db.prepare(`
      SELECT COALESCE(SUM(lr.total_days), 0) AS days
      FROM leave_requests lr
      JOIN leave_policies lp ON lp.id = lr.policy_id
      WHERE lr.employee_id = ? AND lr.status = 'Approved' AND lp.code = 'LWP'
        AND lr.start_date LIKE ?
    `).get(emp.id, `${monthStr}-%`).days;

    const prev = prevOverrides.get(emp.id);
    const presentDays = Number(att?.present_cnt || 0);
    const paidLeaveDays = Number(att?.leave_cnt || 0);
    const lopDays = Number(att?.absent_cnt || 0) + Number(lwp || 0);

    // Check effective-dated salary revision on or before the end of this payroll period
    const periodEnd = `${monthStr}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
    const effRev = db.prepare(`
      SELECT * FROM employee_salary_revisions
      WHERE employee_id = ? AND effective_from <= ?
      ORDER BY effective_from DESC, id DESC LIMIT 1
    `).get(emp.id, periodEnd);

    const effectiveEmployee = effRev
      ? { ...emp, monthly_gross_ctc: effRev.monthly_gross_ctc, salary_structure_id: effRev.salary_structure_id ?? emp.salary_structure_id }
      : emp;
    const effectiveComponents = effRev
      ? JSON.parse(effRev.components_snapshot_json)
      : (structs[emp.salary_structure_id] || getDefaultComponents(countryCode));

    const calc = calculateEmployeePayroll({
      employee: effectiveEmployee,
      country,
      structureComponents: effectiveComponents,
      workingDays,
      presentDays,
      paidLeaveDays,
      absentLopDays: lopDays,
      overtimeHours: Number(att?.ot_hrs || 0),
      bonusAmount: Number(prev?.bonus_amount || 0),
      manualDeduction: Number(prev?.manual_deduction || 0),
    });

    insertItem.run(
      run.id, emp.id, countryCode, country.currency_code,
      calc.working_days, calc.paid_days, calc.present_days, calc.paid_leave_days, calc.absent_lop_days,
      calc.overtime_hours, calc.bonus_amount, calc.manual_deduction,
      JSON.stringify(calc.earnings), JSON.stringify(calc.deductions), JSON.stringify(calc.employer_contrib),
      calc.gross_earnings, calc.total_deductions, calc.lop_deduction, calc.net_pay, calc.employer_total_cost,
      prev?.override_note || null
    );
  }

  recalculateRunTotals(run.id);

  logAudit({
    user: req.user,
    action: 'PAYROLL_CALCULATED',
    entityType: 'payroll_run',
    entityId: runCode,
    countryCode,
    details: { currency: country.currency_code, employees: emps.length, working_days: workingDays },
  });

  res.json({ run: db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(run.id) });
});

// Adjust single employee payroll item (bonus, LOP override, manual deduction)
router.patch('/items/:itemId', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const itemId = Number(req.params.itemId);
  const item = db.prepare('SELECT * FROM payroll_items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'Payroll item not found.' });
  const run = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(item.run_id);
  if (!canAccessCountry(req.user, run.country_code)) return res.status(403).json({ error: 'Access denied.' });
  if (run.status === 'Disbursed' || run.status === 'Approved') {
    return res.status(400).json({ error: 'Cannot adjust items after run is approved or disbursed.' });
  }

  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(item.employee_id);
  const country = db.prepare('SELECT * FROM countries WHERE code = ?').get(run.country_code);
  const struct = emp.salary_structure_id
    ? db.prepare('SELECT components_json FROM salary_structures WHERE id = ?').get(emp.salary_structure_id)
    : null;

  const bonus = req.body.bonus_amount !== undefined ? Number(req.body.bonus_amount) : item.bonus_amount;
  const manualDed = req.body.manual_deduction !== undefined ? Number(req.body.manual_deduction) : item.manual_deduction;
  const lopDays = req.body.absent_lop_days !== undefined ? Number(req.body.absent_lop_days) : item.absent_lop_days;
  const otHrs = req.body.overtime_hours !== undefined ? Number(req.body.overtime_hours) : item.overtime_hours;

  const calc = calculateEmployeePayroll({
    employee: emp,
    country,
    structureComponents: struct ? JSON.parse(struct.components_json) : getDefaultComponents(run.country_code),
    workingDays: item.working_days,
    presentDays: item.present_days,
    paidLeaveDays: item.paid_leave_days,
    absentLopDays: lopDays,
    overtimeHours: otHrs,
    bonusAmount: bonus,
    manualDeduction: manualDed,
  });

  db.prepare(`
    UPDATE payroll_items
    SET paid_days = ?, absent_lop_days = ?, overtime_hours = ?, bonus_amount = ?, manual_deduction = ?,
        earnings_json = ?, deductions_json = ?, employer_contrib_json = ?,
        gross_earnings = ?, total_deductions = ?, lop_deduction = ?, net_pay = ?, employer_total_cost = ?, override_note = ?
    WHERE id = ?
  `).run(
    calc.paid_days, calc.absent_lop_days, calc.overtime_hours, calc.bonus_amount, calc.manual_deduction,
    JSON.stringify(calc.earnings), JSON.stringify(calc.deductions), JSON.stringify(calc.employer_contrib),
    calc.gross_earnings, calc.total_deductions, calc.lop_deduction, calc.net_pay, calc.employer_total_cost,
    req.body.override_note ?? item.override_note,
    itemId
  );

  recalculateRunTotals(run.id);

  logAudit({
    user: req.user,
    action: 'PAYROLL_ITEM_ADJUSTED',
    entityType: 'payroll_item',
    entityId: `${run.run_code}:${emp.employee_code}`,
    countryCode: run.country_code,
    details: { bonus, manual_deduction: manualDed, lop_days: lopDays, net_pay: calc.net_pay },
  });

  res.json({ item: db.prepare('SELECT * FROM payroll_items WHERE id = ?').get(itemId), run: db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(run.id) });
});

// Update individual employee payment status (Paid / Pending / On Hold / Failed) + remark
router.patch('/items/:itemId/payment-status', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const itemId = Number(req.params.itemId);
  const item = db.prepare('SELECT * FROM payroll_items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'Payroll item not found.' });
  const run = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(item.run_id);
  if (!canAccessCountry(req.user, run.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const { payment_status, payment_remark } = req.body || {};
  if (!['Paid', 'Pending', 'On Hold', 'Failed'].includes(payment_status)) {
    return res.status(400).json({ error: 'Payment status must be Paid, Pending, On Hold, or Failed.' });
  }

  db.prepare(`UPDATE payroll_items SET payment_status = ?, payment_remark = ? WHERE id = ?`)
    .run(payment_status, payment_remark ?? item.payment_remark, itemId);

  logAudit({
    user: req.user,
    action: 'PAYMENT_STATUS_UPDATED',
    entityType: 'payroll_item',
    entityId: `${run.run_code}:item:${itemId}`,
    countryCode: run.country_code,
    details: { payment_status, payment_remark },
  });

  res.json({ item: db.prepare('SELECT * FROM payroll_items WHERE id = ?').get(itemId) });
});

// Workflow status transitions: Submit -> Approve -> Disburse (or Return to Calculated)
router.post('/runs/:id/transition', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const runId = Number(req.params.id);
  const { action, notes } = req.body || {}; // 'submit' | 'approve' | 'disburse' | 'reopen'
  const run = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(runId);
  if (!run) return res.status(404).json({ error: 'Payroll run not found.' });
  if (!canAccessCountry(req.user, run.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const nowIso = new Date().toISOString();
  if (action === 'submit' && ['Draft', 'Calculated'].includes(run.status)) {
    db.prepare(`UPDATE payroll_runs SET status = 'Pending Approval', submitted_at = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?`)
      .run(nowIso, notes || null, nowIso, runId);
    addNotification({
      roleScope: 'GLOBAL_ADMIN',
      countryScope: run.country_code,
      title: `Payroll Ready for Approval (${run.run_code})`,
      message: `${req.user.full_name} submitted ${run.currency_code} payroll covering ${run.total_employees} employees.`,
      category: 'payroll',
      severity: 'warning',
      linkTab: 'payroll',
    });
  } else if (action === 'approve' && run.status === 'Pending Approval') {
    db.prepare(`UPDATE payroll_runs SET status = 'Approved', approved_by = ?, approved_at = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?`)
      .run(req.user.full_name, nowIso, notes || null, nowIso, runId);
  } else if (action === 'disburse' && run.status === 'Approved') {
    db.prepare(`UPDATE payroll_runs SET status = 'Disbursed', disbursed_at = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?`)
      .run(nowIso, notes || null, nowIso, runId);
    db.prepare(`UPDATE payroll_items SET payment_status = 'Paid' WHERE run_id = ?`).run(runId);
  } else if (action === 'reopen' && ['Pending Approval', 'Approved'].includes(run.status)) {
    db.prepare(`UPDATE payroll_runs SET status = 'Calculated', approved_by = NULL, approved_at = NULL, updated_at = ? WHERE id = ?`)
      .run(nowIso, runId);
  } else {
    return res.status(400).json({ error: `Cannot perform "${action}" when payroll run status is "${run.status}".` });
  }

  logAudit({
    user: req.user,
    action: `PAYROLL_${action.toUpperCase()}`,
    entityType: 'payroll_run',
    entityId: run.run_code,
    countryCode: run.country_code,
    details: { currency: run.currency_code, total_net: run.total_net, notes },
  });

  res.json({ run: db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(runId) });
});

// Export country-specific bank disbursement CSV (strictly single-currency!)
router.get('/runs/:id/export', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const runId = Number(req.params.id);
  const run = db.prepare('SELECT pr.*, c.name AS country_name FROM payroll_runs pr JOIN countries c ON c.code = pr.country_code WHERE pr.id = ?').get(runId);
  if (!run) return res.status(404).json({ error: 'Payroll run not found.' });
  if (!canAccessCountry(req.user, run.country_code)) return res.status(403).json({ error: 'Access denied.' });

  const items = db.prepare(`
    SELECT pi.*, e.employee_code, e.full_name, e.bank_name, e.bank_account_no, e.bank_routing_code, e.tax_id, d.name AS department_name
    FROM payroll_items pi
    JOIN employees e ON e.id = pi.employee_id
    JOIN departments d ON d.id = e.department_id
    WHERE pi.run_id = ?
    ORDER BY e.employee_code
  `).all(runId);

  const headers = ['Run Code', 'Country', 'Currency', 'Employee Name', 'Department', 'Bank Name', 'Account / IBAN', 'IFSC / Branch', 'Tax ID', 'Paid Days', 'Gross Earnings', 'Total Deductions', 'LOP Deduction', 'Net Pay', 'Payment Status'];
  const lines = [headers.join(',')];
  for (const it of items) {
    lines.push([
      run.run_code, run.country_name, run.currency_code, it.full_name, it.department_name,
      it.bank_name || '', it.bank_account_no || '', it.bank_routing_code || '', it.tax_id || '',
      it.paid_days, it.gross_earnings, it.total_deductions, it.lop_deduction, it.net_pay, it.payment_status,
    ].map(csvCell).join(','));
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${run.run_code}_${run.currency_code}.csv"`);
  res.send(lines.join('\n'));
});

export default router;
