import express from 'express';
import { db, logAudit, addNotification } from '../db.js';
import { requireAuth, requireRoles, resolveCountryScope, canAccessCountry, ROLES } from '../auth.js';

const router = express.Router();

function calcBusinessDays(startIso, endIso, halfDay) {
  if (halfDay) return 0.5;
  const s = new Date(startIso + 'T00:00:00');
  const e = new Date(endIso + 'T00:00:00');
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
  let days = 0;
  const cur = new Date(s);
  while (cur <= e) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) days++;
    cur.setDate(cur.getDate() + 1);
  }
  return Math.max(1, days);
}

// List leave policies
router.get('/policies', requireAuth, (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const rows = db.prepare(`
    SELECT lp.*, c.name AS country_name
    FROM leave_policies lp
    JOIN countries c ON c.code = lp.country_code
    WHERE 1=1 ${countryScope === 'ALL' ? '' : 'AND lp.country_code = ?'}
    ORDER BY lp.country_code, lp.is_paid DESC, lp.code
  `).all(...(countryScope === 'ALL' ? [] : [countryScope]));
  res.json({ policies: rows });
});

// List leave requests
router.get('/requests', requireAuth, (req, res) => {
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const { status, employee_id } = req.query;

  const clauses = ['1=1'];
  const params = [];

  if (countryScope !== 'ALL') {
    clauses.push('lr.country_code = ?');
    params.push(countryScope);
  }
  if (status && status !== 'ALL') {
    clauses.push('lr.status = ?');
    params.push(status);
  }
  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id) {
    clauses.push('lr.employee_id = ?');
    params.push(req.user.employee_id);
  } else if (employee_id) {
    clauses.push('lr.employee_id = ?');
    params.push(Number(employee_id));
  }

  const rows = db.prepare(`
    SELECT lr.*,
           e.employee_code, e.full_name, e.designation, e.avatar_color, e.avatar_initials,
           d.name AS department_name,
           lp.code AS policy_code, lp.name AS policy_name, lp.is_paid,
           c.name AS country_name
    FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    JOIN departments d ON d.id = e.department_id
    JOIN leave_policies lp ON lp.id = lr.policy_id
    JOIN countries c ON c.code = lr.country_code
    WHERE ${clauses.join(' AND ')}
    ORDER BY CASE lr.status WHEN 'Pending' THEN 1 WHEN 'Approved' THEN 2 ELSE 3 END, lr.applied_at DESC
  `).all(...params);

  res.json({ requests: rows });
});

// List leave balances
router.get('/balances', requireAuth, (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const countryScope = resolveCountryScope(req.user, req.query.country);
  const clauses = ['lb.year = ?'];
  const params = [year];

  if (countryScope !== 'ALL') {
    clauses.push('e.country_code = ?');
    params.push(countryScope);
  }
  if (req.user.role === ROLES.EMPLOYEE && req.user.employee_id) {
    clauses.push('e.id = ?');
    params.push(req.user.employee_id);
  } else if (req.query.employee_id) {
    clauses.push('e.id = ?');
    params.push(Number(req.query.employee_id));
  }

  const rows = db.prepare(`
    SELECT lb.*, e.employee_code, e.full_name, e.country_code, d.name AS department_name,
           lp.code AS policy_code, lp.name AS policy_name, lp.is_paid
    FROM leave_balances lb
    JOIN employees e ON e.id = lb.employee_id
    JOIN departments d ON d.id = e.department_id
    JOIN leave_policies lp ON lp.id = lb.policy_id
    WHERE ${clauses.join(' AND ')} AND e.employment_status IN ('Active','On Probation')
    ORDER BY e.country_code, e.employee_code, lp.code
  `).all(...params);

  res.json({ year, balances: rows });
});

// Submit leave application
router.post('/requests', requireAuth, (req, res) => {
  const b = req.body || {};
  const empId = req.user.role === ROLES.EMPLOYEE ? req.user.employee_id : Number(b.employee_id);
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });
  if (!canAccessCountry(req.user, emp.country_code)) return res.status(403).json({ error: 'Access denied for this country.' });

  const policy = db.prepare('SELECT * FROM leave_policies WHERE id = ? AND country_code = ?').get(Number(b.policy_id), emp.country_code);
  if (!policy) return res.status(400).json({ error: 'Selected leave policy does not belong to the employee\'s country.' });

  const totalDays = calcBusinessDays(b.start_date, b.end_date, Boolean(b.half_day));
  if (totalDays <= 0) return res.status(400).json({ error: 'Invalid date range.' });
  if (!b.reason?.trim()) return res.status(400).json({ error: 'Reason for leave is required.' });

  const year = Number(b.start_date.slice(0, 4)) || new Date().getFullYear();
  let bal = db.prepare('SELECT * FROM leave_balances WHERE employee_id = ? AND policy_id = ? AND year = ?').get(emp.id, policy.id, year);
  if (!bal) {
    db.prepare('INSERT INTO leave_balances (employee_id, policy_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)').run(emp.id, policy.id, year, policy.annual_quota);
    bal = db.prepare('SELECT * FROM leave_balances WHERE employee_id = ? AND policy_id = ? AND year = ?').get(emp.id, policy.id, year);
  }

  const remaining = bal.allocated - bal.used - bal.pending;
  if (policy.code !== 'LWP' && totalDays > remaining) {
    return res.status(400).json({ error: `Insufficient ${policy.name} balance (${remaining} day(s) remaining).` });
  }

  const nowIso = new Date().toISOString();
  const resIns = db.prepare(`
    INSERT INTO leave_requests (employee_id, country_code, policy_id, start_date, end_date, total_days, half_day, reason, status, applied_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
  `).run(emp.id, emp.country_code, policy.id, b.start_date, b.end_date, totalDays, b.half_day ? 1 : 0, b.reason.trim(), nowIso);

  db.prepare(`UPDATE leave_balances SET pending = pending + ? WHERE id = ?`).run(totalDays, bal.id);

  addNotification({
    roleScope: emp.country_code === 'IN' ? 'HR_INDIA' : 'HR_PAKISTAN',
    countryScope: emp.country_code,
    title: `New Leave Request — ${emp.full_name}`,
    message: `${policy.name} for ${totalDays} day(s) (${b.start_date} to ${b.end_date}).`,
    category: 'leave',
    severity: 'info',
    linkTab: 'leaves',
  });

  logAudit({
    user: req.user,
    action: 'LEAVE_APPLIED',
    entityType: 'leave_request',
    entityId: String(resIns.lastInsertRowid),
    countryCode: emp.country_code,
    details: { employee: emp.employee_code, policy: policy.code, days: totalDays },
  });

  const created = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(Number(resIns.lastInsertRowid));
  res.status(201).json({ request: created });
});

// Approve or Reject leave application
router.post('/requests/:id/review', requireAuth, requireRoles(ROLES.GLOBAL_ADMIN, ROLES.HR_INDIA, ROLES.HR_PAKISTAN, ROLES.MANAGER), (req, res) => {
  const id = Number(req.params.id);
  const { decision, comment } = req.body || {}; // 'Approved' | 'Rejected'
  if (!['Approved', 'Rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
  }

  const lr = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
  if (!lr) return res.status(404).json({ error: 'Leave request not found.' });
  if (!canAccessCountry(req.user, lr.country_code)) return res.status(403).json({ error: 'Not authorized for this country.' });
  if (lr.status !== 'Pending') return res.status(400).json({ error: 'Only pending requests can be reviewed.' });

  const year = Number(lr.start_date.slice(0, 4)) || new Date().getFullYear();
  db.prepare(`
    UPDATE leave_requests
    SET status = ?, reviewed_by = ?, reviewed_at = ?, review_comment = ?
    WHERE id = ?
  `).run(decision, req.user.full_name, new Date().toISOString(), comment || null, id);

  if (decision === 'Approved') {
    db.prepare(`
      UPDATE leave_balances
      SET pending = MAX(0, pending - ?), used = used + ?
      WHERE employee_id = ? AND policy_id = ? AND year = ?
    `).run(lr.total_days, lr.total_days, lr.employee_id, lr.policy_id, year);

    // Sync approved leave dates into attendance_records
    const cur = new Date(lr.start_date + 'T00:00:00');
    const end = new Date(lr.end_date + 'T00:00:00');
    const insAtt = db.prepare(`
      INSERT INTO attendance_records (employee_id, country_code, work_date, status, work_hours, source, notes, is_regularized, regularized_by)
      VALUES (?, ?, ?, 'On Leave', 0, 'Leave System', ?, 0, ?)
      ON CONFLICT(employee_id, work_date) DO UPDATE SET status = 'On Leave', check_in = NULL, check_out = NULL, work_hours = 0, notes = excluded.notes
    `);
    while (cur <= end) {
      const dow = cur.getDay();
      if (dow !== 0 && dow !== 6) {
        const dIso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
        insAtt.run(lr.employee_id, lr.country_code, dIso, `Approved leave #${lr.id}`, req.user.full_name);
      }
      cur.setDate(cur.getDate() + 1);
    }
  } else {
    db.prepare(`
      UPDATE leave_balances
      SET pending = MAX(0, pending - ?)
      WHERE employee_id = ? AND policy_id = ? AND year = ?
    `).run(lr.total_days, lr.employee_id, lr.policy_id, year);
  }

  logAudit({
    user: req.user,
    action: decision === 'Approved' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
    entityType: 'leave_request',
    entityId: String(id),
    countryCode: lr.country_code,
    details: { comment },
  });

  res.json({ request: db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id) });
});

export default router;
