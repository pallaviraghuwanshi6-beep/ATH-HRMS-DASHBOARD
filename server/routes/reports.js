import express from 'express';
import { db } from '../db.js';
import { requireAuth, requireRoles, resolveCountryScope, ROLES } from '../auth.js';

const router = express.Router();

router.get('/summary', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN, ROLES.MANAGER), (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const year = Number(req.query.year) || new Date().getFullYear();
  const whereC = countryScope === 'ALL' ? '' : 'AND e.country_code = ?';
  const params = countryScope === 'ALL' ? [] : [countryScope];

  // Headcount by department & country
  const headcountByDept = db.prepare(`
    SELECT d.name AS department,
           COUNT(CASE WHEN e.employment_status IN ('Active','On Probation') THEN 1 END) AS active,
           COUNT(CASE WHEN e.employment_status = 'Inactive' THEN 1 END) AS exited,
           COUNT(CASE WHEN e.country_code = 'IN' AND e.employment_status IN ('Active','On Probation') THEN 1 END) AS india,
           COUNT(CASE WHEN e.country_code = 'PK' AND e.employment_status IN ('Active','On Probation') THEN 1 END) AS pakistan
    FROM departments d
    LEFT JOIN employees e ON e.department_id = d.id ${countryScope === 'ALL' ? '' : 'AND e.country_code = ?'}
    GROUP BY d.id
    HAVING (active + exited) > 0
    ORDER BY active DESC
  `).all(...params);

  // Headcount by employment type
  const headcountByType = db.prepare(`
    SELECT e.employment_type, e.country_code, COUNT(*) AS count
    FROM employees e
    WHERE e.employment_status IN ('Active','On Probation') ${whereC}
    GROUP BY e.employment_type, e.country_code
    ORDER BY count DESC
  `).all(...params);

  // Attendance compliance by department
  const attendanceByDept = db.prepare(`
    SELECT d.name AS department,
           COUNT(CASE WHEN a.status IN ('Present','Remote') THEN 1 END) AS on_time,
           COUNT(CASE WHEN a.status = 'Late' THEN 1 END) AS late,
           COUNT(CASE WHEN a.status = 'Absent' THEN 1 END) AS absent,
           COUNT(CASE WHEN a.status = 'On Leave' THEN 1 END) AS on_leave,
           ROUND(COALESCE(AVG(NULLIF(a.work_hours, 0)), 0), 2) AS avg_hours
    FROM attendance_records a
    JOIN employees e ON e.id = a.employee_id
    JOIN departments d ON d.id = e.department_id
    WHERE a.work_date LIKE ? ${whereC}
    GROUP BY d.id
    ORDER BY on_time DESC
  `).all(`${year}-%`, ...params);

  // Leave utilisation summary
  const leaveSummary = db.prepare(`
    SELECT lp.country_code, lp.code, lp.name, lp.is_paid,
           SUM(lb.allocated) AS total_allocated,
           SUM(lb.used) AS total_used,
           SUM(lb.pending) AS total_pending
    FROM leave_balances lb
    JOIN leave_policies lp ON lp.id = lb.policy_id
    JOIN employees e ON e.id = lb.employee_id
    WHERE lb.year = ? ${whereC}
    GROUP BY lp.id
    ORDER BY lp.country_code, total_used DESC
  `).all(year, ...params);

  // Payroll & Statutory summaries — STRICTLY SEPARATED PER COUNTRY
  const countries = db.prepare(`SELECT code, name, currency_code, currency_symbol FROM countries WHERE is_active = 1 ${countryScope === 'ALL' ? '' : 'AND code = ?'}`).all(...params);
  const statutoryByCountry = [];

  for (const c of countries) {
    const runs = db.prepare(`
      SELECT id, run_code, period_year, period_month, status, total_employees,
             total_gross, total_deductions, total_net, total_employer_contrib
      FROM payroll_runs
      WHERE country_code = ? AND period_year = ?
      ORDER BY period_month DESC
    `).all(c.code, year);

    const items = db.prepare(`
      SELECT pi.deductions_json, pi.employer_contrib_json, pi.lop_deduction
      FROM payroll_items pi
      JOIN payroll_runs pr ON pr.id = pi.run_id
      WHERE pr.country_code = ? AND pr.period_year = ?
    `).all(c.code, year);

    const dedTotals = {};
    const erTotals = {};
    for (const it of items) {
      JSON.parse(it.deductions_json).forEach(d => {
        dedTotals[d.code] = (dedTotals[d.code] || { code: d.code, label: d.label, amount: 0 });
        dedTotals[d.code].amount += Number(d.amount || 0);
      });
      JSON.parse(it.employer_contrib_json).forEach(e => {
        erTotals[e.code] = (erTotals[e.code] || { code: e.code, label: e.label, amount: 0 });
        erTotals[e.code].amount += Number(e.amount || 0);
      });
    }

    statutoryByCountry.push({
      country_code: c.code,
      country_name: c.name,
      currency_code: c.currency_code,
      currency_symbol: c.currency_symbol,
      runs,
      total_gross_ytd: runs.reduce((s, r) => s + r.total_gross, 0),
      total_net_ytd: runs.reduce((s, r) => s + r.total_net, 0),
      total_deductions_ytd: runs.reduce((s, r) => s + r.total_deductions, 0),
      total_employer_contrib_ytd: runs.reduce((s, r) => s + r.total_employer_contrib, 0),
      employee_deduction_breakdown: Object.values(dedTotals),
      employer_contribution_breakdown: Object.values(erTotals),
    });
  }

  res.json({
    country_scope: countryScope,
    year,
    headcount_by_department: headcountByDept,
    headcount_by_type: headcountByType,
    attendance_by_department: attendanceByDept,
    leave_summary: leaveSummary,
    statutory_by_country: statutoryByCountry,
  });
});

export default router;
