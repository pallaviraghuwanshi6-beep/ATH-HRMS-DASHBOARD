import express from 'express';
import { db } from '../db.js';
import { requireAuth, resolveCountryScope } from '../auth.js';

const router = express.Router();

function todayIso() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function monthPrefix(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

router.get('/overview', requireAuth, (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const org = db.prepare('SELECT * FROM organizations WHERE id = 1').get();
  const periodYear = Number(req.query.year) || org.current_period_year;
  const periodMonth = Number(req.query.month) || org.current_period_month;
  const today = todayIso();

  const whereCountry = countryScope === 'ALL' ? '' : 'AND e.country_code = ?';
  const cParams = countryScope === 'ALL' ? [] : [countryScope];

  // Employee counts
  const totalEmployees = db.prepare(`SELECT COUNT(*) AS c FROM employees e WHERE 1=1 ${whereCountry}`).get(...cParams).c;
  const activeEmployees = db.prepare(`SELECT COUNT(*) AS c FROM employees e WHERE e.employment_status IN ('Active','On Probation') ${whereCountry}`).get(...cParams).c;

  // Today attendance breakdown
  const attRows = db.prepare(`
    SELECT a.status, COUNT(*) AS cnt
    FROM attendance_records a
    JOIN employees e ON e.id = a.employee_id
    WHERE a.work_date = ? AND e.employment_status IN ('Active','On Probation') ${whereCountry}
    GROUP BY a.status
  `).all(today, ...cParams);

  const attMap = {};
  attRows.forEach(r => { attMap[r.status] = r.cnt; });

  const presentToday = (attMap['Present'] || 0) + (attMap['Remote'] || 0) + (attMap['Late'] || 0) + (attMap['Half Day'] || 0);
  const absentToday = attMap['Absent'] || 0;
  const onLeaveToday = attMap['On Leave'] || 0;
  const loggedToday = presentToday + absentToday + onLeaveToday + (attMap['Holiday'] || 0);
  const missingAttendanceToday = Math.max(0, activeEmployees - loggedToday);

  // Pending leave applications
  const pendingLeaves = db.prepare(`
    SELECT COUNT(*) AS c FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    WHERE lr.status = 'Pending' ${whereCountry}
  `).get(...cParams).c;

  // Current month payroll SEPARATED STRICTLY BY COUNTRY/CURRENCY
  const payrollByCountry = db.prepare(`
    SELECT pr.id, pr.run_code, pr.country_code, c.name AS country_name,
           pr.currency_code, c.currency_symbol, pr.status,
           pr.total_employees, pr.total_gross, pr.total_deductions,
           pr.total_net, pr.total_employer_contrib
    FROM payroll_runs pr
    JOIN countries c ON c.code = pr.country_code
    WHERE pr.period_year = ? AND pr.period_month = ?
      ${countryScope === 'ALL' ? '' : 'AND pr.country_code = ?'}
    ORDER BY pr.country_code
  `).all(...(countryScope === 'ALL' ? [periodYear, periodMonth] : [periodYear, periodMonth, countryScope]));

  const pendingPayrollApprovals = db.prepare(`
    SELECT COUNT(*) AS c FROM payroll_runs
    WHERE status IN ('Calculated','Pending Approval')
      ${countryScope === 'ALL' ? '' : 'AND country_code = ?'}
  `).get(...cParams).c;

  // Upcoming Holidays (next 60 days)
  const upcomingHolidaysList = db.prepare(`
    SELECT h.*, c.name AS country_name, c.currency_code
    FROM holidays h
    JOIN countries c ON c.code = h.country_code
    WHERE h.holiday_date >= ?
      ${countryScope === 'ALL' ? '' : 'AND h.country_code = ?'}
    ORDER BY h.holiday_date ASC
    LIMIT 6
  `).all(today, ...cParams);

  // Monthly Attendance Trends (last 5 months)
  const trendMonths = [];
  for (let d = -4; d <= 0; d++) {
    const dt = new Date(periodYear, periodMonth - 1 + d, 1);
    const y = dt.getFullYear();
    const m = dt.getMonth() + 1;
    const pref = monthPrefix(y, m);
    const label = dt.toLocaleString('en-US', { month: 'short', year: '2-digit' });
    const row = db.prepare(`
      SELECT
        SUM(CASE WHEN a.status IN ('Present','Remote','Late','Half Day') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN a.status = 'On Leave' THEN 1 ELSE 0 END) AS on_leave,
        SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS late
      FROM attendance_records a
      JOIN employees e ON e.id = a.employee_id
      WHERE a.work_date LIKE ? ${whereCountry}
    `).get(`${pref}-%`, ...cParams);
    trendMonths.push({
      label,
      month: pref,
      present: row?.present || 0,
      absent: row?.absent || 0,
      on_leave: row?.on_leave || 0,
      late: row?.late || 0,
    });
  }

  // Monthly Payroll Expenditure (separate country series — NEVER summed across currencies)
  const payrollTrends = db.prepare(`
    SELECT period_year, period_month, country_code, currency_code, total_net, total_gross, total_deductions, status
    FROM payroll_runs
    WHERE (period_year * 100 + period_month) <= ?
      ${countryScope === 'ALL' ? '' : 'AND country_code = ?'}
    ORDER BY period_year ASC, period_month ASC
  `).all(periodYear * 100 + periodMonth, ...cParams);

  // Group payroll trends cleanly by month keeping INR and PKR as separate keys
  const ptMap = new Map();
  for (const r of payrollTrends) {
    const dt = new Date(r.period_year, r.period_month - 1, 1);
    const key = monthPrefix(r.period_year, r.period_month);
    if (!ptMap.has(key)) {
      ptMap.set(key, {
        month: key,
        label: dt.toLocaleString('en-US', { month: 'short', year: '2-digit' }),
        IN_net: null, IN_gross: null, IN_status: null,
        PK_net: null, PK_gross: null, PK_status: null,
      });
    }
    const obj = ptMap.get(key);
    obj[`${r.country_code}_net`] = r.total_net;
    obj[`${r.country_code}_gross`] = r.total_gross;
    obj[`${r.country_code}_status`] = r.status;
  }

  // Department Distribution
  const departmentDist = db.prepare(`
    SELECT d.name, d.code,
           COUNT(CASE WHEN e.employment_status IN ('Active','On Probation') THEN 1 END) AS count,
           COUNT(CASE WHEN e.country_code = 'IN' AND e.employment_status IN ('Active','On Probation') THEN 1 END) AS india_count,
           COUNT(CASE WHEN e.country_code = 'PK' AND e.employment_status IN ('Active','On Probation') THEN 1 END) AS pakistan_count
    FROM departments d
    LEFT JOIN employees e ON e.department_id = d.id ${countryScope === 'ALL' ? '' : 'AND e.country_code = ?'}
    GROUP BY d.id
    HAVING count > 0
    ORDER BY count DESC
  `).all(...cParams);

  // Country Distribution
  const countryDist = db.prepare(`
    SELECT c.code, c.name, c.currency_code, c.currency_symbol,
           COUNT(CASE WHEN e.employment_status IN ('Active','On Probation') THEN 1 END) AS active_count,
           COUNT(e.id) AS total_count
    FROM countries c
    LEFT JOIN employees e ON e.country_code = c.code
    WHERE c.is_active = 1
      ${countryScope === 'ALL' ? '' : 'AND c.code = ?'}
    GROUP BY c.code
    ORDER BY c.code
  `).all(...cParams);

  // Employment Type Distribution
  const employmentTypeDist = db.prepare(`
    SELECT e.employment_type AS type, COUNT(*) AS count
    FROM employees e
    WHERE e.employment_status IN ('Active','On Probation') ${whereCountry}
    GROUP BY e.employment_type
    ORDER BY count DESC
  `).all(...cParams);

  // Leave Utilisation
  const leaveUtil = db.prepare(`
    SELECT lp.country_code, lp.code, lp.name,
           SUM(lb.allocated) AS allocated,
           SUM(lb.used) AS used,
           SUM(lb.pending) AS pending
    FROM leave_balances lb
    JOIN leave_policies lp ON lp.id = lb.policy_id
    JOIN employees e ON e.id = lb.employee_id
    WHERE lb.year = ? AND lp.code != 'LWP' ${whereCountry}
    GROUP BY lp.id
    ORDER BY used DESC
  `).all(periodYear, ...cParams);

  // Upcoming Birthdays & Work Anniversaries (next 30 days)
  const activeEmps = db.prepare(`
    SELECT e.id, e.employee_code, e.full_name, e.country_code, e.designation,
           d.name AS department_name, e.date_of_birth, e.date_of_joining,
           e.avatar_color, e.avatar_initials
    FROM employees e
    JOIN departments d ON d.id = e.department_id
    WHERE e.employment_status IN ('Active','On Probation') ${whereCountry}
  `).all(...cParams);

  const nowDate = new Date(today + 'T00:00:00');
  const celebrations = [];
  for (const emp of activeEmps) {
    const checkMilestone = (isoStr, type) => {
      if (!isoStr) return;
      const parts = isoStr.split('-').map(Number);
      if (parts.length !== 3) return;
      let next = new Date(nowDate.getFullYear(), parts[1] - 1, parts[2]);
      if (next < nowDate) {
        next = new Date(nowDate.getFullYear() + 1, parts[1] - 1, parts[2]);
      }
      const diffDays = Math.round((next - nowDate) / 86400000);
      if (diffDays >= 0 && diffDays <= 35) {
        const years = next.getFullYear() - parts[0];
        if (type === 'anniversary' && years < 1) return;
        celebrations.push({
          employee_id: emp.id,
          employee_code: emp.employee_code,
          full_name: emp.full_name,
          country_code: emp.country_code,
          department_name: emp.department_name,
          designation: emp.designation,
          avatar_color: emp.avatar_color,
          avatar_initials: emp.avatar_initials,
          type,
          date: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`,
          days_away: diffDays,
          years,
        });
      }
    };
    checkMilestone(emp.date_of_birth, 'birthday');
    checkMilestone(emp.date_of_joining, 'anniversary');
  }
  celebrations.sort((a, b) => a.days_away - b.days_away);

  // Recent Audit Feed
  const recentActivity = db.prepare(`
    SELECT id, actor_name, actor_role, action, entity_type, entity_id, country_code, details_json, created_at
    FROM audit_logs
    WHERE 1=1 ${countryScope === 'ALL' ? '' : 'AND (country_code = ? OR country_code IS NULL)'}
    ORDER BY created_at DESC
    LIMIT 8
  `).all(...cParams);

  // FX rates for optional consolidated view
  const fxRates = db.prepare(`SELECT * FROM fx_rates ORDER BY base_currency, quote_currency`).all();

  // All payroll runs status summary for current period
  const payrollStatusSummary = db.prepare(`
    SELECT status, COUNT(*) AS count
    FROM payroll_runs
    WHERE period_year = ? AND period_month = ?
      ${countryScope === 'ALL' ? '' : 'AND country_code = ?'}
    GROUP BY status
  `).all(...(countryScope === 'ALL' ? [periodYear, periodMonth] : [periodYear, periodMonth, countryScope]));

  // Pending leaves preview
  const pendingLeavesList = db.prepare(`
    SELECT lr.id, lr.start_date, lr.end_date, lr.total_days, lr.country_code, lr.reason,
           e.full_name, e.employee_code, e.avatar_color, e.avatar_initials,
           lp.name AS policy_name, lp.code AS policy_code
    FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    JOIN leave_policies lp ON lp.id = lr.policy_id
    WHERE lr.status = 'Pending' ${whereCountry}
    ORDER BY lr.applied_at DESC
    LIMIT 5
  `).all(...cParams);

  res.json({
    country_scope: countryScope,
    period: { year: periodYear, month: periodMonth },
    today,
    kpis: {
      total_employees: totalEmployees,
      active_employees: activeEmployees,
      present_today: presentToday,
      absent_today: absentToday,
      on_leave_today: onLeaveToday,
      missing_attendance_today: missingAttendanceToday,
      pending_leave_applications: pendingLeaves,
      pending_payroll_approvals: pendingPayrollApprovals,
      upcoming_holidays_count: upcomingHolidaysList.length,
    },
    payroll_by_country: payrollByCountry,
    payroll_status_summary: payrollStatusSummary,
    attendance_trends: trendMonths,
    today_distribution: [
      { name: 'Present / Onsite', value: attMap['Present'] || 0, color: '#0F766E' },
      { name: 'Remote / WFH', value: attMap['Remote'] || 0, color: '#2563EB' },
      { name: 'Late Arrival', value: attMap['Late'] || 0, color: '#D97706' },
      { name: 'On Leave', value: onLeaveToday, color: '#6366F1' },
      { name: 'Absent', value: absentToday, color: '#DC2626' },
      { name: 'Missing Log', value: missingAttendanceToday, color: '#94A3B8' },
    ].filter(x => x.value > 0),
    payroll_trends: Array.from(ptMap.values()),
    department_distribution: departmentDist,
    country_distribution: countryDist,
    employment_type_distribution: employmentTypeDist,
    leave_utilisation: leaveUtil.slice(0, 8),
    upcoming_holidays: upcomingHolidaysList,
    celebrations: celebrations.slice(0, 8),
    pending_leaves_preview: pendingLeavesList,
    recent_activity: recentActivity.map(a => ({
      ...a,
      details: a.details_json ? JSON.parse(a.details_json) : null,
    })),
    fx_rates: fxRates,
  });
});

// Global search across employees, payroll runs, and holidays
router.get('/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ employees: [], payroll_runs: [], holidays: [] });

  const countryScope = resolveCountryScope(req.user, req.query.country);
  const pattern = `%${q}%`;
  const whereC = countryScope === 'ALL' ? '' : 'AND country_code = ?';
  const cArgs = countryScope === 'ALL' ? [] : [countryScope];

  const employees = db.prepare(`
    SELECT e.id, e.employee_code, e.full_name, e.email, e.designation, e.country_code,
           e.employment_status, d.name AS department_name, e.avatar_color, e.avatar_initials
    FROM employees e
    JOIN departments d ON d.id = e.department_id
    WHERE (e.full_name LIKE ? OR e.employee_code LIKE ? OR e.email LIKE ? OR e.designation LIKE ? OR d.name LIKE ?)
      ${countryScope === 'ALL' ? '' : 'AND e.country_code = ?'}
    LIMIT 8
  `).all(pattern, pattern, pattern, pattern, pattern, ...cArgs);

  const payroll_runs = db.prepare(`
    SELECT id, run_code, country_code, currency_code, period_year, period_month, status, total_net
    FROM payroll_runs
    WHERE run_code LIKE ? ${whereC}
    ORDER BY period_year DESC, period_month DESC
    LIMIT 4
  `).all(pattern, ...cArgs);

  const holidays = db.prepare(`
    SELECT id, name, holiday_date, country_code, holiday_type
    FROM holidays
    WHERE name LIKE ? ${whereC}
    ORDER BY holiday_date ASC
    LIMIT 4
  `).all(pattern, ...cArgs);

  res.json({ employees, payroll_runs, holidays });
});

export default router;
