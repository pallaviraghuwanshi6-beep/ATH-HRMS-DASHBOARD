import express from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRoles, resolveCountryScope, canAccessCountry, ROLES } from '../auth.js';

const router = express.Router();

function todayIso() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function computeHours(checkIn, checkOut) {
  if (!checkIn || !checkOut) return { hours: 0, ot: 0, late: 0 };
  const [ih, im] = checkIn.split(':').map(Number);
  const [oh, om] = checkOut.split(':').map(Number);
  if ([ih, im, oh, om].some(Number.isNaN)) return { hours: 0, ot: 0, late: 0 };
  const diffMin = Math.max(0, (oh * 60 + om) - (ih * 60 + im) - 30); // 30m break deducted
  const hours = Math.round((diffMin / 60) * 100) / 100;
  const ot = Math.max(0, Math.round((hours - 8.5) * 100) / 100);
  const late = Math.max(0, (ih * 60 + im) - (9 * 60 + 15)); // Grace period 9:15 AM
  return { hours, ot, late };
}

// Daily attendance register (includes missing active employees!)
router.get('/daily', requireAuth, (req, res) => {
  const workDate = req.query.date || todayIso();
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const { department_id, status } = req.query;

  const clauses = [`e.employment_status IN ('Active','On Probation')`];
  const params = [workDate];

  if (countryScope !== 'ALL') {
    clauses.push('e.country_code = ?');
    params.push(countryScope);
  }
  if (department_id && department_id !== 'ALL') {
    clauses.push('e.department_id = ?');
    params.push(Number(department_id));
  }
  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id) {
    clauses.push('e.id = ?');
    params.push(req.user.employee_id);
  }

  let rows = db.prepare(`
    SELECT e.id AS employee_id, e.employee_code, e.full_name, e.country_code, e.designation,
           e.work_location, e.work_mode, e.avatar_color, e.avatar_initials,
           d.name AS department_name,
           a.id AS attendance_id, a.work_date, COALESCE(a.status, 'Missing') AS status,
           a.check_in, a.check_out, COALESCE(a.work_hours, 0) AS work_hours,
           COALESCE(a.overtime_hours, 0) AS overtime_hours, COALESCE(a.late_minutes, 0) AS late_minutes,
           a.source, a.notes, COALESCE(a.is_regularized, 0) AS is_regularized, a.regularized_by
    FROM employees e
    JOIN departments d ON d.id = e.department_id
    LEFT JOIN attendance_records a ON a.employee_id = e.id AND a.work_date = ?
    WHERE ${clauses.join(' AND ')}
    ORDER BY e.country_code, e.employee_code
  `).all(...params);

  const summary = {
    total: rows.length,
    present: rows.filter(r => r.status === 'Present').length,
    remote: rows.filter(r => r.status === 'Remote').length,
    late: rows.filter(r => r.status === 'Late').length,
    half_day: rows.filter(r => r.status === 'Half Day').length,
    on_leave: rows.filter(r => r.status === 'On Leave').length,
    absent: rows.filter(r => r.status === 'Absent').length,
    missing: rows.filter(r => r.status === 'Missing').length,
    holiday: rows.filter(r => r.status === 'Holiday').length,
  };

  if (status && status !== 'ALL') {
    rows = rows.filter(r => r.status === status);
  }

  res.json({ date: workDate, country_scope: countryScope, summary, records: rows });
});

// Monthly matrix view
router.get('/monthly', requireAuth, (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const month = Number(req.query.month) || (new Date().getMonth() + 1);
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const daysInMonth = new Date(year, month, 0).getDate();

  const whereC = countryScope === 'ALL' ? '' : 'AND e.country_code = ?';
  const params = countryScope === 'ALL' ? [] : [countryScope];
  const empFilter = req.user.role === ROLES.EMPLOYEE && req.user.employee_id ? 'AND e.id = ?' : '';
  if (empFilter) params.push(req.user.employee_id);

  const emps = db.prepare(`
    SELECT e.id, e.employee_code, e.full_name, e.country_code, e.avatar_color, e.avatar_initials, d.name AS department_name
    FROM employees e
    JOIN departments d ON d.id = e.department_id
    WHERE e.employment_status IN ('Active','On Probation') ${whereC} ${empFilter}
    ORDER BY e.country_code, e.employee_code
  `).all(...params);

  const recs = db.prepare(`
    SELECT employee_id, work_date, status, work_hours, overtime_hours
    FROM attendance_records
    WHERE work_date LIKE ? ${countryScope === 'ALL' ? '' : 'AND country_code = ?'}
  `).all(`${prefix}-%`, ...(countryScope === 'ALL' ? [] : [countryScope]));

  const recMap = new Map();
  for (const r of recs) {
    recMap.set(`${r.employee_id}:${r.work_date}`, r);
  }

  const days = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month - 1, d);
    days.push({
      day: d,
      date: `${prefix}-${String(d).padStart(2, '0')}`,
      weekday: dt.toLocaleString('en-US', { weekday: 'short' }),
      is_weekend: dt.getDay() === 0 || dt.getDay() === 6,
    });
  }

  const matrix = emps.map(e => {
    const cells = {};
    let p = 0, a = 0, l = 0, late = 0, ot = 0;
    for (const dy of days) {
      const rec = recMap.get(`${e.id}:${dy.date}`);
      const st = rec?.status || (dy.is_weekend ? 'Weekend' : null);
      cells[dy.day] = st;
      if (['Present', 'Remote', 'Late'].includes(st)) p++;
      if (st === 'Half Day') { p += 0.5; a += 0.5; }
      if (st === 'Absent') a++;
      if (st === 'On Leave') l++;
      if (st === 'Late') late++;
      ot += Number(rec?.overtime_hours || 0);
    }
    return { ...e, cells, totals: { present: p, absent: a, on_leave: l, late, overtime_hours: Math.round(ot * 10) / 10 } };
  });

  res.json({ year, month, days, matrix });
});

// Mark or regularize single attendance record
router.post('/mark', requireAuth, (req, res) => {
  const { employee_id, work_date, status, check_in, check_out, notes } = req.body || {};
  const empId = Number(employee_id);
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });

  const isHr = [ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN, ROLES.MANAGER].includes(req.user.role) && canAccessCountry(req.user, emp.country_code);
  const isSelfClock = req.user.role === ROLES.EMPLOYEE && req.user.employee_id === empId;
  if (!isHr && !isSelfClock) return res.status(403).json({ error: 'Not authorized to record attendance for this employee.' });

  const date = work_date || todayIso();
  const { hours, ot, late } = computeHours(check_in, check_out);
  const finalStatus = status || (late > 0 ? 'Late' : (emp.work_mode === 'Remote' ? 'Remote' : 'Present'));

  db.prepare(`
    INSERT INTO attendance_records (employee_id, country_code, work_date, status, check_in, check_out, work_hours, overtime_hours, late_minutes, source, notes, is_regularized, regularized_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(employee_id, work_date) DO UPDATE SET
      status = excluded.status,
      check_in = excluded.check_in,
      check_out = excluded.check_out,
      work_hours = excluded.work_hours,
      overtime_hours = excluded.overtime_hours,
      late_minutes = excluded.late_minutes,
      notes = excluded.notes,
      is_regularized = excluded.is_regularized,
      regularized_by = excluded.regularized_by
  `).run(
    empId, emp.country_code, date, finalStatus,
    ['Absent', 'On Leave', 'Holiday'].includes(finalStatus) ? null : (check_in || null),
    ['Absent', 'On Leave', 'Holiday'].includes(finalStatus) ? null : (check_out || null),
    ['Absent', 'On Leave', 'Holiday'].includes(finalStatus) ? 0 : (hours || (finalStatus === 'Half Day' ? 4 : 8)),
    ot, late,
    isSelfClock ? 'Web ESS' : 'HR Regularization',
    notes || null,
    isHr ? 1 : 0,
    isHr ? req.user.full_name : null
  );

  logAudit({
    user: req.user,
    action: isSelfClock ? 'ESS_ATTENDANCE_LOGGED' : 'ATTENDANCE_REGULARIZED',
    entityType: 'attendance',
    entityId: `${emp.employee_code}:${date}`,
    countryCode: emp.country_code,
    details: { status: finalStatus, check_in, check_out },
  });

  const record = db.prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?').get(empId, date);
  res.json({ record });
});

// Bulk mark attendance
router.post('/bulk-mark', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN), (req, res) => {
  const { employee_ids, work_date, status, check_in = '09:00', check_out = '18:00', notes = 'Bulk HR entry' } = req.body || {};
  if (!Array.isArray(employee_ids) || employee_ids.length === 0) {
    return res.status(400).json({ error: 'Select at least one employee.' });
  }
  const date = work_date || todayIso();
  const { hours, ot, late } = computeHours(check_in, check_out);
  const stmt = db.prepare(`
    INSERT INTO attendance_records (employee_id, country_code, work_date, status, check_in, check_out, work_hours, overtime_hours, late_minutes, source, notes, is_regularized, regularized_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Bulk HR', ?, 1, ?)
    ON CONFLICT(employee_id, work_date) DO UPDATE SET
      status = excluded.status, check_in = excluded.check_in, check_out = excluded.check_out,
      work_hours = excluded.work_hours, notes = excluded.notes, is_regularized = 1, regularized_by = excluded.regularized_by
  `);

  let updated = 0;
  for (const id of employee_ids) {
    const emp = db.prepare('SELECT id, country_code FROM employees WHERE id = ?').get(Number(id));
    if (!emp || !canAccessCountry(req.user, emp.country_code)) continue;
    stmt.run(
      emp.id, emp.country_code, date, status,
      ['Absent', 'On Leave', 'Holiday'].includes(status) ? null : check_in,
      ['Absent', 'On Leave', 'Holiday'].includes(status) ? null : check_out,
      ['Absent', 'On Leave', 'Holiday'].includes(status) ? 0 : hours,
      ot, late, notes, req.user.full_name
    );
    updated++;
  }

  logAudit({
    user: req.user,
    action: 'ATTENDANCE_BULK_MARK',
    entityType: 'attendance',
    entityId: date,
    countryCode: req.user.country_scope === 'ALL' ? null : req.user.country_scope,
    details: { count: updated, status },
  });

  res.json({ updated });
});

// ESS quick clock-in / clock-out
router.post('/clock', requireAuth, (req, res) => {
  const empId = req.user.employee_id;
  if (!empId) return res.status(400).json({ error: 'No employee record linked to this user account.' });
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  const { action, notes } = req.body || {}; // 'in' | 'out'
  const date = todayIso();
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const existing = db.prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?').get(empId, date);

  if (action === 'in') {
    const lateMin = Math.max(0, (now.getHours() * 60 + now.getMinutes()) - (9 * 60 + 15));
    const status = lateMin > 0 ? 'Late' : (emp.work_mode === 'Remote' ? 'Remote' : 'Present');
    db.prepare(`
      INSERT INTO attendance_records (employee_id, country_code, work_date, status, check_in, check_out, work_hours, overtime_hours, late_minutes, source, notes, is_regularized)
      VALUES (?, ?, ?, ?, ?, NULL, 0, 0, ?, 'Web ESS', ?, 0)
      ON CONFLICT(employee_id, work_date) DO UPDATE SET
        check_in = COALESCE(attendance_records.check_in, excluded.check_in),
        status = excluded.status, notes = COALESCE(excluded.notes, attendance_records.notes)
    `).run(empId, emp.country_code, date, status, hhmm, lateMin, notes || 'Clocked in via ESS');
  } else if (action === 'out') {
    if (!existing || !existing.check_in) {
      return res.status(400).json({ error: 'Please clock in before clocking out.' });
    }
    const { hours, ot, late } = computeHours(existing.check_in, hhmm);
    db.prepare(`
      UPDATE attendance_records SET check_out = ?, work_hours = ?, overtime_hours = ?, late_minutes = ?, notes = COALESCE(?, notes)
      WHERE id = ?
    `).run(hhmm, hours, ot, late, notes || null, existing.id);
  }

  const record = db.prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?').get(empId, date);
  res.json({ record });
});

export default router;
